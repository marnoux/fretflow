import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  EyeOff,
  Loader2,
  Pause,
  Play,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  CLOSED_EYE_SPRINTS,
  generateRandomDropAVizCue,
  getSprintVoiceClipIds,
  playCommuteGuitarSequence,
  type VizCue,
} from "../../utils/commuteDrills";
import {
  getVoiceCacheStatus,
  prefetchVoiceClips,
  preloadAllVoiceClips,
  speakVoiceClips,
  stopVoiceCoach,
  unlockVoiceCoach,
  type VoiceCacheStatus,
  type VoiceClipId,
} from "../../utils/voiceCoach";
import { formatClock } from "../../hooks/useVisualTimer";

interface ClosedEyeVizGuideProps {
  isActive: boolean;
  globalMasterVolume: number;
  vizSprintsCompleted: number;
  onAudioActiveChange?: (active: boolean) => void;
  onSprintComplete: (sprintTitle: string, durationSec: number) => void;
}

type VizStage = "idle" | "prompt" | "think" | "answer" | "done";

const PAUSE_OPTIONS = [3, 4.5, 6] as const;

export function ClosedEyeVizGuide({
  isActive,
  globalMasterVolume,
  vizSprintsCompleted,
  onAudioActiveChange,
  onSprintComplete,
}: ClosedEyeVizGuideProps) {
  const [sprintId, setSprintId] = useState<string>(CLOSED_EYE_SPRINTS[0].id);
  const [thinkSeconds, setThinkSeconds] = useState<number>(4.5);
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [highGainConfirm, setHighGainConfirm] = useState<boolean>(true);

  const [isRunning, setIsRunning] = useState(false);
  const [stage, setStage] = useState<VizStage>("idle");
  const [remainingSec, setRemainingSec] = useState<number>(120);
  const [currentCue, setCurrentCue] = useState<VizCue | null>(null);
  const [cuesCompleted, setCuesCompleted] = useState<number>(0);
  const [voiceCache, setVoiceCache] = useState<VoiceCacheStatus | null>(null);
  const [isCachingVoice, setIsCachingVoice] = useState(false);
  const [cacheProgress, setCacheProgress] = useState<{
    loaded: number;
    total: number;
  } | null>(null);

  const runningRef = useRef(false);
  const stepTimerRef = useRef<number | null>(null);
  const clockIntervalRef = useRef<number | null>(null);
  const cueCursorRef = useRef<number>(0);
  const volumeRef = useRef(globalMasterVolume);
  const voiceRef = useRef(voiceEnabled);
  const thinkRef = useRef(thinkSeconds);
  const highGainRef = useRef(highGainConfirm);

  useEffect(() => {
    volumeRef.current = globalMasterVolume;
  }, [globalMasterVolume]);
  useEffect(() => {
    voiceRef.current = voiceEnabled;
  }, [voiceEnabled]);
  useEffect(() => {
    thinkRef.current = thinkSeconds;
  }, [thinkSeconds]);
  useEffect(() => {
    highGainRef.current = highGainConfirm;
  }, [highGainConfirm]);

  const activeSprint =
    CLOSED_EYE_SPRINTS.find((s) => s.id === sprintId) ?? CLOSED_EYE_SPRINTS[0];

  useEffect(() => {
    let alive = true;
    void getVoiceCacheStatus().then((status) => {
      if (alive) {
        setVoiceCache(status);
      }
    });
    return () => {
      alive = false;
    };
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

  const cancelSpeech = useCallback(() => {
    stopVoiceCoach();
  }, []);

  const speakCue = useCallback(
    (
      clipIds: readonly VoiceClipId[],
      fallbackText: string,
      gapMs: number,
      onEnd?: () => void,
    ) => {
      if (!voiceRef.current) {
        if (onEnd) {
          stepTimerRef.current = window.setTimeout(onEnd, 1400);
        }
        return;
      }
      speakVoiceClips(clipIds, {
        volume: Math.max(0.15, Math.min(1, volumeRef.current)),
        gapMs,
        fallbackText,
        onEnd,
      });
    },
    [],
  );

  const clearTimers = useCallback(() => {
    if (stepTimerRef.current !== null) {
      window.clearTimeout(stepTimerRef.current);
      stepTimerRef.current = null;
    }
    if (clockIntervalRef.current !== null) {
      window.clearInterval(clockIntervalRef.current);
      clockIntervalRef.current = null;
    }
  }, []);

  const stopSprint = useCallback(
    (finalStage: VizStage = "idle") => {
      runningRef.current = false;
      clearTimers();
      cancelSpeech();
      setIsRunning(false);
      setStage(finalStage);
      onAudioActiveChange?.(false);
    },
    [cancelSpeech, clearTimers, onAudioActiveChange],
  );

  const runNextCue = useCallback(
    (sprint: (typeof CLOSED_EYE_SPRINTS)[number]) => {
      if (!runningRef.current) return;
      if (stepTimerRef.current !== null) {
        window.clearTimeout(stepTimerRef.current);
        stepTimerRef.current = null;
      }

      const cue: VizCue =
        sprint.mode === "random-7str"
          ? generateRandomDropAVizCue()
          : sprint.cues[cueCursorRef.current % sprint.cues.length]!;
      cueCursorRef.current += 1;

      setCurrentCue(cue);
      setStage("prompt");

      speakCue(
        cue.promptClipIds,
        cue.promptSpeech,
        cue.promptGapMs ?? 240,
        () => {
          if (!runningRef.current) return;
          setStage("think");

          stepTimerRef.current = window.setTimeout(() => {
            if (!runningRef.current) return;
            setStage("answer");
            setCuesCompleted((c) => c + 1);

            // Play guitar audio confirmation for the visualized fret(s)
            playCommuteGuitarSequence(cue.confirmMidis, {
              volume: volumeRef.current,
              stepSec: 0.34,
              highGain: highGainRef.current,
            });

            speakCue(cue.answerClipIds, cue.answerSpeech, 200, () => {
              if (!runningRef.current) return;
              stepTimerRef.current = window.setTimeout(() => {
                if (runningRef.current) {
                  runNextCue(sprint);
                }
              }, 1300);
            });
          }, thinkRef.current * 1000);
        },
      );
    },
    [speakCue],
  );

  const startSprint = () => {
    stopSprint("idle");
    unlockVoiceCoach();
    prefetchVoiceClips(getSprintVoiceClipIds(activeSprint));
    runningRef.current = true;
    cueCursorRef.current = 0;
    setCuesCompleted(0);
    setRemainingSec(activeSprint.durationSec);
    setIsRunning(true);
    onAudioActiveChange?.(true);

    const endAt = Date.now() + activeSprint.durationSec * 1000;
    clockIntervalRef.current = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0) {
        stopSprint("done");
        onSprintComplete(activeSprint.title, activeSprint.durationSec);
      }
    }, 300);

    runNextCue(activeSprint);
  };

  // Stop gracefully when navigating away or unmounting
  useEffect(() => {
    if (!isActive && runningRef.current) {
      stopSprint("idle");
    }
  }, [isActive, stopSprint]);

  useEffect(() => {
    return () => {
      runningRef.current = false;
      clearTimers();
      cancelSpeech();
      onAudioActiveChange?.(false);
    };
  }, [cancelSpeech, clearTimers, onAudioActiveChange]);

  return (
    <div className="space-y-4">
      {/* Header + Sprint Picker */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/85 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <EyeOff
                className="h-4 w-4 text-indigo-400 shrink-0"
                aria-hidden="true"
              />
              <h2 className="text-sm font-bold text-zinc-100">
                Closed-Eye 7-String Visualization Guide
              </h2>
              <span className="rounded-full border border-zinc-800 bg-zinc-950 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-300">
                {vizSprintsCompleted} sprints
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              2-minute audio-cued mental fretboard sprints — picture the exact
              Drop A frets with your eyes closed before the guitar confirms.
            </p>
          </div>
        </div>

        {/* 4 Sprint Cards */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {CLOSED_EYE_SPRINTS.map((sprint) => {
            const selected = sprint.id === activeSprint.id;
            return (
              <button
                key={sprint.id}
                type="button"
                disabled={isRunning}
                onClick={() => {
                  setSprintId(sprint.id);
                  setRemainingSec(sprint.durationSec);
                  setStage("idle");
                  setCurrentCue(null);
                }}
                className={`rounded-xl border p-3 text-left transition-colors touch-manipulation disabled:opacity-60 ${
                  selected
                    ? "border-indigo-400/70 bg-indigo-500/15"
                    : "border-zinc-800 bg-zinc-950/80 hover:border-zinc-700"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-xs font-bold ${
                      selected ? "text-indigo-200" : "text-zinc-100"
                    }`}
                  >
                    {sprint.title}
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500">
                    2:00
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-zinc-400 leading-snug">
                  {sprint.subtitle}
                </p>
              </button>
            );
          })}
        </div>

        {/* Controls Row: Pause length + Voice + Confirm tone */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Think Pause:
            </span>
            {PAUSE_OPTIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setThinkSeconds(sec)}
                className={`h-7 rounded-lg border px-2 font-mono text-[11px] font-semibold ${
                  thinkSeconds === sec
                    ? "border-indigo-400/70 bg-indigo-500/20 text-indigo-100"
                    : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {voiceCache?.cacheSupported && !voiceCache.isFullyCached && (
              <button
                type="button"
                disabled={isCachingVoice}
                onClick={() => void handleCacheOfflineVoice()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-xs font-semibold text-zinc-300 hover:border-indigo-400/50 hover:text-indigo-200 disabled:opacity-60"
                title="Download Kokoro voice clips for offline commute use"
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
              onClick={() => setVoiceEnabled((v) => !v)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold ${
                voiceEnabled
                  ? "border-indigo-400/60 bg-indigo-500/15 text-indigo-200"
                  : "border-zinc-800 bg-zinc-950 text-zinc-400"
              }`}
            >
              {voiceEnabled ? (
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Voice {voiceEnabled ? "ON" : "OFF"}</span>
            </button>

            <button
              type="button"
              onClick={() => setHighGainConfirm((v) => !v)}
              className="inline-flex h-8 items-center rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-xs font-semibold text-zinc-300 hover:border-zinc-700"
            >
              Tone: {highGainConfirm ? "High-Gain" : "Clean"}
            </button>
          </div>
        </div>
      </div>

      {/* Live Eyes-Closed Stage Card */}
      <div className="rounded-2xl border border-indigo-400/35 bg-zinc-950/95 p-5 text-center space-y-4">
        <div className="flex items-center justify-between text-xs">
          <span className="font-mono font-bold text-indigo-300 tabular-nums">
            {formatClock(remainingSec)}
          </span>
          <span className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-400">
            {stage === "idle"
              ? "Ready · Headphones recommended"
              : stage === "prompt"
                ? "Listening to prompt…"
                : stage === "think"
                  ? "Close eyes & visualize on neck…"
                  : stage === "answer"
                    ? "Confirmation!"
                    : "2-Minute Sprint Complete!"}
          </span>
          <span className="font-mono text-zinc-500 tabular-nums">
            {cuesCompleted} cues
          </span>
        </div>

        <div className="min-h-[112px] flex flex-col items-center justify-center space-y-2 py-2">
          {stage === "done" ? (
            <>
              <CheckCircle2
                className="h-8 w-8 text-emerald-400"
                aria-hidden="true"
              />
              <p className="text-base font-bold text-emerald-200">
                Mental Sprint Locked In!
              </p>
              <p className="text-xs text-zinc-400">
                Visualized {cuesCompleted} fretboard cues on {activeSprint.title}.
              </p>
            </>
          ) : currentCue ? (
            <>
              <p className="text-base sm:text-lg font-bold text-zinc-100 leading-snug max-w-md">
                {currentCue.displayPrompt}
              </p>
              {stage === "think" && (
                <p className="text-xs font-semibold uppercase tracking-widest text-indigo-300 animate-pulse">
                  Picture the string &amp; inlay dots…
                </p>
              )}
              {stage === "answer" && (
                <div className="rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-4 py-2 text-sm font-bold text-emerald-200 animate-slide-up">
                  {currentCue.displayAnswer}
                </div>
              )}
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-zinc-200">
                {activeSprint.title}
              </p>
              <p className="text-xs text-zinc-500 max-w-sm">
                Tap Start, close your eyes, and let FretFlow walk your mind
                across the 7-string Drop A neck. Wake Lock stays active.
              </p>
            </>
          )}
        </div>

        <div className="flex items-center justify-center gap-2.5">
          <button
            id="btn-viz-start-stop"
            type="button"
            onClick={isRunning ? () => stopSprint("idle") : startSprint}
            className={`inline-flex h-12 min-w-[180px] items-center justify-center gap-2 rounded-2xl px-6 text-sm font-bold transition-all active:scale-[0.98] touch-manipulation ${
              isRunning
                ? "border border-rose-400/60 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30"
                : "bg-indigo-400 text-zinc-950 hover:bg-indigo-300 shadow-[0_0_24px_rgba(129,140,248,0.3)]"
            }`}
          >
            {isRunning ? (
              <>
                <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>Stop Sprint</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>Start 2-Min Sprint</span>
              </>
            )}
          </button>

          {isRunning && (
            <button
              type="button"
              onClick={() => runNextCue(activeSprint)}
              aria-label="Skip to next visualization cue"
              className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white touch-manipulation"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
