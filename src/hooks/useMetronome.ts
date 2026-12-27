import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ClickMode,
  LadderEvent,
  PracticeGrooveStyle,
  SpeedBurstConfig,
  SpeedBurstLiveStatus,
  TempoMode,
  TempoRampConfig,
  TempoRampLiveStatus,
  TimeSignature,
} from "../types/practice";
import {
  createAudioContext,
  getStepDurationSeconds,
  getStepsPerMeasure,
  playLadderUpChime,
  playSprintCompleteChime,
  scheduleClickStep,
  scheduleDrumGrooveStep,
} from "../utils/audioSynth";
import {
  acquireBackgroundAudioSession,
  ensurePlaybackAudioSession,
  unlockAudioContext,
} from "../utils/iosAudioSession";
import {
  METAL_GROOVES,
  isMetalGrooveId,
  scheduleMetalGrooveEighthPair,
} from "../utils/metalGrooves";
import { BackgroundTicker } from "../utils/backgroundTimer";
import { PocketMediaKeepalive } from "../utils/pocketMediaKeepalive";
import {
  DEFAULT_TEMPO_RAMP_CONFIG,
  TEMPO_RAMP_STORAGE_KEY,
  advanceRampAfterBar,
  computeRampStatus,
  createInitialRampRuntimeState,
  mergeRampConfigPatch,
  normalizeRampConfig,
  sanitizeStoredRampConfig,
  type RampRuntimeState,
} from "../utils/tempoRamp";
import {
  readSafeLocalStorage,
  writeSafeLocalStorage,
} from "./useLocalStorage";

export const MIN_BPM = 40;
export const MAX_BPM = 240;

const SCHEDULE_AHEAD_VISIBLE_SEC = 0.12;
const SCHEDULE_AHEAD_HIDDEN_SEC = 1.6;
const LOOKAHEAD_INTERVAL_MS = 25;
const CLOCK_STALL_THRESHOLD_MS = 1200;
const RECOVERY_COOLDOWN_MS = 1500;
const TAP_TEMPO_RESET_MS = 2400;
const MAX_TAP_SAMPLES = 6;

export function clampBpm(bpm: number): number {
  return Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(bpm)));
}

export interface LadderTransitionInput {
  currentBpm: number;
  currentStreak: number;
  highestCleanBpm: number | null;
  stepSize: number;
  repsRequired: number;
}

export interface LadderTransitionResult {
  nextBpm: number;
  nextStreak: number;
  nextHighestCleanBpm: number | null;
  leveledUp: boolean;
}

/**
 * Pure BPM Ladder "Clean" transition:
 * - Records current BPM into session highestCleanBpm.
 * - Increments cleanStreak; upon hitting repsRequired, resets streak to 0 and bumps BPM by +stepSize.
 */
export function computeCleanLadderStep(
  input: LadderTransitionInput,
): LadderTransitionResult {
  const safeReps = Math.max(1, input.repsRequired);
  const safeStep = Math.max(1, input.stepSize);
  const updatedHighest =
    input.highestCleanBpm === null
      ? input.currentBpm
      : Math.max(input.highestCleanBpm, input.currentBpm);

  const incrementedStreak = input.currentStreak + 1;
  if (incrementedStreak >= safeReps) {
    return {
      nextBpm: clampBpm(input.currentBpm + safeStep),
      nextStreak: 0,
      nextHighestCleanBpm: updatedHighest,
      leveledUp: true,
    };
  }

  return {
    nextBpm: input.currentBpm,
    nextStreak: incrementedStreak,
    nextHighestCleanBpm: updatedHighest,
    leveledUp: false,
  };
}

/**
 * Pure BPM Ladder "Miss" transition:
 * - Resets cleanStreak to 0 and drops BPM by -stepSize (floored at MIN_BPM = 40).
 */
export function computeMissLadderStep(
  currentBpm: number,
  stepSize: number,
): { nextBpm: number; nextStreak: number } {
  const safeStep = Math.max(1, stepSize);
  return {
    nextBpm: clampBpm(currentBpm - safeStep),
    nextStreak: 0,
  };
}

export const DEFAULT_SPEED_BURST_CONFIG: SpeedBurstConfig = {
  enabled: false,
  baseBars: 2,
  burstBars: 1,
  burstDeltaBpm: 25,
};

/**
 * Pure Speed-Burst phase resolver for bar `barIndex` (0-based):
 * cycles `baseBars` at `baseBpm` followed by `burstBars` at `baseBpm + burstDeltaBpm`.
 */
export function computeBurstStatusForBar(
  barIndex: number,
  baseBpm: number,
  config: SpeedBurstConfig,
  isLastBeatOfBar = false,
): SpeedBurstLiveStatus {
  const safeBase = Math.max(1, Math.round(config.baseBars));
  const safeBurst = Math.max(1, Math.round(config.burstBars));
  const cycleLen = safeBase + safeBurst;
  const safeBar = Math.max(0, Math.floor(barIndex));
  const posInCycle = safeBar % cycleLen;
  const cyclesCompleted = Math.floor(safeBar / cycleLen);

  if (!config.enabled || posInCycle < safeBase) {
    const barInPhase = posInCycle + 1;
    return {
      phase: "base",
      barInPhase,
      totalBarsInPhase: safeBase,
      effectiveBpm: clampBpm(baseBpm),
      burstImminent:
        config.enabled && barInPhase === safeBase && isLastBeatOfBar,
      cyclesCompleted,
    };
  }

  return {
    phase: "burst",
    barInPhase: posInCycle - safeBase + 1,
    totalBarsInPhase: safeBurst,
    effectiveBpm: clampBpm(baseBpm + config.burstDeltaBpm),
    burstImminent: false,
    cyclesCompleted,
  };
}

function triggerSubtleHaptic(pattern: number | number[]): void {
  try {
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.vibrate === "function"
    ) {
      navigator.vibrate(pattern);
    }
  } catch {
    // Vibration API is unsupported on iOS Safari; visual feedback handles all platforms
  }
}

