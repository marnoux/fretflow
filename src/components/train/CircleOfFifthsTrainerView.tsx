import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookMarked,
  Check,
  Download,
  Headphones,
  HelpCircle,
  Loader2,
  Music2,
  Orbit,
  Pause,
  Play,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  CircleOfFifthsDirection,
  CircleOfFifthsKeyQuality,
  CircleOfFifthsPoolFilter,
  CircleOfFifthsSettings,
} from "../../types/earTrainer";
import { usePractice } from "../../context/PracticeContext";
import { useActiveFeatureDwell } from "../../hooks/useFeatureTracking";
import { createDefaultCircleOfFifthsState } from "../../utils/earTrainerDefaults";
import {
  ORDER_OF_FLATS,
  ORDER_OF_SHARPS,
  PocketMediaKeepalive,
  buildCirclePromptBag,
  getCircleSignaturesForPool,
  getVoiceClipsForCircleSettings,
  materializeCirclePrompt,
  playCircleChordCue,
  unlockCircleAudio,
  type CirclePromptItem,
  type CircleQueueEntry,
  type CircleSignature,
  type CircleSignatureId,
} from "../../utils/circleOfFifths";
import {
  getVoiceCacheStatus,
  prefetchVoiceClips,
  preloadAllVoiceClips,
  speakVoiceClips,
  stopVoiceCoach,
  unlockVoiceCoach,
  type VoiceCacheStatus,
} from "../../utils/voiceCoach";
import { CircleOfFifthsWheel } from "./CircleOfFifthsWheel";

interface CircleOfFifthsTrainerViewProps {
  isActive: boolean;
  disableShortcuts: boolean;
  globalMasterVolume: number;
  onAudioActiveChange?: (active: boolean) => void;
  onLogTrainingSession?: (payload: {
    section: string;
    durationSeconds: number;
    cleanBpm?: number | null;
    note?: string;
  }) => void;
}

type PocketPhase = "idle" | "prompt" | "thinking" | "revealed";

const POOL_OPTIONS: readonly {
  id: CircleOfFifthsPoolFilter;
  label: string;
  symbol: string;
  activeClass: string;
}[] = [
  {
    id: "sharps",
    label: "Sharps",
    symbol: "♯",
    activeClass:
      "border-amber-400/70 bg-amber-500/20 text-amber-100 shadow-[0_0_18px_rgba(245,158,11,0.16)]",
  },
  {
    id: "flats",
    label: "Flats",
    symbol: "♭",
    activeClass:
      "border-cyan-400/70 bg-cyan-500/20 text-cyan-100 shadow-[0_0_18px_rgba(34,211,238,0.16)]",
  },
  {
    id: "all",
    label: "Everything",
    symbol: "♯♭",
    activeClass:
      "border-indigo-400/70 bg-indigo-500/20 text-indigo-100 shadow-[0_0_18px_rgba(129,140,248,0.18)]",
  },
];

const QUALITY_OPTIONS: readonly {
  id: CircleOfFifthsKeyQuality;
  label: string;
}[] = [
  { id: "major", label: "Major" },
  { id: "minor", label: "Minor" },
  { id: "both", label: "Both" },
];

const DIRECTION_OPTIONS: readonly {
  id: CircleOfFifthsDirection;
  label: string;
}[] = [
  { id: "key-to-sig", label: "Key → ♯/♭" },
  { id: "sig-to-key", label: "♯/♭ → Key" },
  { id: "mixed", label: "Mixed" },
];

const THINK_PAUSE_OPTIONS = [2, 3, 4, 5, 6] as const;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

function describePoolForMedia(settings: CircleOfFifthsSettings): string {
  const poolLabel =
    settings.pool === "sharps"
      ? "Sharps"
      : settings.pool === "flats"
        ? "Flats"
        : "Everything";
  const dirLabel =
    settings.direction === "key-to-sig"
      ? "Key → ♯/♭"
      : settings.direction === "sig-to-key"
        ? "♯/♭ → Key"
        : "Mixed";
  return `${poolLabel} · ${dirLabel}`;
}

