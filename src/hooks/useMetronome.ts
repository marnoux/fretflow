import { useCallback, useEffect, useRef, useState } from "react";
import type { LadderEvent, TempoMode, TimeSignature } from "../types/practice";
import {
  createAudioContext,
  getStepDurationSeconds,
  getStepsPerMeasure,
  playLadderUpChime,
  playSprintCompleteChime,
  scheduleClickStep,
  scheduleDrumGrooveStep,
} from "../utils/audioSynth";
import { unlockAudioContext } from "../utils/iosAudioSession";

export const MIN_BPM = 40;
export const MAX_BPM = 240;

const SCHEDULE_AHEAD_TIME_SEC = 0.1;
const LOOKAHEAD_INTERVAL_MS = 25;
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
  masterVolume: number;
  ladderStep: number;
  ladderRepsRequired: number;
}

export function useMetronome(options: UseMetronomeOptions) {
  const {
    initialBpm = 100,
    mode,
    onModeChange,
    masterVolume,
    ladderStep,
    ladderRepsRequired,
  } = options;

  const [bpm, setBpmState] = useState<number>(() => clampBpm(initialBpm));
  const [timeSignature, setTimeSignatureState] = useState<TimeSignature>("4/4");
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [activeBeat, setActiveBeat] = useState<number>(-1);
  const [isMuted, setIsMuted] = useState<boolean>(false);

  // BPM Ladder state
  const [cleanStreak, setCleanStreak] = useState<number>(0);
  const [highestCleanBpm, setHighestCleanBpm] = useState<number | null>(null);
  const [lastLadderEvent, setLastLadderEvent] = useState<LadderEvent | null>(
    null,
  );

  // Refs synced for lock-free Web Audio lookahead scheduling
  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const schedulerTimerRef = useRef<number | null>(null);
  const visualTimersRef = useRef<Set<number>>(new Set());
  const nextNoteTimeRef = useRef<number>(0);
  const currentStepRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);

  const bpmRef = useRef<number>(bpm);
  const modeRef = useRef<TempoMode>(mode);
  const timeSignatureRef = useRef<TimeSignature>(timeSignature);
  const volumeRef = useRef<number>(masterVolume);
  const mutedRef = useRef<boolean>(isMuted);

  const cleanStreakRef = useRef<number>(cleanStreak);
  const highestCleanBpmRef = useRef<number | null>(highestCleanBpm);
  const ladderStepRef = useRef<number>(ladderStep);
  const ladderRepsRef = useRef<number>(ladderRepsRequired);
  const tapTimesRef = useRef<number[]>([]);

  useEffect(() => {
    bpmRef.current = bpm;
  }, [bpm]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    timeSignatureRef.current = timeSignature;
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

  const clearVisualTimers = useCallback(() => {
    visualTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    visualTimersRef.current.clear();
  }, []);

  /**
   * Synchronously initializes or resumes the AudioContext inside a user tap/click handler.
   * Required for reliable audio playback on iOS Safari and mobile Chrome.
   */
  const unlockAudio = useCallback((): AudioContext | null => {
    if (!audioCtxRef.current) {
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
    }

    return unlockAudioContext(audioCtxRef.current);
  }, []);

  const scheduleStep = useCallback(
    (stepIndex: number, scheduledTime: number) => {
      const ctx = audioCtxRef.current;
      const gain = masterGainRef.current;
      if (!ctx || !gain) {
        return;
      }

      const sig = timeSignatureRef.current;
      const currentMode = modeRef.current;

      if (currentMode === "groove") {
        scheduleDrumGrooveStep(ctx, gain, scheduledTime, stepIndex, sig);
      } else {
        scheduleClickStep(ctx, gain, scheduledTime, stepIndex, sig);
      }

      // Sync beat indicator visual pulse to the exact audio playback instant
      const isVisualBeat = sig === "6/8" ? true : stepIndex % 2 === 0;
      if (isVisualBeat) {
        const visualBeatIdx =
          sig === "6/8" ? stepIndex : Math.floor(stepIndex / 2);
        const delayMs = Math.max(0, (scheduledTime - ctx.currentTime) * 1000);
        const timerId = window.setTimeout(() => {
          visualTimersRef.current.delete(timerId);
          if (isPlayingRef.current) {
            setActiveBeat(visualBeatIdx);
          }
        }, delayMs);
        visualTimersRef.current.add(timerId);
      }
    },
    [],
  );

  const runLookahead = useCallback(() => {
    const ctx = audioCtxRef.current;
    if (!ctx || !isPlayingRef.current) {
      return;
    }

    // Recover cleanly if tab was suspended for a long time
    if (nextNoteTimeRef.current < ctx.currentTime - 0.25) {
      nextNoteTimeRef.current = ctx.currentTime + 0.04;
    }

    while (
      nextNoteTimeRef.current <
      ctx.currentTime + SCHEDULE_AHEAD_TIME_SEC
    ) {
      const sig = timeSignatureRef.current;
      const totalSteps = getStepsPerMeasure(sig);
      const stepInMeasure = currentStepRef.current % totalSteps;

      scheduleStep(stepInMeasure, nextNoteTimeRef.current);

      const stepDuration = getStepDurationSeconds(bpmRef.current, sig);
      nextNoteTimeRef.current += stepDuration;
      currentStepRef.current = (stepInMeasure + 1) % totalSteps;
    }

    schedulerTimerRef.current = window.setTimeout(
      runLookahead,
      LOOKAHEAD_INTERVAL_MS,
    );
  }, [scheduleStep]);

  const start = useCallback(() => {
    const ctx = unlockAudio();
    if (!ctx) {
      return;
    }
    if (isPlayingRef.current) {
      return;
    }

    isPlayingRef.current = true;
    setIsPlaying(true);
    currentStepRef.current = 0;
    nextNoteTimeRef.current = ctx.currentTime + 0.04;
    runLookahead();
  }, [runLookahead, unlockAudio]);

  const stop = useCallback(() => {
    isPlayingRef.current = false;
    setIsPlaying(false);
    setActiveBeat(-1);
    if (schedulerTimerRef.current !== null) {
      window.clearTimeout(schedulerTimerRef.current);
      schedulerTimerRef.current = null;
    }
    clearVisualTimers();
  }, [clearVisualTimers]);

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
  }, []);

  const setMode = useCallback(
    (nextMode: TempoMode) => {
      modeRef.current = nextMode;
      onModeChange?.(nextMode);
    },
    [onModeChange],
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
        setBpm(60000 / avgMs);
      }
    }
  }, [setBpm, unlockAudio]);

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
      if (schedulerTimerRef.current !== null) {
        window.clearTimeout(schedulerTimerRef.current);
      }
      clearVisualTimers();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [clearVisualTimers]);

  return {
    bpm,
    setBpm,
    timeSignature,
    setTimeSignature,
    mode,
    setMode,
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
    // BPM Ladder
    cleanStreak,
    highestCleanBpm,
    lastLadderEvent,
    recordClean,
    recordMiss,
    resetLadderSession,
  };
}
