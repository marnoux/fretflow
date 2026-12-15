import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Download,
  Headphones,
  HelpCircle,
  Loader2,
  Music2,
  Pause,
  Play,
  Radio,
  RotateCcw,
  SkipForward,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import type { PitchClass } from "../../types/scalePlayer";
import type {
  EarTrainerTuning,
  MetalPocketBacking,
  MetalPocketBucketId,
  MetalPocketSettings,
  MetalPocketVoiceMode,
} from "../../types/earTrainer";
import { usePractice } from "../../context/PracticeContext";
import {
  signalPracticeActivity,
  useActiveFeatureDwell,
} from "../../hooks/useFeatureTracking";
import {
  ALL_METAL_POCKET_BUCKETS,
  createDefaultMetalPocketState,
} from "../../utils/earTrainerDefaults";
import { EarTrainerAudioEngine } from "../../utils/earTrainerAudio";
import { getKeyMeta, getNoteNameForDegree } from "../../utils/earTrainerTheory";
import {
  METAL_BUCKETS,
  METAL_BUCKET_BY_ID,
  METAL_INTERVALS_FRETS_1_TO_12,
  METAL_INTERVAL_BY_FRET,
} from "../../utils/metalEarBuckets";
import {
  buildMetalPocketBag,
  describeMetalPocketMediaSubtitle,
  describeMetalPocketPool,
  getFretsForMetalBuckets,
  getMetalPocketAnswerSpeech,
  getMetalPocketPrefetchClips,
  toggleMetalPocketBucket,
} from "../../utils/metalPocket";
import { PocketMediaKeepalive } from "../../utils/pocketMediaKeepalive";
import {
  getVoiceCacheStatus,
  prefetchVoiceClips,
  preloadAllVoiceClips,
  speakVoiceClips,
  stopVoiceCoach,
  unlockVoiceCoach,
  type VoiceCacheStatus,
} from "../../utils/voiceCoach";

const INLAY_FRETS_12 = new Set([3, 5, 7, 9, 12]);
const THINK_OPTIONS = [2, 3, 4, 5, 6] as const;

type PocketPhase = "idle" | "playing" | "thinking" | "revealed";

const BACKING_OPTIONS: readonly {
  id: MetalPocketBacking;
  label: string;
  desc: string;
  icon: typeof Zap;
}[] = [
  {
    id: "chug",
    label: "0-0 Chug",
    desc: "Palm-muted chugs into interval",
    icon: Zap,
  },
  {
    id: "drone",
    label: "Open Drone",
    desc: "Continuous distorted drone",
    icon: Radio,
  },
  {
    id: "root-note",
    label: "0 → Note",
    desc: "Single open root then interval",
    icon: Volume2,
  },
];

const VOICE_OPTIONS: readonly {
  id: MetalPocketVoiceMode;
  label: string;
}[] = [
  { id: "kokoro", label: "Kokoro (Lock-Screen)" },
  { id: "full-tts", label: "Full Callout (TTS)" },
  { id: "off", label: "Voice Off" },
];

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  return target.isContentEditable;
}

export interface OpenAMetalPocketPanelProps {
  rootPc: PitchClass;
  register: "mid-5th" | "low-7th";
  tuning: EarTrainerTuning;
  noteVolume: number;
  globalMasterVolume: number;
  audioEngine: EarTrainerAudioEngine;
  isActive: boolean;
  disableShortcuts: boolean;
  onRunningChange: (running: boolean) => void;
  onLogToPractice?: (payload: {
    section: string;
    durationSeconds: number;
    note?: string;
  }) => void;
}