export interface UseMetronomeOptions {
  initialBpm?: number;
  mode: TempoMode;
  onModeChange?: (mode: TempoMode) => void;
  clickMode?: ClickMode;
  onClickModeChange?: (clickMode: ClickMode) => void;
  masterVolume: number;
  ladderStep: number;
  ladderRepsRequired: number;
}

export function useMetronome(options: UseMetronomeOptions) {
  const {
    initialBpm = 100,
    mode,
    onModeChange,
    clickMode = "accented",
    onClickModeChange,
    masterVolume,
    ladderStep,
    ladderRepsRequired,
  } = options;

  const [bpm, setBpmState] = useState<number>(() => clampBpm(initialBpm));
  const [timeSignature, setTimeSignatureState] = useState<TimeSignature>("4/4");
  const [grooveStyle, setGrooveStyleState] =
    useState<PracticeGrooveStyle>("rock-pocket");
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [activeBeat, setActiveBeat] = useState<number>(-1);
  const [isMuted, setIsMuted] = useState<boolean>(false);

  // Speed-Burst Trainer state
  const [burstConfig, setBurstConfigState] = useState<SpeedBurstConfig>(
    DEFAULT_SPEED_BURST_CONFIG,
  );
  const [burstStatus, setBurstStatus] = useState<SpeedBurstLiveStatus>(() =>
    computeBurstStatusForBar(0, clampBpm(initialBpm), DEFAULT_SPEED_BURST_CONFIG),
  );

  // Two-Point Tempo Ramp state (persisted locally so Start/End points stick)
  const [rampConfig, setRampConfigState] = useState<TempoRampConfig>(() => {
    const safeInitial = clampBpm(initialBpm);
    const defaultStart = Math.min(safeInitial, MAX_BPM - 10);
    const defaultEnd = Math.min(MAX_BPM, defaultStart + 30);
    return readSafeLocalStorage<TempoRampConfig>(
      TEMPO_RAMP_STORAGE_KEY,
      () =>
        normalizeRampConfig({
          ...DEFAULT_TEMPO_RAMP_CONFIG,
          startBpm: defaultStart,
          endBpm: defaultEnd,
        }),
      sanitizeStoredRampConfig,
    ).value;
  });
  const [rampStatus, setRampStatus] = useState<TempoRampLiveStatus>(() =>
    computeRampStatus(createInitialRampRuntimeState(), rampConfig, "4/4"),
  );

  // BPM Ladder state
  const [cleanStreak, setCleanStreak] = useState<number>(0);
  const [highestCleanBpm, setHighestCleanBpm] = useState<number | null>(null);
  const [lastLadderEvent, setLastLadderEvent] = useState<LadderEvent | null>(
    null,
  );

  // Refs synced for lock-free Web Audio lookahead scheduling & background survival
  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const metronomeBusGainRef = useRef<GainNode | null>(null);
  const silentKeepaliveNodeRef = useRef<ConstantSourceNode | null>(null);
  const ctxStateListenerCleanupRef = useRef<(() => void) | null>(null);
  const tickerRef = useRef<BackgroundTicker | null>(null);
  const mediaBridgeRef = useRef<PocketMediaKeepalive | null>(null);
  const releaseBgSessionRef = useRef<(() => void) | null>(null);
  const visualTimersRef = useRef<Set<number>>(new Set());
  const rampStopTimerRef = useRef<number | null>(null);
  const rampAutoStopTimeRef = useRef<number | null>(null);
  const nextNoteTimeRef = useRef<number>(0);
  const currentStepRef = useRef<number>(0);
  const currentBarRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);
  const lastClockCheckRef = useRef<{
    ctxTime: number;
    wallTime: number;
    lastRecoveryWallTime: number;
  }>({ ctxTime: 0, wallTime: 0, lastRecoveryWallTime: 0 });

  const bpmRef = useRef<number>(bpm);
  const modeRef = useRef<TempoMode>(mode);
  const clickModeRef = useRef<ClickMode>(clickMode);
  const grooveStyleRef = useRef<PracticeGrooveStyle>(grooveStyle);
  const burstConfigRef = useRef<SpeedBurstConfig>(burstConfig);
  const rampConfigRef = useRef<TempoRampConfig>(rampConfig);
  const rampRuntimeRef = useRef<RampRuntimeState>(
    createInitialRampRuntimeState(),
  );
  const lastAudibleRampRuntimeRef = useRef<RampRuntimeState>(
    createInitialRampRuntimeState(),
  );
  const currentBarRampStatusRef = useRef<TempoRampLiveStatus>(rampStatus);
  const rampTargetChimeFiredRef = useRef<boolean>(false);
  const rampStoppingRef = useRef<boolean>(false);
  const timeSignatureRef = useRef<TimeSignature>(timeSignature);
  const volumeRef = useRef<number>(masterVolume);
  const mutedRef = useRef<boolean>(isMuted);

  const cleanStreakRef = useRef<number>(cleanStreak);
  const highestCleanBpmRef = useRef<number | null>(highestCleanBpm);
  const ladderStepRef = useRef<number>(ladderStep);
  const ladderRepsRef = useRef<number>(ladderRepsRequired);
  const tapTimesRef = useRef<number[]>([]);

  const startRef = useRef<() => void>(() => {});
  const stopInternalRef = useRef<
    (forceResetRamp: boolean, mediaAction: "stop" | "pause") => void
  >(() => {});
  const runLookaheadRef = useRef<() => void>(() => {});
  const nudgeFromMediaRef = useRef<(direction: "next" | "prev") => void>(
    () => {},
  );

  useEffect(() => {
    bpmRef.current = bpm;
  }, [bpm]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    clickModeRef.current = clickMode;
  }, [clickMode]);

  useEffect(() => {
    grooveStyleRef.current = grooveStyle;
  }, [grooveStyle]);

  useEffect(() => {
    burstConfigRef.current = burstConfig;
    if (!isPlayingRef.current) {
      setBurstStatus(
        computeBurstStatusForBar(0, bpmRef.current, burstConfig, false),
      );
    }
  }, [burstConfig]);

  useEffect(() => {
    rampConfigRef.current = rampConfig;
  }, [rampConfig]);

  useEffect(() => {
    timeSignatureRef.current = timeSignature;
    if (!isPlayingRef.current) {
      const nextStatus = computeRampStatus(
        rampRuntimeRef.current,
        rampConfigRef.current,
        timeSignature,
      );
      currentBarRampStatusRef.current = nextStatus;
      setRampStatus(nextStatus);
    }
  }, [timeSignature]);

  useEffect(() => {
    cleanStreakRef.current = cleanStreak;
  }, [cleanStreak]);

  useEffect(() => {
    highestCleanBpmRef.current = highestCleanBpm;
  }, [highestCleanBpm]);

  useEffect(() => {
    ladderStepRef.current = ladderStep;
  }, [ladderStep]);

  useEffect(() => {
    ladderRepsRef.current = ladderRepsRequired;
    if (cleanStreakRef.current >= ladderRepsRequired) {
      setCleanStreak(0);
    }
  }, [ladderRepsRequired]);

  // Smooth master gain updates without audio pops
  useEffect(() => {
    volumeRef.current = masterVolume;
    mutedRef.current = isMuted;
    const ctx = audioCtxRef.current;
    const gainNode = masterGainRef.current;
    if (ctx && gainNode) {
      const target = isMuted ? 0 : Math.max(0, Math.min(1, masterVolume));
      gainNode.gain.setTargetAtTime(target, ctx.currentTime, 0.015);
    }
  }, [masterVolume, isMuted]);

  const buildMediaMetadata = useCallback((): {
    title: string;
    subtitle: string;
  } => {
    const sig = timeSignatureRef.current;
    const currentMode = modeRef.current;
    const style = grooveStyleRef.current;
    const soundLabel =
      currentMode === "click"
        ? clickModeRef.current === "continuous"
          ? "Continuous Click"
          : "Accented Click"
        : style === "rock-pocket"
          ? "Rock Pocket"
          : (METAL_GROOVES.find((g) => g.id === style)?.shortLabel ??
            "Drum Groove");

    const rCfg = rampConfigRef.current;
    if (rCfg.enabled) {
      const rStat = currentBarRampStatusRef.current;
      const title = rStat.reachedTarget
        ? `Ramp · ${rCfg.endBpm} BPM ✓`
        : `Ramp · ${rStat.effectiveBpm} → ${rCfg.endBpm} BPM`;
      const subtitle = `${sig} · ${soundLabel} · ${Math.round(rStat.progress * 100)}%`;
      return { title, subtitle };
    }

    const bCfg = burstConfigRef.current;
    if (bCfg.enabled) {
      const targetBurst = clampBpm(bpmRef.current + bCfg.burstDeltaBpm);
      return {
        title: `Speed Burst · ${bpmRef.current} → ${targetBurst} BPM`,
        subtitle: `${sig} · ${soundLabel}`,
      };
    }

    return {
      title: `Metronome · ${bpmRef.current} BPM`,
      subtitle: `${sig} · ${soundLabel}`,
    };
  }, []);

  const syncMediaMetadata = useCallback(() => {
    if (!isPlayingRef.current || !mediaBridgeRef.current) {
      return;
    }
    mediaBridgeRef.current.updateMetadata(buildMediaMetadata());
  }, [buildMediaMetadata]);

  // Keep lock-screen / MediaSession metadata synced with live setting changes
  useEffect(() => {
    if (isPlaying) {
      syncMediaMetadata();
    }
  }, [
    isPlaying,
    bpm,
    timeSignature,
    mode,
    clickMode,
    grooveStyle,
    burstConfig,
    rampConfig,
    rampStatus.effectiveBpm,
    rampStatus.reachedTarget,
    syncMediaMetadata,
  ]);

  const clearVisualTimers = useCallback(() => {
    visualTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    visualTimersRef.current.clear();
    if (rampStopTimerRef.current !== null) {
      window.clearTimeout(rampStopTimerRef.current);
      rampStopTimerRef.current = null;
    }
  }, []);

  const stopSilentKeepaliveNode = useCallback(() => {
    const node = silentKeepaliveNodeRef.current;
    silentKeepaliveNodeRef.current = null;
    if (!node) {
      return;
    }
    try {
      node.stop();
    } catch {
      // Ignore already-stopped source
    }
    try {
      node.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  }, []);

  /**
   * Keeps the Web Audio render graph continuously active between sparse clicks
   * (e.g., 40 BPM has 1.46 s of silence between clicks) with digital zero so
   * mobile OSes never idle-suspend the AudioContext while screen-locked.
   */
  const startSilentKeepaliveNode = useCallback(
    (ctx: AudioContext, destination: AudioNode) => {
      if (silentKeepaliveNodeRef.current) {
        return;
      }
      if (typeof ctx.createConstantSource !== "function") {
        return;
      }
      try {
        const source = ctx.createConstantSource();
        source.offset.setValueAtTime(0, ctx.currentTime);
        source.connect(destination);
        source.start();
        silentKeepaliveNodeRef.current = source;
      } catch {
        // Ignore if unsupported
      }
    },
    [],
  );

  const attachAudioContextRecovery = useCallback((ctx: AudioContext) => {
    ctxStateListenerCleanupRef.current?.();
    const handleStateChange = () => {
      if (!isPlayingRef.current) {
        return;
      }
      const state = ctx.state as AudioContextState | "interrupted";
      if (state === "suspended" || state === "interrupted") {
        ensurePlaybackAudioSession({ forceReassert: true, fromUserGesture: false });
        void ctx.resume().catch(() => {
          // Will be retried by background watchdog or on foreground return
        });
        mediaBridgeRef.current?.ensureAudioPlaying();
      } else if (state === "running") {
        runLookaheadRef.current();
      }
    };
    ctx.addEventListener("statechange", handleStateChange);
    ctxStateListenerCleanupRef.current = () => {
      ctx.removeEventListener("statechange", handleStateChange);
    };
  }, []);

  const fadeOutAndDisconnectBus = useCallback(() => {
    const bus = metronomeBusGainRef.current;
    metronomeBusGainRef.current = null;
    if (!bus) {
      return;
    }
    const ctx = audioCtxRef.current;
    if (ctx && (ctx.state as string) !== "closed") {
      try {
        const now = ctx.currentTime;
        bus.gain.cancelScheduledValues(now);
        bus.gain.setValueAtTime(bus.gain.value, now);
        bus.gain.linearRampToValueAtTime(0, now + 0.015);
      } catch {
        // Ignore automation errors on interrupted/closed contexts
      }
      window.setTimeout(() => {
        try {
          bus.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      }, 45);
    } else {
      try {
        bus.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
  }, []);

  const createFreshMetronomeBus = useCallback(
    (ctx: AudioContext, masterGain: AudioNode): GainNode => {
      fadeOutAndDisconnectBus();
      const bus = ctx.createGain();
      bus.gain.setValueAtTime(1, ctx.currentTime);
      bus.connect(masterGain);
      metronomeBusGainRef.current = bus;
      return bus;
    },
    [fadeOutAndDisconnectBus],
  );

  const ensureAudioGraph = useCallback((): AudioContext | null => {
    const existing = audioCtxRef.current;
    if (existing && (existing.state as string) !== "closed") {
      return existing;
    }

    stopSilentKeepaliveNode();
    fadeOutAndDisconnectBus();
    ctxStateListenerCleanupRef.current?.();
    ctxStateListenerCleanupRef.current = null;

    const ctx = createAudioContext();
    if (!ctx) {
      return null;
    }
    const gain = ctx.createGain();
    const target = mutedRef.current
      ? 0
      : Math.max(0, Math.min(1, volumeRef.current));
    gain.gain.setValueAtTime(target, ctx.currentTime);
    gain.connect(ctx.destination);
    audioCtxRef.current = ctx;
    masterGainRef.current = gain;
    attachAudioContextRecovery(ctx);
    return ctx;
  }, [
    attachAudioContextRecovery,
    fadeOutAndDisconnectBus,
    stopSilentKeepaliveNode,
  ]);

  /**
   * Synchronously initializes or resumes the AudioContext inside a user tap/click handler.
   * Required for reliable audio playback on iOS Safari and mobile Chrome.
   */
  const unlockAudio = useCallback((): AudioContext | null => {
    const ctx = ensureAudioGraph();
    if (!ctx) {
      return null;
    }
    return unlockAudioContext(ctx);
  }, [ensureAudioGraph]);

  const stopInternal = useCallback(
    (forceResetRamp: boolean, mediaAction: "stop" | "pause" = "stop") => {
      isPlayingRef.current = false;
      rampStoppingRef.current = false;
      rampAutoStopTimeRef.current = null;
      setIsPlaying(false);
      setActiveBeat(-1);
      currentBarRef.current = 0;
      setBurstStatus(
        computeBurstStatusForBar(0, bpmRef.current, burstConfigRef.current, false),
      );

      tickerRef.current?.stop();
      stopSilentKeepaliveNode();
      fadeOutAndDisconnectBus();
      clearVisualTimers();

      if (releaseBgSessionRef.current) {
        releaseBgSessionRef.current();
        releaseBgSessionRef.current = null;
      }

      if (mediaAction === "pause") {
        mediaBridgeRef.current?.pause();
      } else {
        mediaBridgeRef.current?.stop();
      }

      if (rampConfigRef.current.enabled) {
        const shouldReset =
          forceResetRamp || currentBarRampStatusRef.current.reachedTarget;
        const nextRuntime = shouldReset
          ? createInitialRampRuntimeState()
          : { ...lastAudibleRampRuntimeRef.current };
        rampRuntimeRef.current = nextRuntime;
        lastAudibleRampRuntimeRef.current = nextRuntime;
        if (shouldReset) {
          rampTargetChimeFiredRef.current = false;
        }
        const nextStatus = computeRampStatus(
          nextRuntime,
          rampConfigRef.current,
          timeSignatureRef.current,
        );
        currentBarRampStatusRef.current = nextStatus;
        setRampStatus(nextStatus);
      }
    },
    [clearVisualTimers, fadeOutAndDisconnectBus, stopSilentKeepaliveNode],
  );
  stopInternalRef.current = stopInternal;

  const scheduleStep = useCallback(
    (
      stepIndex: number,
      barIndex: number,
      stepDuration: number,
      scheduledTime: number,
      liveRampStatus: TempoRampLiveStatus | null,
      rampRuntimeSnapshot: RampRuntimeState | null,
      isHidden: boolean,
    ) => {
      const ctx = audioCtxRef.current;
      const gain = metronomeBusGainRef.current ?? masterGainRef.current;
      if (!ctx || !gain) {
        return;
      }

      const sig = timeSignatureRef.current;
      const currentMode = modeRef.current;
      const style = grooveStyleRef.current;

      if (currentMode === "groove") {
        if (isMetalGrooveId(style) && sig === "4/4") {
          scheduleMetalGrooveEighthPair(
            ctx,
            gain,
            scheduledTime,
            stepIndex,
            stepDuration,
            style,
          );
        } else {
          scheduleDrumGrooveStep(ctx, gain, scheduledTime, stepIndex, sig);
        }
      } else {
        scheduleClickStep(
          ctx,
          gain,
          scheduledTime,
          stepIndex,
          sig,
          clickModeRef.current,
        );
      }

      const totalSteps = getStepsPerMeasure(sig);
      const isLastVisualBeat =
        sig === "6/8"
          ? stepIndex === totalSteps - 1
          : stepIndex === totalSteps - 2;
      const liveBurst = computeBurstStatusForBar(
        barIndex,
        bpmRef.current,
        burstConfigRef.current,
        isLastVisualBeat,
      );

      // While backgrounded / screen-locked, skip per-beat visual timers and only
      // sync bar-level ramp & lock-screen metadata on downbeats.
      if (isHidden) {
        if (stepIndex === 0) {
          if (liveRampStatus) {
            setRampStatus(liveRampStatus);
          }
          if (rampRuntimeSnapshot) {
            lastAudibleRampRuntimeRef.current = rampRuntimeSnapshot;
          }
          syncMediaMetadata();
        }
        return;
      }

      // Sync beat indicator, Speed-Burst & Tempo Ramp status to exact audio playback instant
      const isVisualBeat = sig === "6/8" ? true : stepIndex % 2 === 0;
      if (isVisualBeat) {
        const visualBeatIdx =
          sig === "6/8" ? stepIndex : Math.floor(stepIndex / 2);
        const delayMs = Math.max(0, (scheduledTime - ctx.currentTime) * 1000);
        const timerId = window.setTimeout(() => {
          visualTimersRef.current.delete(timerId);
          if (isPlayingRef.current) {
            setActiveBeat(visualBeatIdx);
            setBurstStatus(liveBurst);
            if (liveRampStatus) {
              setRampStatus(liveRampStatus);
            }
            if (rampRuntimeSnapshot) {
              lastAudibleRampRuntimeRef.current = rampRuntimeSnapshot;
            }
          }
        }, delayMs);
        visualTimersRef.current.add(timerId);
      }
    },
    [syncMediaMetadata],
  );

  const runLookahead = useCallback(() => {
    if (!isPlayingRef.current) {
      return;
    }

    let ctx = audioCtxRef.current;
    // Rebuild cleanly if iOS closed the AudioContext after a long interruption
    if (!ctx || (ctx.state as string) === "closed") {
      ctx = ensureAudioGraph();
      if (!ctx || !masterGainRef.current) {
        return;
      }
      const bus = createFreshMetronomeBus(ctx, masterGainRef.current);
      startSilentKeepaliveNode(ctx, bus);
      void ctx.resume().catch(() => {});
      nextNoteTimeRef.current = ctx.currentTime + 0.04;
      lastClockCheckRef.current = {
        ctxTime: ctx.currentTime,
        wallTime: performance.now(),
        lastRecoveryWallTime: performance.now(),
      };
    }

    // Watchdog: detect suspended/interrupted/stalled AudioContext clock on iOS
    const nowWall = performance.now();
    const ctxState = ctx.state as AudioContextState | "interrupted";
    const clockState = lastClockCheckRef.current;
    const isClockStalled =
      ctx.currentTime === clockState.ctxTime &&
      nowWall - clockState.wallTime >= CLOCK_STALL_THRESHOLD_MS;

    if (ctx.currentTime !== clockState.ctxTime) {
      clockState.ctxTime = ctx.currentTime;
      clockState.wallTime = nowWall;
    }

    if (
      (ctxState !== "running" || isClockStalled) &&
      nowWall - clockState.lastRecoveryWallTime >= RECOVERY_COOLDOWN_MS
    ) {
      clockState.lastRecoveryWallTime = nowWall;
      ensurePlaybackAudioSession({ forceReassert: true, fromUserGesture: false });
      void ctx.resume().catch(() => {
        // Retry on next cooldown window or foreground return
      });
      mediaBridgeRef.current?.ensureAudioPlaying();
    }

    // Complete auto-stop ramps right as the final bar finishes (works while locked)
    if (
      rampStoppingRef.current &&
      rampAutoStopTimeRef.current !== null &&
      ctx.currentTime >= rampAutoStopTimeRef.current
    ) {
      stopInternalRef.current(true, "stop");
      return;
    }

    // Recover cleanly if OS froze JS/audio for longer than our lookahead buffer
    if (nextNoteTimeRef.current < ctx.currentTime - 0.25) {
      nextNoteTimeRef.current = ctx.currentTime + 0.04;
    }

    const isHidden =
      typeof document !== "undefined" && document.visibilityState === "hidden";
    const lookaheadSec = isHidden
      ? SCHEDULE_AHEAD_HIDDEN_SEC
      : SCHEDULE_AHEAD_VISIBLE_SEC;

    while (
      !rampStoppingRef.current &&
      nextNoteTimeRef.current < ctx.currentTime + lookaheadSec
    ) {
      const sig = timeSignatureRef.current;
      const totalSteps = getStepsPerMeasure(sig);
      const stepInMeasure = currentStepRef.current % totalSteps;
      const barIndex = currentBarRef.current;

      let activeBpm = bpmRef.current;
      let liveRampStatus: TempoRampLiveStatus | null = null;
      let rampRuntimeSnapshot: RampRuntimeState | null = null;

      if (rampConfigRef.current.enabled) {
        if (stepInMeasure === 0) {
          const status = computeRampStatus(
            rampRuntimeRef.current,
            rampConfigRef.current,
            sig,
          );
          currentBarRampStatusRef.current = status;

          if (status.reachedTarget && !rampTargetChimeFiredRef.current) {
            rampTargetChimeFiredRef.current = true;
            const chimeDest =
              metronomeBusGainRef.current ?? masterGainRef.current;
            if (!mutedRef.current && chimeDest) {
              playLadderUpChime(ctx, chimeDest, nextNoteTimeRef.current);
            }
          } else if (!status.reachedTarget) {
            rampTargetChimeFiredRef.current = false;
          }
        }
        liveRampStatus = currentBarRampStatusRef.current;
        rampRuntimeSnapshot = { ...rampRuntimeRef.current };
        activeBpm = liveRampStatus.exactBpm;
      } else if (burstConfigRef.current.enabled) {
        const burstInfo = computeBurstStatusForBar(
          barIndex,
          bpmRef.current,
          burstConfigRef.current,
          false,
        );
        activeBpm = burstInfo.effectiveBpm;
      }

      const stepDuration = getStepDurationSeconds(activeBpm, sig);

      scheduleStep(
        stepInMeasure,
        barIndex,
        stepDuration,
        nextNoteTimeRef.current,
        liveRampStatus,
        rampRuntimeSnapshot,
        isHidden,
      );

      nextNoteTimeRef.current += stepDuration;
      const nextStep = (stepInMeasure + 1) % totalSteps;
      currentStepRef.current = nextStep;
      if (nextStep === 0) {
        currentBarRef.current = barIndex + 1;

        if (rampConfigRef.current.enabled && liveRampStatus) {
          const barDurationSeconds = totalSteps * stepDuration;
          const { nextState, shouldStop } = advanceRampAfterBar(
            rampRuntimeRef.current,
            liveRampStatus,
            barDurationSeconds,
            rampConfigRef.current,
          );
          rampRuntimeRef.current = nextState;

          if (
            nextState.barInRun === 0 &&
            nextState.cyclesCompleted > liveRampStatus.cyclesCompleted
          ) {
            rampTargetChimeFiredRef.current = false;
          }

          if (shouldStop) {
            rampStoppingRef.current = true;
            const stopAtAudioTime = nextNoteTimeRef.current;
            rampAutoStopTimeRef.current = stopAtAudioTime;

            // Schedule completion chime directly on masterGain so it rings out
            // cleanly even after metronomeBusGain fades out at auto-stop.
            if (masterGainRef.current && !mutedRef.current) {
              playSprintCompleteChime(
                ctx,
                masterGainRef.current,
                stopAtAudioTime,
              );
            }

            const stopDelayMs = Math.max(
              0,
              (stopAtAudioTime - ctx.currentTime) * 1000 + 30,
            );
            if (rampStopTimerRef.current !== null) {
              window.clearTimeout(rampStopTimerRef.current);
            }
            rampStopTimerRef.current = window.setTimeout(() => {
              rampStopTimerRef.current = null;
              if (!isPlayingRef.current) {
                return;
              }
              stopInternalRef.current(true, "stop");
            }, stopDelayMs);
          }
        }
      }
    }
  }, [
    createFreshMetronomeBus,
    ensureAudioGraph,
    scheduleStep,
    startSilentKeepaliveNode,
  ]);
  runLookaheadRef.current = runLookahead;

  const start = useCallback(() => {
    const ctx = unlockAudio();
    if (!ctx || !masterGainRef.current) {
      return;
    }
    if (isPlayingRef.current) {
      return;
    }

    if (!tickerRef.current) {
      tickerRef.current = new BackgroundTicker();
    }
    if (!mediaBridgeRef.current) {
      mediaBridgeRef.current = new PocketMediaKeepalive();
    }

    isPlayingRef.current = true;
    rampStoppingRef.current = false;
    rampAutoStopTimeRef.current = null;
    setIsPlaying(true);
    currentStepRef.current = 0;
    currentBarRef.current = 0;
    setBurstStatus(
      computeBurstStatusForBar(0, bpmRef.current, burstConfigRef.current, false),
    );
    if (rampConfigRef.current.enabled) {
      const nextStatus = computeRampStatus(
        rampRuntimeRef.current,
        rampConfigRef.current,
        timeSignatureRef.current,
      );
      currentBarRampStatusRef.current = nextStatus;
      setRampStatus(nextStatus);
    }

    // Arm iOS background audio session, replaceable metronome bus, silent Web Audio
    // anchor, and HTML5 MediaSession keepalive synchronously inside the Play gesture.
    if (!releaseBgSessionRef.current) {
      releaseBgSessionRef.current = acquireBackgroundAudioSession();
    }
    const bus = createFreshMetronomeBus(ctx, masterGainRef.current);
    startSilentKeepaliveNode(ctx, bus);
    const meta = buildMediaMetadata();
    mediaBridgeRef.current.start({
      title: meta.title,
      subtitle: meta.subtitle,
      onPlay: () => startRef.current(),
      onPause: () => stopInternalRef.current(false, "pause"),
      onStop: () => stopInternalRef.current(false, "stop"),
      onNext: () => nudgeFromMediaRef.current("next"),
      onPrevious: () => nudgeFromMediaRef.current("prev"),
    });

    lastClockCheckRef.current = {
      ctxTime: ctx.currentTime,
      wallTime: performance.now(),
      lastRecoveryWallTime: 0,
    };
    nextNoteTimeRef.current = ctx.currentTime + 0.04;
    runLookahead();
    tickerRef.current.start(LOOKAHEAD_INTERVAL_MS, () => {
      runLookaheadRef.current();
    });
  }, [
    buildMediaMetadata,
    createFreshMetronomeBus,
    runLookahead,
    startSilentKeepaliveNode,
    unlockAudio,
  ]);
  startRef.current = start;

  const stop = useCallback(() => {
    stopInternal(false, "stop");
  }, [stopInternal]);

  const togglePlay = useCallback(() => {
    if (isPlayingRef.current) {
      stop();
    } else {
      start();
    }
  }, [start, stop]);

  const setBpm = useCallback((next: number | ((prev: number) => number)) => {
    setBpmState((prev) => {
      const raw = typeof next === "function" ? next(prev) : next;
      const clamped = clampBpm(raw);
      bpmRef.current = clamped;
      return clamped;
    });
  }, []);

  const setTimeSignature = useCallback((sig: TimeSignature) => {
    timeSignatureRef.current = sig;
    currentStepRef.current = 0;
    setTimeSignatureState(sig);
    if (sig !== "4/4" && isMetalGrooveId(grooveStyleRef.current)) {
      grooveStyleRef.current = "rock-pocket";
      setGrooveStyleState("rock-pocket");
    }
  }, []);

  const setGrooveStyle = useCallback(
    (style: PracticeGrooveStyle) => {
      grooveStyleRef.current = style;
      setGrooveStyleState(style);
      if (isMetalGrooveId(style) && timeSignatureRef.current !== "4/4") {
        timeSignatureRef.current = "4/4";
        currentStepRef.current = 0;
        setTimeSignatureState("4/4");
      }
      if (modeRef.current !== "groove") {
        modeRef.current = "groove";
        onModeChange?.("groove");
      }
    },
    [onModeChange],
  );

  const updateBurstConfig = useCallback((patch: Partial<SpeedBurstConfig>) => {
    setBurstConfigState((prev) => {
      const next: SpeedBurstConfig = {
        ...prev,
        ...patch,
      };
      burstConfigRef.current = next;
      currentBarRef.current = 0;
      setBurstStatus(
        computeBurstStatusForBar(0, bpmRef.current, next, false),
      );
      return next;
    });

    if (patch.enabled === true && rampConfigRef.current.enabled) {
      setRampConfigState((prev) => {
        const nextRamp = normalizeRampConfig({ ...prev, enabled: false });
        rampConfigRef.current = nextRamp;
        writeSafeLocalStorage(TEMPO_RAMP_STORAGE_KEY, nextRamp);
        return nextRamp;
      });
    }
  }, []);

  const resetRamp = useCallback(() => {
    const initial = createInitialRampRuntimeState();
    rampRuntimeRef.current = initial;
    lastAudibleRampRuntimeRef.current = initial;
    rampTargetChimeFiredRef.current = false;
    rampStoppingRef.current = false;
    rampAutoStopTimeRef.current = null;
    if (rampStopTimerRef.current !== null) {
      window.clearTimeout(rampStopTimerRef.current);
      rampStopTimerRef.current = null;
    }
    const nextStatus = computeRampStatus(
      initial,
      rampConfigRef.current,
      timeSignatureRef.current,
    );
    currentBarRampStatusRef.current = nextStatus;
    setRampStatus(nextStatus);
    if (isPlayingRef.current) {
      runLookaheadRef.current();
    }
  }, []);

  const updateRampConfig = useCallback((patch: Partial<TempoRampConfig>) => {
    setRampConfigState((prev) => {
      const next = mergeRampConfigPatch(prev, patch);
      const justEnabled = !prev.enabled && next.enabled;
      const shouldResetRuntime =
        justEnabled ||
        (!isPlayingRef.current &&
          (patch.startBpm !== undefined ||
            patch.endBpm !== undefined ||
            patch.paceMode !== undefined ||
            patch.stepBpm !== undefined ||
            patch.barsPerStep !== undefined ||
            patch.durationSeconds !== undefined));

      rampConfigRef.current = next;
      writeSafeLocalStorage(TEMPO_RAMP_STORAGE_KEY, next);

      if (shouldResetRuntime) {
        const initial = createInitialRampRuntimeState();
        rampRuntimeRef.current = initial;
        lastAudibleRampRuntimeRef.current = initial;
        rampTargetChimeFiredRef.current = false;
        rampStoppingRef.current = false;
        rampAutoStopTimeRef.current = null;
      }

      const nextStatus = computeRampStatus(
        rampRuntimeRef.current,
        next,
        timeSignatureRef.current,
      );
      currentBarRampStatusRef.current = nextStatus;
      setRampStatus(nextStatus);

      return next;
    });

    if (patch.enabled === true && burstConfigRef.current.enabled) {
      setBurstConfigState((prev) => {
        const nextBurst: SpeedBurstConfig = { ...prev, enabled: false };
        burstConfigRef.current = nextBurst;
        setBurstStatus(
          computeBurstStatusForBar(0, bpmRef.current, nextBurst, false),
        );
        return nextBurst;
      });
    }
  }, []);

  // Wire lock-screen / headset Next & Previous buttons cleanly
  nudgeFromMediaRef.current = (direction: "next" | "prev") => {
    if (rampConfigRef.current.enabled) {
      if (direction === "prev") {
        resetRamp();
      } else {
        updateRampConfig({
          endBpm: Math.min(MAX_BPM, rampConfigRef.current.endBpm + 5),
        });
      }
      return;
    }
    setBpm((prev) => prev + (direction === "next" ? 5 : -5));
  };

  // Pre-buffer expanded lookahead on backgrounding/screen-lock, and re-sync on return
  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }

    const handleVisibilityChange = () => {
      if (!isPlayingRef.current) {
        return;
      }
      if (document.visibilityState === "hidden") {
        // Drop queued visual beat-pip timers and immediately top up the 1.6 s
        // Web Audio lookahead queue before mobile OSes throttle JS timers.
        visualTimersRef.current.forEach((timerId) =>
          window.clearTimeout(timerId),
        );
        visualTimersRef.current.clear();
        mediaBridgeRef.current?.ensureAudioPlaying();
        runLookaheadRef.current();
      } else {
        ensurePlaybackAudioSession({
          forceReassert: true,
          fromUserGesture: false,
        });
        const ctx = audioCtxRef.current;
        if (ctx && (ctx.state as string) !== "running" && (ctx.state as string) !== "closed") {
          void ctx.resume().catch(() => {});
        }
        mediaBridgeRef.current?.ensureAudioPlaying();
        if (rampConfigRef.current.enabled) {
          setRampStatus(currentBarRampStatusRef.current);
        }
        runLookaheadRef.current();
      }
    };

    const handlePageHide = () => {
      if (!isPlayingRef.current) {
        return;
      }
      mediaBridgeRef.current?.ensureAudioPlaying();
      runLookaheadRef.current();
    };

    const handlePageShow = () => {
      if (!isPlayingRef.current) {
        return;
      }
      ensurePlaybackAudioSession({
        forceReassert: true,
        fromUserGesture: false,
      });
      mediaBridgeRef.current?.ensureAudioPlaying();
      runLookaheadRef.current();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("pageshow", handlePageShow);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, []);

  const setMode = useCallback(
    (nextMode: TempoMode) => {
      modeRef.current = nextMode;
      onModeChange?.(nextMode);
    },
    [onModeChange],
  );

  const setClickMode = useCallback(
    (nextClickMode: ClickMode) => {
      clickModeRef.current = nextClickMode;
      onClickModeChange?.(nextClickMode);
    },
    [onClickModeChange],
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const tapTempo = useCallback(() => {
    unlockAudio();
    const now = performance.now();
    const taps = tapTimesRef.current;

    if (taps.length > 0 && now - taps[taps.length - 1] > TAP_TEMPO_RESET_MS) {
      tapTimesRef.current = [now];
      return;
    }

    taps.push(now);
    if (taps.length > MAX_TAP_SAMPLES) {
      taps.shift();
    }

    if (taps.length >= 2) {
      let totalDiff = 0;
      for (let i = 1; i < taps.length; i += 1) {
        totalDiff += taps[i] - taps[i - 1];
      }
      const avgMs = totalDiff / (taps.length - 1);
      if (avgMs > 0) {
        const tappedBpm = clampBpm(60000 / avgMs);
        if (rampConfigRef.current.enabled) {
          updateRampConfig({ startBpm: Math.min(tappedBpm, MAX_BPM - 1) });
        } else {
          setBpm(tappedBpm);
        }
      }
    }
  }, [setBpm, unlockAudio, updateRampConfig]);

  const recordClean = useCallback(() => {
    const prevBpm = bpmRef.current;
    const result = computeCleanLadderStep({
      currentBpm: prevBpm,
      currentStreak: cleanStreakRef.current,
      highestCleanBpm: highestCleanBpmRef.current,
      stepSize: ladderStepRef.current,
      repsRequired: ladderRepsRef.current,
    });

    bpmRef.current = result.nextBpm;
    cleanStreakRef.current = result.nextStreak;
    highestCleanBpmRef.current = result.nextHighestCleanBpm;

    setBpmState(result.nextBpm);
    setCleanStreak(result.nextStreak);
    setHighestCleanBpm(result.nextHighestCleanBpm);
    setLastLadderEvent({
      type: result.leveledUp ? "level_up" : "clean",
      previousBpm: prevBpm,
      newBpm: result.nextBpm,
      streakAfter: result.nextStreak,
      timestamp: Date.now(),
    });

    if (result.leveledUp) {
      triggerSubtleHaptic([18, 36, 26]);
      if (!mutedRef.current) {
        const ctx = unlockAudio();
        const gain = masterGainRef.current;
        if (ctx && gain) {
          playLadderUpChime(ctx, gain);
        }
      }
    } else {
      triggerSubtleHaptic(12);
    }
  }, [unlockAudio]);

  const recordMiss = useCallback(() => {
    const prevBpm = bpmRef.current;
    const result = computeMissLadderStep(prevBpm, ladderStepRef.current);

    bpmRef.current = result.nextBpm;
    cleanStreakRef.current = result.nextStreak;

    setBpmState(result.nextBpm);
    setCleanStreak(0);
    setLastLadderEvent({
      type: "miss",
      previousBpm: prevBpm,
      newBpm: result.nextBpm,
      streakAfter: 0,
      timestamp: Date.now(),
    });
    triggerSubtleHaptic(10);
  }, []);

  const resetLadderSession = useCallback(() => {
    cleanStreakRef.current = 0;
    highestCleanBpmRef.current = null;
    setCleanStreak(0);
    setHighestCleanBpm(null);
    setLastLadderEvent(null);
  }, []);

  const playCompleteCue = useCallback(() => {
    const ctx = audioCtxRef.current;
    const gain = masterGainRef.current;
    if (ctx && gain && (ctx.state as string) !== "closed" && !mutedRef.current) {
      if (ctx.state !== "running") {
        void ctx.resume().catch(() => {});
      }
      playSprintCompleteChime(ctx, gain);
    }
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      isPlayingRef.current = false;
      tickerRef.current?.dispose();
      tickerRef.current = null;
      mediaBridgeRef.current?.stop();
      mediaBridgeRef.current = null;
      if (releaseBgSessionRef.current) {
        releaseBgSessionRef.current();
        releaseBgSessionRef.current = null;
      }
      stopSilentKeepaliveNode();
      if (metronomeBusGainRef.current) {
        try {
          metronomeBusGainRef.current.disconnect();
        } catch {
          // Ignore disconnect errors
        }
        metronomeBusGainRef.current = null;
      }
      ctxStateListenerCleanupRef.current?.();
      ctxStateListenerCleanupRef.current = null;
      clearVisualTimers();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [clearVisualTimers, stopSilentKeepaliveNode]);

  const effectiveBpm = rampConfig.enabled
    ? rampStatus.effectiveBpm
    : burstConfig.enabled && isPlaying
      ? burstStatus.effectiveBpm
      : bpm;

  return {
    bpm,
    effectiveBpm,
    setBpm,
    timeSignature,
    setTimeSignature,
    mode,
    setMode,
    clickMode,
    setClickMode,
    grooveStyle,
    setGrooveStyle,
    isPlaying,
    activeBeat,
    isMuted,
    toggleMute,
    start,
    stop,
    togglePlay,
    unlockAudio,
    tapTempo,
    playCompleteCue,
    // Speed-Burst Trainer
    burstConfig,
    burstStatus,
    updateBurstConfig,
    // Two-Point Tempo Ramp
    rampConfig,
    rampStatus,
    updateRampConfig,
    resetRamp,
    // BPM Ladder
    cleanStreak,
    highestCleanBpm,
    lastLadderEvent,
    recordClean,
    recordMiss,
    resetLadderSession,
  };
}