export function CircleOfFifthsTrainerView({
  isActive,
  disableShortcuts,
  globalMasterVolume,
  onAudioActiveChange,
  onLogTrainingSession,
}: CircleOfFifthsTrainerViewProps) {
  const { earTrainerState, setEarTrainerState, trackFeatureUse } = usePractice();
  const persisted =
    earTrainerState.circleOfFifths ?? createDefaultCircleOfFifthsState();
  const settings = persisted.settings;

  const [isRunning, setIsRunning] = useState(false);

  useActiveFeatureDwell(
    isRunning
      ? ["train.circle_of_fifths", "train.circle_pocket"]
      : ["train.circle_of_fifths"],
    { active: isActive, keepAlive: isRunning },
  );
  const [phase, setPhase] = useState<PocketPhase>("idle");
  const [thinkProgress, setThinkProgress] = useState(0);
  const [currentPrompt, setCurrentPrompt] = useState<CirclePromptItem | null>(
    null,
  );
  const [inspectedSig, setInspectedSig] = useState<CircleSignature | null>(null);
  const [sessionPrompts, setSessionPrompts] = useState(0);
  const [sessionDurationSec, setSessionDurationSec] = useState(0);
  const [loggedToPractice, setLoggedToPractice] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  const [voiceCache, setVoiceCache] = useState<VoiceCacheStatus | null>(null);
  const [isCachingVoice, setIsCachingVoice] = useState(false);
  const [cacheProgress, setCacheProgress] = useState<{
    loaded: number;
    total: number;
  } | null>(null);

  // Refs for fresh state inside timers & async voice callbacks
  const runningRef = useRef(false);
  const cycleTokenRef = useRef(0);
  const settingsRef = useRef(settings);
  const volumeRef = useRef(globalMasterVolume);
  const bagRef = useRef<CircleQueueEntry[]>([]);
  const lastSigIdRef = useRef<CircleSignatureId | null>(null);
  const timersRef = useRef<Set<number>>(new Set());
  const rafRef = useRef<number | null>(null);
  const sessionStartRef = useRef<number | null>(null);
  const mediaBridgeRef = useRef<PocketMediaKeepalive | null>(null);

  if (!mediaBridgeRef.current) {
    mediaBridgeRef.current = new PocketMediaKeepalive();
  }

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    volumeRef.current = globalMasterVolume;
  }, [globalMasterVolume]);

  useEffect(() => {
    let alive = true;
    void getVoiceCacheStatus().then((status) => {
      if (alive) setVoiceCache(status);
    });
    return () => {
      alive = false;
    };
  }, []);

  const activePoolSignatures = useMemo(
    () =>
      getCircleSignaturesForPool(
        settings.pool,
        settings.includeSevenAccidentals,
      ),
    [settings.includeSevenAccidentals, settings.pool],
  );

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

  const incrementPromptsHeard = useCallback(() => {
    setSessionPrompts((c) => c + 1);
    setEarTrainerState((prev) => {
      const prevCof = prev.circleOfFifths ?? createDefaultCircleOfFifthsState();
      return {
        ...prev,
        circleOfFifths: {
          ...prevCof,
          promptsHeard: prevCof.promptsHeard + 1,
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
    mediaBridgeRef.current?.stop();

    if (wasRunning && sessionStartRef.current !== null) {
      const elapsed = Math.max(
        1,
        Math.round((Date.now() - sessionStartRef.current) / 1000),
      );
      setSessionDurationSec((prev) => prev + elapsed);
      sessionStartRef.current = null;
    }

    setIsRunning(false);
    setPhase("idle");
    setThinkProgress(0);
    onAudioActiveChange?.(false);
  }, [clearPendingTimers, onAudioActiveChange]);

  const runNextPrompt = useCallback(() => {
    if (!runningRef.current) return;

    const token = ++cycleTokenRef.current;
    clearPendingTimers();
    stopVoiceCoach();

    const s = settingsRef.current;
    if (bagRef.current.length === 0) {
      bagRef.current = buildCirclePromptBag(s, lastSigIdRef.current);
    }
    const nextEntry = bagRef.current.shift();
    if (!nextEntry) {
      stopSession();
      return;
    }
    lastSigIdRef.current = nextEntry.signatureId;

    const prompt = materializeCirclePrompt(nextEntry, s.speakAccidentals);
    setCurrentPrompt(prompt);
    setInspectedSig(null);
    setPhase("prompt");
    setThinkProgress(0);

    const voiceVol = Math.max(0.25, Math.min(1, volumeRef.current));

    speakVoiceClips(prompt.promptClipIds, {
      volume: voiceVol,
      gapMs: 180,
      fallbackText: prompt.promptFallbackText,
      onEnd: () => {
        if (!runningRef.current || cycleTokenRef.current !== token) return;

        setPhase("thinking");
        const thinkMs = settingsRef.current.thinkSeconds * 1000;
        const thinkStart = performance.now();

        const tickRing = () => {
          if (!runningRef.current || cycleTokenRef.current !== token) return;
          const pct = Math.min(1, (performance.now() - thinkStart) / thinkMs);
          setThinkProgress(pct);
          if (pct < 1) {
            rafRef.current = window.requestAnimationFrame(tickRing);
          } else {
            rafRef.current = null;
          }
        };
        rafRef.current = window.requestAnimationFrame(tickRing);

        scheduleTimer(() => {
          if (!runningRef.current || cycleTokenRef.current !== token) return;
          if (rafRef.current !== null) {
            window.cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
          }
          setThinkProgress(1);
          setPhase("revealed");
          incrementPromptsHeard();

          const currentSettings = settingsRef.current;
          const answerVol = Math.max(0.25, Math.min(1, volumeRef.current));

          // Re-evaluate accidental clips live in case user toggled "Speak Notes" mid-think
          const finalPrompt = materializeCirclePrompt(
            nextEntry,
            currentSettings.speakAccidentals,
          );
          setCurrentPrompt(finalPrompt);

          if (currentSettings.playChordCue) {
            playCircleChordCue(
              finalPrompt.chordRootPc,
              finalPrompt.chordIsMinor,
              answerVol,
            );
          }

          const voiceDelayMs = currentSettings.playChordCue ? 240 : 0;
          scheduleTimer(() => {
            if (!runningRef.current || cycleTokenRef.current !== token) return;

            speakVoiceClips(finalPrompt.answerClipIds, {
              volume: answerVol,
              gapMs: 220,
              fallbackText: finalPrompt.answerFallbackText,
              onEnd: () => {
                if (!runningRef.current || cycleTokenRef.current !== token) {
                  return;
                }
                scheduleTimer(() => {
                  if (!runningRef.current || cycleTokenRef.current !== token) {
                    return;
                  }
                  runNextPrompt();
                }, 1450);
              },
            });
          }, voiceDelayMs);
        }, thinkMs);
      },
    });
  }, [clearPendingTimers, incrementPromptsHeard, scheduleTimer, stopSession]);

  const startSession = useCallback(() => {
    unlockVoiceCoach();
    unlockCircleAudio();
    prefetchVoiceClips(getVoiceClipsForCircleSettings(settingsRef.current));

    runningRef.current = true;
    sessionStartRef.current = Date.now();
    trackFeatureUse("train.circle_pocket");
    trackFeatureUse("train.circle_of_fifths");
    setLoggedToPractice(false);
    setInspectedSig(null);
    setIsRunning(true);
    onAudioActiveChange?.(true);

    mediaBridgeRef.current?.start({
      subtitle: describePoolForMedia(settingsRef.current),
      onPlay: () => {
        if (!runningRef.current) {
          startSession();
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
    });

    runNextPrompt();
  }, [onAudioActiveChange, runNextPrompt, stopSession, trackFeatureUse]);

  const toggleSession = useCallback(() => {
    if (runningRef.current) {
      stopSession();
    } else {
      startSession();
    }
  }, [startSession, stopSession]);

  const updateSettings = useCallback(
    (patch: Partial<CircleOfFifthsSettings>, restartPromptIfRunning = false) => {
      const next: CircleOfFifthsSettings = {
        ...settingsRef.current,
        ...patch,
      };
      settingsRef.current = next;

      setEarTrainerState((prev) => {
        const prevCof =
          prev.circleOfFifths ?? createDefaultCircleOfFifthsState();
        return {
          ...prev,
          circleOfFifths: {
            ...prevCof,
            settings: next,
          },
        };
      });

      if (patch.pool !== undefined) {
        setInspectedSig(null);
      }

      const poolChanged =
        patch.pool !== undefined ||
        patch.quality !== undefined ||
        patch.direction !== undefined ||
        patch.includeSevenAccidentals !== undefined;

      if (poolChanged) {
        bagRef.current = [];
        mediaBridgeRef.current?.updateSubtitle(describePoolForMedia(next));
      }

      if (poolChanged || patch.speakAccidentals) {
        prefetchVoiceClips(getVoiceClipsForCircleSettings(next));
      }

      if (restartPromptIfRunning && runningRef.current) {
        runNextPrompt();
      }
    },
    [runNextPrompt, setEarTrainerState],
  );

  // Stop gracefully when switching tabs/tools or unmounting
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
      stopVoiceCoach();
      mediaBridgeRef.current?.stop();
      onAudioActiveChange?.(false);
    };
  }, [clearPendingTimers, onAudioActiveChange]);

  // Desktop keyboard shortcuts: Space = Play/Pause, ArrowRight / N = Skip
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
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [disableShortcuts, isActive, runNextPrompt, toggleSession]);

  const handleInspectWheelSignature = useCallback(
    (sig: CircleSignature) => {
      if (runningRef.current) return;
      unlockVoiceCoach();
      unlockCircleAudio();
      setInspectedSig(sig);
      const isMinor = settingsRef.current.quality === "minor";
      if (settingsRef.current.playChordCue) {
        playCircleChordCue(
          isMinor ? sig.minorPc : sig.majorPc,
          isMinor,
          Math.max(0.25, Math.min(1, volumeRef.current)),
        );
      }
    },
    [],
  );

  const handleSpeakInspected = useCallback((sig: CircleSignature) => {
    unlockVoiceCoach();
    const q = settingsRef.current.quality;
    const keyClips =
      q === "minor"
        ? [sig.minorClipId]
        : q === "both"
          ? [sig.majorClipId, sig.minorClipId]
          : [sig.majorClipId];
    const keyFallback =
      q === "minor"
        ? [sig.spokenMinor]
        : q === "both"
          ? [sig.spokenMajor, sig.spokenMinor]
          : [sig.spokenMajor];
    const clips = [
      ...keyClips,
      sig.sigClipId,
      ...(settingsRef.current.speakAccidentals && sig.accClipId
        ? [sig.accClipId]
        : []),
    ];
    const fallback = [
      ...keyFallback,
      sig.spokenCount,
      ...(settingsRef.current.speakAccidentals && sig.spokenAccidentals
        ? [sig.spokenAccidentals]
        : []),
    ].join(" ");
    speakVoiceClips(clips, {
      volume: Math.max(0.25, Math.min(1, volumeRef.current)),
      gapMs: 220,
      fallbackText: fallback,
    });
  }, []);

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
    if (!onLogTrainingSession || sessionPrompts <= 0) return;
    const poolName =
      settings.pool === "sharps"
        ? "Sharps"
        : settings.pool === "flats"
          ? "Flats"
          : "All Keys";
    const elapsedNow =
      sessionStartRef.current !== null
        ? Math.round((Date.now() - sessionStartRef.current) / 1000)
        : 0;
    onLogTrainingSession({
      section: `Circle of Fifths Pocket · ${poolName}`,
      durationSeconds: Math.max(30, sessionDurationSec + elapsedNow),
      cleanBpm: null,
      note: `${sessionPrompts} prompts heard (${settings.quality} · ${settings.direction})`,
    });
    setLoggedToPractice(true);
  }, [
    onLogTrainingSession,
    sessionDurationSec,
    sessionPrompts,
    settings.direction,
    settings.pool,
    settings.quality,
  ]);

  // Highlight on wheel:
  // - When running: ONLY illuminate on "revealed" so glancing during prompt/think doesn't spoil!
  // - When paused: illuminate inspected node if the user tapped one.
  const highlightedSignatureId: CircleSignatureId | null = isRunning
    ? phase === "revealed" && currentPrompt
      ? currentPrompt.signature.id
      : null
    : inspectedSig?.id ?? null;

  const blindMode = isRunning && phase !== "revealed";

  const ringColor =
    settings.pool === "sharps"
      ? "#f59e0b"
      : settings.pool === "flats"
        ? "#22d3ee"
        : "#818cf8";

  return (
    <div className="mx-auto max-w-2xl space-y-3.5 sm:space-y-4">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-400/35 bg-indigo-500/15 text-indigo-300">
            <Orbit className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold tracking-tight text-zinc-100">
                Circle of Fifths · Pocket Mode
              </h1>
              <span className="rounded-full border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-300 tabular-nums">
                {persisted.promptsHeard} heard
              </span>
            </div>
            <p className="text-[11px] text-zinc-400">
              Eyes-free spoken drill for sharps &amp; flats — put your phone in
              your pocket
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {voiceCache?.cacheSupported && !voiceCache.isFullyCached && (
            <button
              type="button"
              disabled={isCachingVoice}
              onClick={() => void handleCacheOfflineVoice()}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-300 hover:border-indigo-400/50 hover:text-indigo-200 disabled:opacity-60 touch-manipulation"
              title="Download all Kokoro voice clips for offline pocket training"
            >
              {isCachingVoice ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin text-indigo-300"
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
            aria-label="How Circle of Fifths Pocket Mode works"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-xl border transition-colors touch-manipulation ${
              isHelpOpen
                ? "border-indigo-400/50 bg-indigo-500/15 text-indigo-200"
                : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-100"
            }`}
          >
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Collapsible Quick Help */}
      {isHelpOpen && (
        <div className="rounded-2xl border border-indigo-400/30 bg-indigo-950/25 p-3.5 text-xs text-zinc-300 space-y-2 animate-slide-up">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-indigo-200">
              How Pocket Mode Works
            </span>
            <button
              type="button"
              onClick={() => setIsHelpOpen(false)}
              className="text-zinc-400 hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="text-zinc-400 leading-relaxed">
            Choose <strong className="text-amber-200">Sharps</strong>,{" "}
            <strong className="text-cyan-200">Flats</strong>, or{" "}
            <strong className="text-indigo-200">Everything</strong>, press Play,
            and slip your phone in your pocket. FretFlow speaks a random key (or
            key signature), pauses so you recall the answer silently, then
            speaks the answer and plays a soft chord cue.
          </p>
          <p className="text-zinc-400 leading-relaxed">
            While paused, tap any key around the wheel to study its sharps,
            flats, and relative major/minor. Bluetooth headphone play/pause and
            next-track buttons work automatically while running.
          </p>
        </div>
      )}

      {/* Primary Pool Filter: Sharps | Flats | Everything */}
      <div
        role="radiogroup"
        aria-label="Key signature pool"
        className="grid grid-cols-3 gap-2"
      >
        {POOL_OPTIONS.map((opt) => {
          const active = settings.pool === opt.id;
          const count = getCircleSignaturesForPool(
            opt.id,
            settings.includeSevenAccidentals,
          ).length;
          return (
            <button
              key={opt.id}
              id={`cof-pool-${opt.id}`}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => updateSettings({ pool: opt.id }, true)}
              className={`flex flex-col items-center justify-center rounded-2xl border px-3 py-2.5 transition-all touch-manipulation ${
                active
                  ? opt.activeClass
                  : "border-zinc-800 bg-zinc-900/75 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold">
                <span className="font-mono text-sm opacity-90">
                  {opt.symbol}
                </span>
                <span>{opt.label}</span>
              </div>
              <span className="mt-0.5 text-[10px] opacity-70 tabular-nums">
                {count} {count === 1 ? "key" : "keys"}
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Focused Pocket Card */}
      <section className="rounded-3xl border border-zinc-800/80 bg-gradient-to-b from-zinc-900/60 via-zinc-950/95 to-zinc-950 px-4 py-5 sm:px-6 sm:py-6 shadow-2xl">
        {/* Upper Live Stage */}
        <div className="min-h-[124px] flex flex-col items-center justify-center text-center space-y-2">
          {/* Status badge row */}
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200">
              <Headphones className="h-3 w-3" aria-hidden="true" />
              {isRunning
                ? phase === "prompt"
                  ? "Listen…"
                  : phase === "thinking"
                    ? `Think (${settings.thinkSeconds}s)…`
                    : "Answer"
                : inspectedSig
                  ? "Reference Peek"
                  : "Pocket Ready"}
            </span>
            <span className="text-[11px] text-zinc-500 tabular-nums">
              {activePoolSignatures.length} keys ·{" "}
              {settings.direction === "key-to-sig"
                ? "Key → ♯/♭"
                : settings.direction === "sig-to-key"
                  ? "♯/♭ → Key"
                  : "Mixed"}
              {sessionPrompts > 0 ? ` · ${sessionPrompts} this walk` : ""}
            </span>
          </div>

          {/* Active Prompt / Revealed Answer OR Reference Peek */}
          {isRunning && currentPrompt ? (
            <div className="space-y-2">
              <div className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-100">
                {currentPrompt.displayPrompt}
              </div>

              {phase === "revealed" ? (
                <div className="space-y-1.5 animate-slide-up">
                  <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-emerald-400/45 bg-emerald-500/15 px-4 py-1.5">
                    <span className="text-base sm:text-lg font-bold text-emerald-200">
                      {currentPrompt.displayAnswer}
                    </span>
                    {currentPrompt.displayAnswerSub && (
                      <span className="rounded-lg bg-zinc-950/60 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-100">
                        {currentPrompt.displayAnswerSub}
                      </span>
                    )}
                  </div>
                  {currentPrompt.relativeNote && (
                    <p className="text-[11px] text-zinc-400">
                      {currentPrompt.relativeNote}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-zinc-400">
                  {currentPrompt.displayPromptSub}
                </p>
              )}
            </div>
          ) : inspectedSig ? (
            <div className="space-y-1.5 animate-slide-up">
              <div className="flex flex-wrap items-center justify-center gap-2">
                <span className="text-xl sm:text-2xl font-bold text-zinc-100">
                  {settings.quality === "minor"
                    ? inspectedSig.minorLabel
                    : inspectedSig.majorLabel}
                </span>
                <span
                  className="rounded-full border px-2.5 py-0.5 text-xs font-bold"
                  style={{
                    borderColor: `${inspectedSig.color}70`,
                    backgroundColor: `${inspectedSig.color}20`,
                    color: "#fafafa",
                  }}
                >
                  {inspectedSig.countLabel}
                </span>
                <button
                  type="button"
                  onClick={() => handleSpeakInspected(inspectedSig)}
                  className="inline-flex h-7 items-center gap-1 rounded-full border border-zinc-800 bg-zinc-900 px-2.5 text-[11px] font-medium text-zinc-300 hover:border-indigo-400/50 hover:text-indigo-200 touch-manipulation"
                >
                  <Volume2 className="h-3 w-3" aria-hidden="true" />
                  Hear
                </button>
              </div>
              <p className="text-xs text-zinc-400">
                {inspectedSig.accidentals.length > 0 ? (
                  <span className="font-mono font-semibold text-zinc-200">
                    {inspectedSig.accidentals.join(" · ")}
                  </span>
                ) : (
                  <span>All natural notes</span>
                )}
                <span className="mx-2 text-zinc-700">|</span>
                <span>
                  {settings.quality === "minor"
                    ? `Relative major: ${inspectedSig.majorLabel}`
                    : `Relative minor: ${inspectedSig.minorLabel}`}
                </span>
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              <div className="text-lg sm:text-xl font-semibold text-zinc-100">
                {settings.pool === "sharps"
                  ? "Sharp Keys (1♯ – " +
                    (settings.includeSevenAccidentals ? "7♯)" : "6♯)")
                  : settings.pool === "flats"
                    ? "Flat Keys (1♭ – " +
                      (settings.includeSevenAccidentals ? "7♭)" : "6♭)")
                    : "Full Circle of Fifths"}
              </div>
              <p className="text-xs text-zinc-500 max-w-sm">
                Tap Play, lock or pocket your phone, and recall each key&apos;s
                sharps &amp; flats hands-free. Tap any key below to preview.
              </p>
            </div>
          )}
        </div>

        {/* Centerpiece Circle of Fifths Wheel */}
        <div className="mt-2 sm:mt-3">
          <CircleOfFifthsWheel
            pool={settings.pool}
            includeSevenAccidentals={settings.includeSevenAccidentals}
            quality={settings.quality}
            highlightedSignatureId={highlightedSignatureId}
            blindMode={blindMode}
            interactive={!isRunning}
            onSelectSignature={handleInspectWheelSignature}
            ringProgress={thinkProgress}
            ringColor={ringColor}
            centerContent={
              <div className="flex flex-col items-center justify-center gap-1.5">
                <button
                  id="btn-cof-play-pause"
                  type="button"
                  onClick={toggleSession}
                  aria-label={
                    isRunning
                      ? "Pause Circle of Fifths Pocket Mode"
                      : "Start Circle of Fifths Pocket Mode"
                  }
                  className="flex flex-col items-center justify-center gap-1.5 rounded-full p-2 transition-transform hover:scale-105 active:scale-95 touch-manipulation"
                >
                  <span
                    className={`inline-flex h-16 w-16 items-center justify-center rounded-full border shadow-lg transition-colors ${
                      isRunning
                        ? "border-cyan-400/55 bg-cyan-500/20 text-cyan-200 shadow-[0_0_28px_rgba(34,211,238,0.28)]"
                        : "border-zinc-700 bg-zinc-900 text-zinc-100 hover:border-indigo-400/60"
                    }`}
                  >
                    {isRunning ? (
                      <Pause className="h-7 w-7 fill-current" />
                    ) : (
                      <Play className="h-7 w-7 fill-current ml-0.5" />
                    )}
                  </span>
                  <span className="text-[11px] font-medium text-zinc-400">
                    {isRunning
                      ? phase === "thinking"
                        ? "Recall it…"
                        : phase === "revealed"
                          ? "Revealed"
                          : "Listen…"
                      : "Tap to start"}
                  </span>
                </button>

                {isRunning && (
                  <button
                    id="btn-cof-skip"
                    type="button"
                    onClick={runNextPrompt}
                    aria-label="Skip to next random key"
                    className="inline-flex h-7 items-center gap-1 rounded-full border border-zinc-800 bg-zinc-900/90 px-2.5 text-[11px] font-medium text-zinc-300 hover:border-zinc-700 hover:text-white touch-manipulation"
                  >
                    <SkipForward className="h-3 w-3" aria-hidden="true" />
                    Next
                  </button>
                )}
              </div>
            }
          />
        </div>

        {/* Pocket Mode Controls Deck */}
        <div className="mt-5 space-y-3 border-t border-zinc-800/75 pt-4">
          {/* Row 1: Direction + Key Quality */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Drill Direction
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1">
                {DIRECTION_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    id={`cof-dir-${opt.id}`}
                    type="button"
                    onClick={() => updateSettings({ direction: opt.id }, true)}
                    className={`h-8 rounded-lg text-xs font-medium transition-colors touch-manipulation ${
                      settings.direction === opt.id
                        ? "bg-zinc-800 text-indigo-200 shadow-sm"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Key Quality
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1">
                {QUALITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    id={`cof-quality-${opt.id}`}
                    type="button"
                    onClick={() => updateSettings({ quality: opt.id }, true)}
                    className={`h-8 rounded-lg text-xs font-medium transition-colors touch-manipulation ${
                      settings.quality === opt.id
                        ? "bg-zinc-800 text-indigo-200 shadow-sm"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Row 2: Think Pause + Quick Toggles */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Think Pause
              </span>
              <div className="inline-flex items-center gap-0.5 rounded-xl border border-zinc-800 bg-zinc-900 p-1">
                {THINK_PAUSE_OPTIONS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => updateSettings({ thinkSeconds: sec })}
                    className={`h-7 min-w-[30px] rounded-lg px-2 font-mono text-xs font-medium tabular-nums transition-colors touch-manipulation ${
                      settings.thinkSeconds === sec
                        ? "bg-cyan-500/20 text-cyan-200"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                id="cof-toggle-accidentals"
                type="button"
                aria-pressed={settings.speakAccidentals}
                onClick={() =>
                  updateSettings({
                    speakAccidentals: !settings.speakAccidentals,
                  })
                }
                className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors touch-manipulation ${
                  settings.speakAccidentals
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                    : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                }`}
                title="Also speak the exact sharps or flats (e.g. F sharp, C sharp, G sharp)"
              >
                <Music2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Name ♯/♭s: {settings.speakAccidentals ? "On" : "Off"}</span>
              </button>

              <button
                id="cof-toggle-chord"
                type="button"
                aria-pressed={settings.playChordCue}
                onClick={() =>
                  updateSettings({ playChordCue: !settings.playChordCue })
                }
                className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors touch-manipulation ${
                  settings.playChordCue
                    ? "border-indigo-400/50 bg-indigo-500/15 text-indigo-200"
                    : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                }`}
                title="Play a soft warm triad of the key when revealing the answer"
              >
                {settings.playChordCue ? (
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Chord Cue</span>
              </button>

              <button
                id="cof-toggle-seven"
                type="button"
                aria-pressed={settings.includeSevenAccidentals}
                onClick={() =>
                  updateSettings(
                    {
                      includeSevenAccidentals:
                        !settings.includeSevenAccidentals,
                    },
                    true,
                  )
                }
                className={`inline-flex h-8 items-center rounded-xl border px-2.5 text-xs font-medium transition-colors touch-manipulation ${
                  settings.includeSevenAccidentals
                    ? "border-zinc-700 bg-zinc-800/90 text-zinc-200"
                    : "border-zinc-800 bg-zinc-900 text-zinc-500 hover:text-zinc-300"
                }`}
                title="Include 7-accidental enharmonic keys (C♯ major / A♯ minor and C♭ major / A♭ minor)"
              >
                7♯/7♭
              </button>
            </div>
          </div>

          {/* Optional Practice Log Button once user has completed prompts */}
          {onLogTrainingSession && sessionPrompts >= 3 && !isRunning && (
            <div className="pt-1">
              <button
                type="button"
                disabled={loggedToPractice}
                onClick={handleLogSession}
                className={`w-full inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border text-xs font-medium transition-colors touch-manipulation ${
                  loggedToPractice
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                    : "border-zinc-800 bg-zinc-900/80 text-amber-300 hover:border-amber-400/40"
                }`}
              >
                {loggedToPractice ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Logged {sessionPrompts} Circle of Fifths prompts
                  </>
                ) : (
                  <>
                    <BookMarked className="h-3.5 w-3.5" aria-hidden="true" />
                    Log Session ({sessionPrompts} prompts) to Practice History
                  </>
                )}
              </button>
            </div>
          )}

          {/* Subtle Desktop Shortcut Hint */}
          <p className="hidden md:block text-center text-[11px] text-zinc-600">
            <span className="font-mono text-zinc-500">Space</span> play / pause
            · <span className="font-mono text-zinc-500">→</span> next key ·
            Bluetooth headphone buttons supported
          </p>
        </div>
      </section>

      {/* Compact Cheat-Sheet Mnemonic Footer (hidden while actively running so you don't peek) */}
      {!isRunning && (
        <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/55 px-4 py-3 text-[11px] text-zinc-400 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-amber-300">Sharps order:</span>
            <span className="font-mono text-zinc-200">
              {ORDER_OF_SHARPS.join(" ")}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-cyan-300">Flats order:</span>
            <span className="font-mono text-zinc-200">
              {ORDER_OF_FLATS.join(" ")}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