export function OpenAMetalPocketPanel({
  rootPc,
  register,
  tuning,
  noteVolume,
  globalMasterVolume,
  audioEngine,
  isActive,
  disableShortcuts,
  onRunningChange,
  onLogToPractice,
}: OpenAMetalPocketPanelProps) {
  const { earTrainerState, setEarTrainerState, trackFeatureUse } = usePractice();
  const persisted =
    earTrainerState.metalPocket ?? createDefaultMetalPocketState();
  const settings = persisted.settings;

  const [isRunning, setIsRunning] = useState(false);
  const [phase, setPhase] = useState<PocketPhase>("idle");
  const [currentFret, setCurrentFret] = useState<number | null>(null);
  const [userGuessFret, setUserGuessFret] = useState<number | null>(null);
  const [thinkProgress, setThinkProgress] = useState(0);
  const [flashingFret, setFlashingFret] = useState<number | null>(null);
  const [targetPulse, setTargetPulse] = useState(false);

  const [sessionPrompts, setSessionPrompts] = useState(0);
  const [screenGuessed, setScreenGuessed] = useState(0);
  const [screenCorrect, setScreenCorrect] = useState(0);
  const [sessionDurationSec, setSessionDurationSec] = useState(0);
  const [loggedToPractice, setLoggedToPractice] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  const [voiceCache, setVoiceCache] = useState<VoiceCacheStatus | null>(null);
  const [isCachingVoice, setIsCachingVoice] = useState(false);
  const [cacheProgress, setCacheProgress] = useState<{
    loaded: number;
    total: number;
  } | null>(null);

  useActiveFeatureDwell(["train.ear_metal_pocket"], {
    active: isActive && isRunning,
    keepAlive: isRunning,
  });

  // Refs for fresh state inside timers, MediaSession callbacks, and Web Audio events
  const runningRef = useRef(false);
  const cycleTokenRef = useRef(0);
  const phaseRef = useRef<PocketPhase>("idle");
  const targetHitRef = useRef(false);
  const currentFretRef = useRef<number | null>(null);
  const settingsRef = useRef(settings);
  const rootPcRef = useRef(rootPc);
  const registerRef = useRef(register);
  const tuningRef = useRef(tuning);
  const volumeRef = useRef(globalMasterVolume);
  const noteVolumeRef = useRef(noteVolume);
  const bagRef = useRef<number[]>([]);
  const lastFretRef = useRef<number | null>(null);
  const timersRef = useRef<Set<number>>(new Set());
  const rafRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const sessionStartRef = useRef<number | null>(null);
  const mediaBridgeRef = useRef<PocketMediaKeepalive | null>(null);

  if (!mediaBridgeRef.current) {
    mediaBridgeRef.current = new PocketMediaKeepalive();
  }

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    registerRef.current = register;
  }, [register]);
  useEffect(() => {
    tuningRef.current = tuning;
  }, [tuning]);
  useEffect(() => {
    volumeRef.current = globalMasterVolume;
  }, [globalMasterVolume]);
  useEffect(() => {
    noteVolumeRef.current = noteVolume;
  }, [noteVolume]);

  useEffect(() => {
    let alive = true;
    void getVoiceCacheStatus().then((status) => {
      if (alive) setVoiceCache(status);
    });
    return () => {
      alive = false;
    };
  }, []);

  const keyMeta = getKeyMeta(rootPc);
  const activeFrets = useMemo(
    () => getFretsForMetalBuckets(settings.buckets),
    [settings.buckets],
  );
  const activeFretSet = useMemo(() => new Set(activeFrets), [activeFrets]);
  const poolLabel = useMemo(
    () => describeMetalPocketPool(settings.buckets),
    [settings.buckets],
  );
  const allBucketsSelected =
    settings.buckets.length >= ALL_METAL_POCKET_BUCKETS.length;

  const clearPendingTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current.clear();
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current.delete(id);
      fn();
    }, ms);
    timersRef.current.add(id);
    return id;
  }, []);

  const flashFretBriefly = useCallback((fret: number, ms = 520) => {
    setFlashingFret(fret);
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      flashTimerRef.current = null;
      setFlashingFret(null);
    }, ms);
  }, []);

  const incrementPromptsHeard = useCallback(() => {
    setSessionPrompts((c) => c + 1);
    setEarTrainerState((prev) => {
      const prevPocket = prev.metalPocket ?? createDefaultMetalPocketState();
      return {
        ...prev,
        metalPocket: {
          ...prevPocket,
          promptsHeard: prevPocket.promptsHeard + 1,
        },
      };
    });
  }, [setEarTrainerState]);

  const stopSession = useCallback(() => {
    const wasRunning = runningRef.current;
    runningRef.current = false;
    cycleTokenRef.current += 1;
    clearPendingTimers();
    stopVoiceCoach();
    audioEngine.duckDrone(false);
    audioEngine.stopActiveNotes();
    audioEngine.stopDrone(0.18);
    mediaBridgeRef.current?.stop();

    if (wasRunning && sessionStartRef.current !== null) {
      const elapsed = Math.max(
        1,
        Math.round((Date.now() - sessionStartRef.current) / 1000),
      );
      setSessionDurationSec((prev) => prev + elapsed);
      sessionStartRef.current = null;
    }

    phaseRef.current = "idle";
    targetHitRef.current = false;
    setIsRunning(false);
    setPhase("idle");
    setThinkProgress(0);
    setTargetPulse(false);
    setFlashingFret(null);
    onRunningChange(false);
  }, [audioEngine, clearPendingTimers, onRunningChange]);

  const runNextPromptRef = useRef<() => void>(() => {});

  const revealCurrentPrompt = useCallback(
    (token: number, guessedFret: number | null) => {
      if (!runningRef.current || cycleTokenRef.current !== token) return;
      if (phaseRef.current === "revealed") return;
      const fret = currentFretRef.current;
      if (fret === null) return;

      clearPendingTimers();
      phaseRef.current = "revealed";
      setPhase("revealed");
      setThinkProgress(1);
      setTargetPulse(false);
      setUserGuessFret(guessedFret);

      incrementPromptsHeard();
      signalPracticeActivity("train");

      if (guessedFret !== null) {
        const isCorrect = guessedFret === fret;
        setScreenGuessed((g) => g + 1);
        if (isCorrect) {
          setScreenCorrect((c) => c + 1);
        }
        audioEngine.playPocketFeedbackChime(isCorrect);
      }

      const meta = METAL_INTERVAL_BY_FRET[fret];
      if (meta) {
        mediaBridgeRef.current?.updateMetadata({
          title: `Open-${getKeyMeta(rootPcRef.current).label} Metal · Pocket Mode`,
          subtitle: describeMetalPocketMediaSubtitle(
            rootPcRef.current,
            settingsRef.current,
            meta,
          ),
        });
      }
      flashFretBriefly(fret, 1100);

      const finishReveal = () => {
        if (!runningRef.current || cycleTokenRef.current !== token) return;
        audioEngine.duckDrone(false);

        const s = settingsRef.current;
        if (s.replayAndResolve) {
          const replayMs = audioEngine.playMetalPocketReveal(
            rootPcRef.current,
            fret,
            {
              register: registerRef.current,
              resolve: true,
              onStep: (playedFret) => {
                if (runningRef.current && cycleTokenRef.current === token) {
                  flashFretBriefly(playedFret, 620);
                }
              },
            },
          );
          scheduleTimer(() => {
            if (!runningRef.current || cycleTokenRef.current !== token) return;
            runNextPromptRef.current();
          }, replayMs + 1050);
        } else {
          scheduleTimer(() => {
            if (!runningRef.current || cycleTokenRef.current !== token) return;
            runNextPromptRef.current();
          }, 1150);
        }
      };

      const speechDelayMs = guessedFret !== null ? 240 : 80;
      scheduleTimer(() => {
        if (!runningRef.current || cycleTokenRef.current !== token) return;
        const s = settingsRef.current;

        if (s.voiceMode === "off") {
          finishReveal();
          return;
        }

        if (s.backing === "drone") {
          audioEngine.duckDrone(true);
        }

        const speech = getMetalPocketAnswerSpeech({
          rootPc: rootPcRef.current,
          fret,
          settings: s,
          userGuessFret: guessedFret,
        });
        const voiceVol = Math.max(
          0.28,
          Math.min(1, volumeRef.current * Math.max(0.55, noteVolumeRef.current)),
        );

        speakVoiceClips(speech.clipIds, {
          volume: voiceVol,
          gapMs: 180,
          fallbackText: speech.fallbackText,
          onEnd: finishReveal,
        });
      }, speechDelayMs);
    },
    [
      audioEngine,
      clearPendingTimers,
      flashFretBriefly,
      incrementPromptsHeard,
      scheduleTimer,
    ],
  );

  const playPromptForFret = useCallback(
    (fret: number) => {
      if (!runningRef.current) return;

      const token = ++cycleTokenRef.current;
      clearPendingTimers();
      stopVoiceCoach();
      audioEngine.duckDrone(false);
      mediaBridgeRef.current?.ensureAudioPlaying();

      currentFretRef.current = fret;
      targetHitRef.current = false;
      setCurrentFret(fret);
      setUserGuessFret(null);
      phaseRef.current = "playing";
      setPhase("playing");
      setThinkProgress(0);
      setFlashingFret(null);
      setTargetPulse(false);

      const s = settingsRef.current;
      const rPc = rootPcRef.current;

      mediaBridgeRef.current?.updateMetadata({
        title: `Open-${getKeyMeta(rPc).label} Metal · Pocket Mode`,
        subtitle: describeMetalPocketMediaSubtitle(rPc, s, null),
      });

      if (s.backing === "drone") {
        audioEngine.startDrone(rPc, "distorted-a", tuningRef.current);
      } else {
        audioEngine.stopDrone(0.18);
      }

      const { noteOnsetMs } = audioEngine.playMetalPocketCue(rPc, fret, {
        backing: s.backing,
        register: registerRef.current,
        onAnchorHit: () => {
          if (runningRef.current && cycleTokenRef.current === token) {
            flashFretBriefly(0, 170);
          }
        },
        onTargetHit: () => {
          if (runningRef.current && cycleTokenRef.current === token) {
            targetHitRef.current = true;
            setTargetPulse(true);
          }
        },
      });

      scheduleTimer(() => {
        if (!runningRef.current || cycleTokenRef.current !== token) return;

        targetHitRef.current = true;
        phaseRef.current = "thinking";
        setPhase("thinking");
        const thinkMs = settingsRef.current.thinkSeconds * 1000;
        const thinkStart = performance.now();

        const tickBar = () => {
          if (!runningRef.current || cycleTokenRef.current !== token) return;
          const pct = Math.min(1, (performance.now() - thinkStart) / thinkMs);
          setThinkProgress(pct);
          if (pct < 1) {
            rafRef.current = window.requestAnimationFrame(tickBar);
          } else {
            rafRef.current = null;
          }
        };
        rafRef.current = window.requestAnimationFrame(tickBar);

        scheduleTimer(() => {
          revealCurrentPrompt(token, null);
        }, thinkMs);
      }, noteOnsetMs + 480);
    },
    [
      audioEngine,
      clearPendingTimers,
      flashFretBriefly,
      revealCurrentPrompt,
      scheduleTimer,
    ],
  );

  const runNextPrompt = useCallback(() => {
    if (!runningRef.current) return;
    if (bagRef.current.length === 0) {
      bagRef.current = buildMetalPocketBag(
        settingsRef.current.buckets,
        lastFretRef.current,
      );
    }
    const nextFret = bagRef.current.shift();
    if (nextFret === undefined) {
      stopSession();
      return;
    }
    lastFretRef.current = nextFret;
    playPromptForFret(nextFret);
  }, [playPromptForFret, stopSession]);

  runNextPromptRef.current = runNextPrompt;

  const replayCurrentPrompt = useCallback(() => {
    if (!runningRef.current) return;
    const fret = currentFretRef.current;
    if (fret === null) {
      runNextPrompt();
      return;
    }
    playPromptForFret(fret);
  }, [playPromptForFret, runNextPrompt]);

  const startSessionRef = useRef<() => void>(() => {});

  const startSession = useCallback((): void => {
    audioEngine.unlock();
    unlockVoiceCoach();
    prefetchVoiceClips(
      getMetalPocketPrefetchClips(rootPcRef.current, settingsRef.current),
    );

    runningRef.current = true;
    sessionStartRef.current = Date.now();
    trackFeatureUse("train.ear_metal_pocket");
    setLoggedToPractice(false);
    setIsRunning(true);
    onRunningChange(true);

    const rPc = rootPcRef.current;
    mediaBridgeRef.current?.start({
      title: `Open-${getKeyMeta(rPc).label} Metal · Pocket Mode`,
      subtitle: describeMetalPocketMediaSubtitle(rPc, settingsRef.current, null),
      onPlay: () => {
        if (!runningRef.current) {
          startSessionRef.current();
        }
      },
      onPause: () => {
        stopSession();
      },
      onNext: () => {
        if (runningRef.current) {
          runNextPrompt();
        }
      },
      onPrevious: () => {
        if (runningRef.current) {
          replayCurrentPrompt();
        }
      },
    });

    runNextPrompt();
  }, [
    audioEngine,
    onRunningChange,
    replayCurrentPrompt,
    runNextPrompt,
    stopSession,
    trackFeatureUse,
  ]);

  useEffect(() => {
    startSessionRef.current = startSession;
  }, [startSession]);

  const toggleSession = useCallback(() => {
    if (runningRef.current) {
      stopSession();
    } else {
      startSession();
    }
  }, [startSession, stopSession]);

  const updateSettings = useCallback(
    (patch: Partial<MetalPocketSettings>, restartIfRunning = false) => {
      const next: MetalPocketSettings = {
        ...settingsRef.current,
        ...patch,
      };
      settingsRef.current = next;

      setEarTrainerState((prev) => {
        const prevPocket = prev.metalPocket ?? createDefaultMetalPocketState();
        return {
          ...prev,
          metalPocket: {
            ...prevPocket,
            settings: next,
          },
        };
      });

      const poolChanged = patch.buckets !== undefined;
      if (poolChanged) {
        bagRef.current = [];
      }

      if (
        poolChanged ||
        patch.voiceMode === "kokoro" ||
        patch.speakNoteName !== undefined
      ) {
        prefetchVoiceClips(getMetalPocketPrefetchClips(rootPcRef.current, next));
      }

      if (runningRef.current) {
        if (patch.backing !== undefined) {
          if (patch.backing === "drone") {
            audioEngine.startDrone(
              rootPcRef.current,
              "distorted-a",
              tuningRef.current,
            );
          } else {
            audioEngine.duckDrone(false);
            audioEngine.stopDrone(0.18);
          }
        }

        if (phaseRef.current !== "revealed") {
          mediaBridgeRef.current?.updateMetadata({
            title: `Open-${getKeyMeta(rootPcRef.current).label} Metal · Pocket Mode`,
            subtitle: describeMetalPocketMediaSubtitle(
              rootPcRef.current,
              next,
              null,
            ),
          });
        }

        if (restartIfRunning) {
          runNextPrompt();
        } else if (poolChanged && currentFretRef.current !== null) {
          const validFrets = new Set(getFretsForMetalBuckets(next.buckets));
          if (!validFrets.has(currentFretRef.current)) {
            runNextPrompt();
          }
        }
      }
    },
    [audioEngine, runNextPrompt, setEarTrainerState],
  );

  // Sync Drone Key changes live while running
  useEffect(() => {
    const prevRoot = rootPcRef.current;
    rootPcRef.current = rootPc;
    if (prevRoot === rootPc) return;

    prefetchVoiceClips(getMetalPocketPrefetchClips(rootPc, settingsRef.current));
    if (runningRef.current) {
      if (settingsRef.current.backing === "drone") {
        audioEngine.startDrone(rootPc, "distorted-a", tuningRef.current);
      }
      runNextPrompt();
    }
  }, [audioEngine, rootPc, runNextPrompt]);

  // Re-assert silent keepalive element when returning to foreground
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "visible" && runningRef.current) {
        mediaBridgeRef.current?.ensureAudioPlaying();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  // Stop cleanly when leaving tab / switching to Sandbox / unmounting
  useEffect(() => {
    if (!isActive && runningRef.current) {
      stopSession();
    }
  }, [isActive, stopSession]);

  useEffect(() => {
    return () => {
      runningRef.current = false;
      cycleTokenRef.current += 1;
      clearPendingTimers();
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
      stopVoiceCoach();
      audioEngine.duckDrone(false);
      audioEngine.stopActiveNotes();
      audioEngine.stopDrone(0.15);
      mediaBridgeRef.current?.stop();
      onRunningChange(false);
    };
  }, [audioEngine, clearPendingTimers, onRunningChange]);

  // Desktop keyboard shortcuts (Space = Play/Pause, N/Right = Next, R = Replay)
  useEffect(() => {
    if (!isActive || disableShortcuts) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) {
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        toggleSession();
      } else if (
        (e.key === "ArrowRight" || e.key.toLowerCase() === "n") &&
        runningRef.current
      ) {
        e.preventDefault();
        runNextPrompt();
      } else if (e.key.toLowerCase() === "r" && runningRef.current) {
        e.preventDefault();
        replayCurrentPrompt();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    disableShortcuts,
    isActive,
    replayCurrentPrompt,
    runNextPrompt,
    toggleSession,
  ]);

  const handleTapFret = useCallback(
    (fret: number) => {
      audioEngine.unlock();

      // While idle/paused, tapping any fret auditions it freely
      if (!runningRef.current) {
        flashFretBriefly(fret, fret === 0 ? 200 : 540);
        audioEngine.playMetalFretNote(rootPcRef.current, fret, {
          register: fret === 0 ? "low-7th" : registerRef.current,
          palmMute: fret === 0,
          duration: fret === 0 ? 0.16 : 1.35,
          stopPrevious: fret !== 0,
        });
        return;
      }

      // Open 0 always acts as a quick palm-muted root anchor check without ending the turn
      if (fret === 0) {
        flashFretBriefly(0, 180);
        audioEngine.playMetalFretNote(rootPcRef.current, 0, {
          register: "low-7th",
          palmMute: true,
          duration: 0.16,
          stopPrevious: false,
        });
        return;
      }

      // Once the interval note has sounded, tapping an in-pool fret submits an instant on-screen guess
      if (
        (phaseRef.current === "thinking" ||
          (phaseRef.current === "playing" && targetHitRef.current)) &&
        currentFretRef.current !== null
      ) {
        revealCurrentPrompt(cycleTokenRef.current, fret);
        return;
      }

      // During revealed phase, allow quick auditioning/comparison
      if (phaseRef.current === "revealed") {
        flashFretBriefly(fret, 450);
        audioEngine.playMetalFretNote(rootPcRef.current, fret, {
          register: registerRef.current,
          palmMute: false,
          duration: 0.9,
          stopPrevious: true,
        });
      }
    },
    [audioEngine, flashFretBriefly, revealCurrentPrompt],
  );

  const handleCacheOfflineVoice = useCallback(async () => {
    if (isCachingVoice) return;
    setIsCachingVoice(true);
    try {
      await preloadAllVoiceClips((p) => setCacheProgress(p));
      const status = await getVoiceCacheStatus();
      setVoiceCache(status);
    } finally {
      setIsCachingVoice(false);
      setCacheProgress(null);
    }
  }, [isCachingVoice]);

  const handleLogSession = useCallback(() => {
    if (!onLogToPractice || loggedToPractice || sessionPrompts === 0) return;
    const totalSec = Math.max(30, sessionDurationSec);
    const accuracyPart =
      screenGuessed > 0
        ? ` · ${screenCorrect}/${screenGuessed} tapped right`
        : "";
    onLogToPractice({
      section: `Open-${keyMeta.label} Metal Pocket · ${poolLabel}`,
      durationSeconds: totalSec,
      note: `${sessionPrompts} intervals heard (${settings.backing}, ${settings.thinkSeconds}s think)${accuracyPart}`,
    });
    setLoggedToPractice(true);
  }, [
    keyMeta.label,
    loggedToPractice,
    onLogToPractice,
    poolLabel,
    screenCorrect,
    screenGuessed,
    sessionDurationSec,
    sessionPrompts,
    settings.backing,
    settings.thinkSeconds,
  ]);

  const revealedMeta =
    phase === "revealed" && currentFret !== null
      ? METAL_INTERVAL_BY_FRET[currentFret] ?? null
      : null;
  const revealedBucket = revealedMeta
    ? METAL_BUCKET_BY_ID[revealedMeta.bucketId]
    : null;
  const guessedMeta =
    userGuessFret !== null ? METAL_INTERVAL_BY_FRET[userGuessFret] ?? null : null;
  const wasGuessCorrect =
    revealedMeta !== null &&
    userGuessFret !== null &&
    userGuessFret === revealedMeta.fret;
  const wasGuessWrong =
    revealedMeta !== null &&
    userGuessFret !== null &&
    userGuessFret !== revealedMeta.fret;

  const accuracyPct =
    screenGuessed > 0 ? Math.round((screenCorrect / screenGuessed) * 100) : null;

  return (
    <div className="space-y-4">
      {/* Main Pocket Stage Card */}
      <section className="rounded-3xl border border-zinc-800/90 bg-gradient-to-b from-zinc-900/60 via-zinc-950/95 to-zinc-950 p-4 sm:p-5 space-y-4 shadow-2xl">
        {/* Status & Utility Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                !isRunning
                  ? "border-zinc-700 bg-zinc-900 text-zinc-300"
                  : phase === "playing"
                    ? "border-amber-400/45 bg-amber-500/15 text-amber-200"
                    : phase === "thinking"
                      ? "border-cyan-400/45 bg-cyan-500/15 text-cyan-200"
                      : wasGuessCorrect
                        ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                        : wasGuessWrong
                          ? "border-rose-400/50 bg-rose-500/15 text-rose-200"
                          : "border-emerald-400/45 bg-emerald-500/15 text-emerald-200"
              }`}
            >
              <Headphones
                className={`h-3 w-3 ${isRunning ? "animate-pulse" : ""}`}
                aria-hidden="true"
              />
              {!isRunning
                ? "Pocket Ready"
                : phase === "playing"
                  ? "Listen…"
                  : phase === "thinking"
                    ? `Guess (${settings.thinkSeconds}s)…`
                    : wasGuessCorrect
                      ? "Nailed it!"
                      : wasGuessWrong
                        ? "Not quite"
                        : "Answer"}
            </span>

            <span className="text-[11px] text-zinc-400 tabular-nums">
              {activeFrets.length}{" "}
              {activeFrets.length === 1 ? "interval" : "intervals"} ·{" "}
              {persisted.promptsHeard} heard
              {accuracyPct !== null
                ? ` · ${screenCorrect}/${screenGuessed} (${accuracyPct}%)`
                : ""}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {voiceCache?.cacheSupported && !voiceCache.isFullyCached && (
              <button
                type="button"
                disabled={isCachingVoice}
                onClick={() => void handleCacheOfflineVoice()}
                title="Download all Kokoro voice clips for offline lock-screen pocket training"
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-300 hover:border-cyan-400/50 hover:text-cyan-200 disabled:opacity-60 touch-manipulation"
              >
                {isCachingVoice ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin text-cyan-300"
                    aria-hidden="true"
                  />
                ) : (
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {isCachingVoice && cacheProgress
                    ? `${cacheProgress.loaded}/${cacheProgress.total}`
                    : "Cache Offline"}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsHelpOpen((v) => !v)}
              aria-label="How Open-A Metal Pocket Mode works"
              aria-expanded={isHelpOpen}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-xl border transition-colors touch-manipulation ${
                isHelpOpen
                  ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Collapsible Quick Help */}
        {isHelpOpen && (
          <div className="rounded-2xl border border-cyan-400/30 bg-cyan-950/25 p-3.5 text-xs text-zinc-300 space-y-2 animate-slide-up">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-cyan-200">
                How Background Pocket Mode Works
              </span>
              <button
                type="button"
                onClick={() => setIsHelpOpen(false)}
                aria-label="Close help"
                className="text-zinc-400 hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="text-zinc-400 leading-relaxed">
              Press <strong className="text-zinc-100">Play</strong>, lock your
              phone or switch tabs, and listen over Open{" "}
              <strong className="text-amber-200">{keyMeta.label}</strong>.
              FretFlow plays a random high-gain interval from your selected
              buckets, pauses so you can guess it in your head, then speaks the
              answer and resolves it back home.
            </p>
            <p className="text-zinc-400 leading-relaxed">
              Watching the screen? Tap any fret{" "}
              <strong className="text-zinc-200">1–12</strong> during the
              countdown to check your guess immediately. Bluetooth earbud{" "}
              <strong className="text-zinc-200">Play/Pause</strong>,{" "}
              <strong className="text-zinc-200">Next</strong>, and{" "}
              <strong className="text-zinc-200">Previous (Replay)</strong>{" "}
              controls work automatically while running.
            </p>
          </div>
        )}

        {/* Center Live Stage */}
        <div className="min-h-[164px] flex flex-col items-center justify-center rounded-2xl border border-zinc-800/80 bg-[#07070a]/90 px-4 py-5 text-center space-y-3">
          {!isRunning ? (
            <div className="space-y-1.5 max-w-md">
              <h3 className="text-lg sm:text-xl font-bold tracking-tight text-zinc-100">
                Open {keyMeta.label} · {poolLabel}
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Press Play and slip your phone in your pocket or switch tabs.
                Guess each interval during the{" "}
                <span className="font-semibold text-zinc-200">
                  {settings.thinkSeconds}s
                </span>{" "}
                pause — FretFlow speaks the answer and resolves it so you know
                right away.
              </p>
            </div>
          ) : phase === "revealed" && revealedMeta && revealedBucket ? (
            <div className="w-full max-w-lg space-y-2.5 animate-slide-up">
              {wasGuessCorrect && (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/50 bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-200">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Spot on! You guessed Fret {revealedMeta.fret}
                </div>
              )}

              {wasGuessWrong && guessedMeta && (
                <div className="inline-flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-rose-400/45 bg-rose-500/15 px-3 py-1 text-xs font-semibold text-rose-200">
                  <span>
                    You guessed Fret {guessedMeta.fret} ({guessedMeta.shortName})
                  </span>
                  <span className="text-rose-400/70">·</span>
                  <span className="text-zinc-200">Actual answer below</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2">
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${revealedBucket.badgeClass}`}
                >
                  {revealedBucket.name}
                </span>
                <span className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-xs text-zinc-300">
                  {getNoteNameForDegree(rootPc, revealedMeta.semitone)} over{" "}
                  {keyMeta.label}
                </span>
              </div>

              <div className="text-2xl sm:text-3xl font-extrabold tracking-tight text-zinc-100">
                Fret {revealedMeta.fret} · {revealedMeta.intervalName}{" "}
                <span
                  className="font-mono text-xl sm:text-2xl"
                  style={{ color: revealedBucket.color }}
                >
                  ({revealedMeta.degreeLabel})
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs text-zinc-400">
                <Music2
                  className="h-3.5 w-3.5 text-zinc-500 shrink-0"
                  aria-hidden="true"
                />
                <span>{revealedMeta.songRefs.join(" · ")}</span>
              </div>
            </div>
          ) : (
            <div className="w-full max-w-md space-y-3">
              <div className="flex items-center justify-center gap-2">
                <span
                  aria-hidden="true"
                  className={`inline-block h-2.5 w-2.5 rounded-full transition-all duration-300 ${
                    phase === "thinking"
                      ? "bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.85)]"
                      : targetPulse
                        ? "bg-amber-400 scale-125 shadow-[0_0_14px_rgba(251,191,36,0.9)]"
                        : "bg-zinc-600"
                  }`}
                />
                <span className="text-lg sm:text-xl font-bold text-zinc-100">
                  {phase === "playing"
                    ? `Listen over Open ${keyMeta.label}…`
                    : "What interval is that?"}
                </span>
              </div>

              {/* Think countdown progress bar */}
              <div className="mx-auto h-2 w-full max-w-xs overflow-hidden rounded-full bg-zinc-800">
                <div
                  className={`h-full rounded-full transition-[background-color] ${
                    phase === "thinking" ? "bg-cyan-400" : "bg-amber-400/60"
                  }`}
                  style={{
                    width: `${
                      phase === "thinking"
                        ? Math.round(thinkProgress * 100)
                        : targetPulse
                          ? 14
                          : 5
                    }%`,
                  }}
                />
              </div>

              <p className="text-xs text-zinc-400">
                {phase === "thinking"
                  ? "Guess it in your head — or tap a fret below to check right away"
                  : settings.backing === "chug"
                    ? `Open ${keyMeta.label} chug → mystery interval`
                    : settings.backing === "drone"
                      ? `Sustaining Open ${keyMeta.label} drone → mystery interval`
                      : `Open ${keyMeta.label} root → mystery interval`}
              </p>
            </div>
          )}

          {/* Transport Buttons Row */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {isRunning && (
              <button
                id="btn-metal-pocket-replay"
                type="button"
                onClick={replayCurrentPrompt}
                aria-label="Replay current interval"
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 text-xs font-semibold text-zinc-300 hover:border-zinc-700 hover:text-white touch-manipulation"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Replay
              </button>
            )}

            <button
              id="btn-metal-pocket-play-pause"
              type="button"
              onClick={toggleSession}
              aria-label={
                isRunning
                  ? "Pause Open-A Metal Pocket Mode"
                  : "Start Open-A Metal Pocket Mode"
              }
              className={`inline-flex h-12 items-center gap-2 rounded-2xl px-6 text-sm font-bold shadow-lg transition-all active:scale-[0.98] touch-manipulation ${
                isRunning
                  ? "border border-cyan-400/55 bg-cyan-500/20 text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.22)] hover:bg-cyan-500/30"
                  : "bg-amber-400 text-zinc-950 hover:bg-amber-300"
              }`}
            >
              {isRunning ? (
                <>
                  <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                  Pause Pocket Mode
                </>
              ) : (
                <>
                  <Play
                    className="h-4 w-4 fill-current ml-0.5"
                    aria-hidden="true"
                  />
                  Start Pocket Mode
                </>
              )}
            </button>

            {isRunning && (
              <button
                id="btn-metal-pocket-next"
                type="button"
                onClick={runNextPrompt}
                aria-label="Skip to next interval"
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 text-xs font-semibold text-zinc-300 hover:border-zinc-700 hover:text-white touch-manipulation"
              >
                <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                Next
              </button>
            )}

            {!isRunning && sessionPrompts > 0 && onLogToPractice && (
              <button
                id="btn-metal-pocket-log"
                type="button"
                disabled={loggedToPractice}
                onClick={handleLogSession}
                className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors touch-manipulation ${
                  loggedToPractice
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                    : "border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-emerald-400/50 hover:text-emerald-200"
                }`}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {loggedToPractice
                  ? "Logged to Practice"
                  : `Log Session (${sessionPrompts})`}
              </button>
            )}
          </div>
        </div>

        {/* Interactive Tap-to-Guess Fret Strip (Frets 0..12) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-500 px-0.5">
            <span>
              {isRunning
                ? phase === "revealed"
                  ? "Revealed interval highlighted — tap any fret to compare"
                  : "Optional screen check: tap a fret below to lock in your guess"
                : "Tap any fret to warm up your ear before pressing Play"}
            </span>
            <span className="hidden sm:inline font-mono text-zinc-600">
              Space Play/Pause · R Replay · N Next
            </span>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="min-w-[680px] rounded-2xl border border-zinc-800/90 bg-[#07070a] p-3">
              <div
                className="grid gap-1.5 items-stretch"
                style={{
                  gridTemplateColumns:
                    "minmax(58px, 1fr) repeat(12, minmax(46px, 1fr))",
                }}
              >
                {/* Open String 0 Reference Button */}
                <button
                  id="btn-pocket-fret-0"
                  type="button"
                  onClick={() => handleTapFret(0)}
                  className={`relative flex flex-col items-center justify-between rounded-xl border-2 px-1.5 py-2.5 transition-all active:scale-95 touch-manipulation ${
                    flashingFret === 0
                      ? "border-white bg-amber-400/30 text-white shadow-[0_0_18px_rgba(255,255,255,0.65)] scale-[1.03]"
                      : "border-zinc-600 bg-zinc-900 text-zinc-100 hover:border-amber-400/70"
                  }`}
                  title={`Palm-muted Open ${keyMeta.label} reference chug (Fret 0)`}
                >
                  <span className="font-mono text-[10px] font-bold uppercase text-amber-300">
                    OPEN
                  </span>
                  <span className="font-mono text-lg font-extrabold leading-none">
                    0
                  </span>
                  <span className="text-[10px] font-semibold text-zinc-400">
                    {keyMeta.label} Ref
                  </span>
                </button>

                {/* Frets 1..12 */}
                {METAL_INTERVALS_FRETS_1_TO_12.map((item) => {
                  const bucket = METAL_BUCKET_BY_ID[item.bucketId];
                  const inPool = activeFretSet.has(item.fret);
                  const isRevealedTarget =
                    phase === "revealed" && currentFret === item.fret;
                  const isWrongUserGuess =
                    phase === "revealed" &&
                    userGuessFret === item.fret &&
                    currentFret !== item.fret;
                  const isCorrectUserGuess =
                    phase === "revealed" &&
                    userGuessFret === item.fret &&
                    currentFret === item.fret;
                  const isFlashing = flashingFret === item.fret;
                  const disabled = isRunning && !inPool && phase !== "revealed";
                  const noteName = getNoteNameForDegree(rootPc, item.semitone);
                  const isInlay = INLAY_FRETS_12.has(item.fret);

                  return (
                    <button
                      key={item.fret}
                      id={`btn-pocket-fret-${item.fret}`}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleTapFret(item.fret)}
                      style={{
                        borderColor: isCorrectUserGuess
                          ? "#34d399"
                          : isWrongUserGuess
                            ? "#fb7185"
                            : isFlashing || isRevealedTarget
                              ? "#ffffff"
                              : `${bucket.color}66`,
                        backgroundColor: isCorrectUserGuess
                          ? "rgba(16,185,129,0.34)"
                          : isWrongUserGuess
                            ? "rgba(244,63,94,0.28)"
                            : isFlashing || isRevealedTarget
                              ? `${bucket.color}48`
                              : `${bucket.color}12`,
                        opacity: !inPool && !isRevealedTarget ? 0.2 : 1,
                      }}
                      className={`relative flex flex-col items-center justify-between rounded-xl border px-1 py-2 transition-all touch-manipulation ${
                        disabled
                          ? "cursor-not-allowed"
                          : "active:scale-95 hover:scale-[1.03]"
                      } ${
                        isCorrectUserGuess
                          ? "ring-2 ring-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.55)] scale-105"
                          : isRevealedTarget || isFlashing
                            ? "ring-2 ring-white/90 shadow-[0_0_18px_rgba(255,255,255,0.5)] scale-105"
                            : isWrongUserGuess
                              ? "ring-1 ring-rose-400"
                              : ""
                      }`}
                    >
                      <span
                        className="text-[10px] font-bold leading-none"
                        style={{ color: bucket.color }}
                      >
                        {item.degreeLabel}
                      </span>
                      <span className="my-1 font-mono text-base font-extrabold text-zinc-100 leading-none">
                        {item.fret}
                      </span>
                      <span className="text-[10px] font-medium text-zinc-300 leading-none">
                        {noteName}
                      </span>
                      <span className="mt-1.5 flex h-1.5 items-center justify-center gap-0.5">
                        {item.fret === 12 ? (
                          <>
                            <span className="h-1 w-1 rounded-full bg-zinc-300" />
                            <span className="h-1 w-1 rounded-full bg-zinc-300" />
                          </>
                        ) : isInlay ? (
                          <span className="h-1 w-1 rounded-full bg-zinc-400" />
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pocket Mode Controls Deck */}
      <section
        aria-label="Pocket Mode settings"
        className="rounded-3xl border border-zinc-800/90 bg-zinc-950 p-4 sm:p-5 space-y-4 shadow-xl"
      >
        {/* Row 1: Emotional Bucket Pool Multi-Select */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Interval Pool (Emotional Buckets)
            </span>
            <span className="text-[11px] text-zinc-500 tabular-nums">
              {activeFrets.length} frets active
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              id="btn-pocket-pool-all"
              type="button"
              onClick={() =>
                updateSettings({ buckets: [...ALL_METAL_POCKET_BUCKETS] })
              }
              aria-pressed={allBucketsSelected}
              className={`h-8 rounded-xl border px-3 text-xs font-semibold transition-colors touch-manipulation ${
                allBucketsSelected
                  ? "border-zinc-500 bg-zinc-800 text-zinc-100"
                  : "border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              All 12
            </button>

            {METAL_BUCKETS.map((b) => {
              const selected = settings.buckets.includes(
                b.id as MetalPocketBucketId,
              );
              return (
                <button
                  key={b.id}
                  id={`btn-pocket-pool-${b.id}`}
                  type="button"
                  onClick={() =>
                    updateSettings({
                      buckets: toggleMetalPocketBucket(
                        settings.buckets,
                        b.id as MetalPocketBucketId,
                      ),
                    })
                  }
                  aria-pressed={selected}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors touch-manipulation ${
                    selected
                      ? b.badgeClass
                      : "border-zinc-800 bg-zinc-900/70 text-zinc-500 hover:border-zinc-700 hover:text-zinc-300"
                  }`}
                >
                  <span>{b.shortName}</span>
                  <span className="font-mono text-[10px] opacity-75">
                    {b.frets.join(",")}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 2: Backing Style & Think Pause */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Open-{keyMeta.label} Backing Cue
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1">
              {BACKING_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = settings.backing === opt.id;
                return (
                  <button
                    key={opt.id}
                    id={`btn-pocket-backing-${opt.id}`}
                    type="button"
                    title={opt.desc}
                    onClick={() => updateSettings({ backing: opt.id })}
                    aria-pressed={active}
                    className={`inline-flex h-8 items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold transition-colors touch-manipulation ${
                      active
                        ? "bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/45"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Guess Time Before Reveal
            </span>
            <div className="grid grid-cols-5 gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1">
              {THINK_OPTIONS.map((sec) => {
                const active = settings.thinkSeconds === sec;
                return (
                  <button
                    key={sec}
                    id={`btn-pocket-think-${sec}s`}
                    type="button"
                    onClick={() => updateSettings({ thinkSeconds: sec })}
                    aria-pressed={active}
                    className={`h-8 rounded-lg text-xs font-semibold tabular-nums transition-colors touch-manipulation ${
                      active
                        ? "bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/45"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {sec}s
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Row 3: Spoken Answer Voice + Extra Reveal Toggles */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 pt-1 border-t border-zinc-800/75">
          <div className="space-y-1.5">
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Spoken Answer Voice
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1">
              {VOICE_OPTIONS.map((opt) => {
                const active = settings.voiceMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    id={`btn-pocket-voice-${opt.id}`}
                    type="button"
                    onClick={() => updateSettings({ voiceMode: opt.id })}
                    aria-pressed={active}
                    className={`h-8 rounded-lg px-2 text-[11px] font-semibold transition-colors touch-manipulation ${
                      active
                        ? "bg-zinc-800 text-cyan-200 shadow-sm"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-zinc-500">
              {settings.voiceMode === "kokoro" ? (
                <>
                  Uses offline Kokoro studio degree clips (
                  <span className="text-zinc-300">Flat three</span>,{" "}
                  <span className="text-zinc-300">Five</span>…) — reliable on
                  locked iOS &amp; Android screens.
                </>
              ) : settings.voiceMode === "full-tts" ? (
                <>
                  Speaks full metal callouts (
                  <span className="text-zinc-300">
                    Tritone, fret 6, Evil tension
                  </span>
                  ) via device voice. Switch to Kokoro if iOS pauses TTS while
                  locked.
                </>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <VolumeX className="h-3 w-3" aria-hidden="true" />
                  Voice muted — audio replay &amp; screen reveal only.
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-start content-start gap-2 lg:pt-5">
            <button
              id="btn-pocket-toggle-resolve"
              type="button"
              onClick={() =>
                updateSettings({ replayAndResolve: !settings.replayAndResolve })
              }
              aria-pressed={settings.replayAndResolve}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors touch-manipulation ${
                settings.replayAndResolve
                  ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              Replay &amp; Resolve: {settings.replayAndResolve ? "On" : "Off"}
            </button>

            {settings.voiceMode !== "off" && (
              <button
                id="btn-pocket-toggle-note"
                type="button"
                onClick={() =>
                  updateSettings({ speakNoteName: !settings.speakNoteName })
                }
                aria-pressed={settings.speakNoteName}
                className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors touch-manipulation ${
                  settings.speakNoteName
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                    : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Speak Note Name: {settings.speakNoteName ? "On" : "Off"}
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
