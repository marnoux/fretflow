import { useCallback, useEffect, useRef, useState } from "react";
import { Drum, Minus, Pause, Play, Plus, RotateCcw } from "lucide-react";
import {
  RHYTHM_PAD_PATTERNS,
  evaluateRhythmTapOffset,
  type RhythmTapEvaluation,
} from "../../utils/commuteDrills";
import { createAudioContext, scheduleClickSound } from "../../utils/audioSynth";
import { unlockAudioContext } from "../../utils/iosAudioSession";
import { triggerHighGainNote } from "../../utils/metalAudioDsp";
import { scheduleMetalGrooveEighthPair } from "../../utils/metalGrooves";

interface RhythmTapPadProps {
  isActive: boolean;
  globalMasterVolume: number;
  bestLockStreak: number;
  bestTightPct: number;
  onRecordBest: (streak: number, tightPct: number) => void;
  onAudioActiveChange?: (active: boolean) => void;
}

const SCHEDULE_AHEAD_SEC = 0.11;
const LOOKAHEAD_MS = 25;

export function RhythmTapPad({
  isActive,
  globalMasterVolume,
  bestLockStreak,
  bestTightPct,
  onRecordBest,
  onAudioActiveChange,
}: RhythmTapPadProps) {
  const [patternId, setPatternId] = useState<string>(RHYTHM_PAD_PATTERNS[0].id);
  const [bpm, setBpm] = useState<number>(RHYTHM_PAD_PATTERNS[0].defaultBpm);
  const [guideClicks, setGuideClicks] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const [activeBeatIdx, setActiveBeatIdx] = useState<number>(-1);
  const [lastEval, setLastEval] = useState<RhythmTapEvaluation | null>(null);
  const [tapFlash, setTapFlash] = useState<boolean>(false);
  const [lockStreak, setLockStreak] = useState<number>(0);
  const [totalTaps, setTotalTaps] = useState<number>(0);
  const [tightTaps, setTightTaps] = useState<number>(0);

  const pattern =
    RHYTHM_PAD_PATTERNS.find((p) => p.id === patternId) ??
    RHYTHM_PAD_PATTERNS[0];

  const ctxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const runningRef = useRef(false);
  const schedulerTimerRef = useRef<number | null>(null);
  const visualTimersRef = useRef<Set<number>>(new Set());

  // Audio-clock reference for sample-accurate ms offset measurement!
  const transportOriginTimeRef = useRef<number>(0);
  const nextEighthIndexRef = useRef<number>(0);
  const nextEighthTimeRef = useRef<number>(0);

  const bpmRef = useRef(bpm);
  const patternRef = useRef(pattern);
  const guideClicksRef = useRef(guideClicks);
  const volumeRef = useRef(globalMasterVolume);
  const streakRef = useRef(0);
  const totalTapsRef = useRef(0);
  const tightTapsRef = useRef(0);

  useEffect(() => {
    bpmRef.current = bpm;
  }, [bpm]);
  useEffect(() => {
    patternRef.current = pattern;
  }, [pattern]);
  useEffect(() => {
    guideClicksRef.current = guideClicks;
  }, [guideClicks]);
  useEffect(() => {
    volumeRef.current = globalMasterVolume;
    if (ctxRef.current && masterGainRef.current) {
      masterGainRef.current.gain.setTargetAtTime(
        Math.max(0.05, Math.min(1, globalMasterVolume)) * 0.85,
        ctxRef.current.currentTime,
        0.02,
      );
    }
  }, [globalMasterVolume]);

  const ensureAudio = useCallback((): AudioContext | null => {
    if (!ctxRef.current) {
      const ctx = createAudioContext();
      if (!ctx) return null;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(
        Math.max(0.05, Math.min(1, volumeRef.current)) * 0.85,
        ctx.currentTime,
      );
      gain.connect(ctx.destination);
      ctxRef.current = ctx;
      masterGainRef.current = gain;
    }
    return unlockAudioContext(ctxRef.current);
  }, []);

  const stopGroove = useCallback(() => {
    runningRef.current = false;
    setIsPlaying(false);
    setActiveBeatIdx(-1);
    if (schedulerTimerRef.current !== null) {
      window.clearTimeout(schedulerTimerRef.current);
      schedulerTimerRef.current = null;
    }
    visualTimersRef.current.forEach((id) => window.clearTimeout(id));
    visualTimersRef.current.clear();
    onAudioActiveChange?.(false);
  }, [onAudioActiveChange]);

  const scheduleEighth = useCallback((eighthIdx: number, time: number) => {
    const ctx = ctxRef.current;
    const dest = masterGainRef.current;
    if (!ctx || !dest) return;

    const quarterSec = 60 / Math.max(50, Math.min(200, bpmRef.current));
    const eighthSec = quarterSec / 2;
    const stepInBar = eighthIdx % 8; // 0..7
    const pat = patternRef.current;

    // Drum groove matching the selected rhythm pattern
    const grooveId =
      pat.id === "breakdown"
        ? "metal-breakdown"
        : pat.id === "gallop"
          ? "metal-gallop"
          : "metal-double-kick";

    scheduleMetalGrooveEighthPair(
      ctx,
      dest,
      time,
      stepInBar,
      eighthSec,
      grooveId,
    );

    // Optional soft guide clicks on the exact target picking attacks inside this 8th-note window
    if (guideClicksRef.current) {
      const windowStartBeat = stepInBar * 0.5;
      const windowEndBeat = windowStartBeat + 0.5;
      for (const targetBeat of pat.targetBeats) {
        if (targetBeat >= windowStartBeat - 0.001 && targetBeat < windowEndBeat - 0.001) {
          const offsetBeats = Math.max(0, targetBeat - windowStartBeat);
          const clickTime = time + offsetBeats * quarterSec;
          scheduleClickSound(
            ctx,
            dest,
            clickTime,
            targetBeat === 0 ? "downbeat" : "subdivision",
          );
        }
      }
    }

    // Visual quarter-beat LED sync
    if (stepInBar % 2 === 0) {
      const beatNum = Math.floor(stepInBar / 2);
      const delayMs = Math.max(0, (time - ctx.currentTime) * 1000);
      const tId = window.setTimeout(() => {
        visualTimersRef.current.delete(tId);
        if (runningRef.current) {
          setActiveBeatIdx(beatNum);
        }
      }, delayMs);
      visualTimersRef.current.add(tId);
    }
  }, []);

  const runLookahead = useCallback(() => {
    const ctx = ctxRef.current;
    if (!runningRef.current || !ctx) return;

    const quarterSec = 60 / Math.max(50, Math.min(200, bpmRef.current));
    const eighthSec = quarterSec / 2;

    if (nextEighthTimeRef.current < ctx.currentTime - 0.25) {
      nextEighthTimeRef.current = ctx.currentTime + 0.04;
      transportOriginTimeRef.current = nextEighthTimeRef.current;
      nextEighthIndexRef.current = 0;
    }

    while (nextEighthTimeRef.current < ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      const idx = nextEighthIndexRef.current;
      if (idx % 8 === 0) {
        // Keep exact bar-start anchor fresh even if BPM was adjusted mid-loop!
        transportOriginTimeRef.current = nextEighthTimeRef.current;
      }
      scheduleEighth(idx, nextEighthTimeRef.current);
      nextEighthTimeRef.current += eighthSec;
      nextEighthIndexRef.current += 1;
    }

    schedulerTimerRef.current = window.setTimeout(runLookahead, LOOKAHEAD_MS);
  }, [scheduleEighth]);

  const startGroove = () => {
    const ctx = ensureAudio();
    if (!ctx) return;
    stopGroove();
    runningRef.current = true;
    setIsPlaying(true);
    nextEighthIndexRef.current = 0;
    const startAt = ctx.currentTime + 0.05;
    nextEighthTimeRef.current = startAt;
    transportOriginTimeRef.current = startAt;
    onAudioActiveChange?.(true);
    runLookahead();
  };

  const resetStats = () => {
    streakRef.current = 0;
    totalTapsRef.current = 0;
    tightTapsRef.current = 0;
    setLockStreak(0);
    setTotalTaps(0);
    setTightTaps(0);
    setLastEval(null);
  };

  const handlePadTap = () => {
    const ctx = ensureAudio();
    if (!ctx || !masterGainRef.current) return;

    // Immediate tight Drop A palm-muted chug feedback on touch!
    triggerHighGainNote(ctx, masterGainRef.current, 55, {
      time: ctx.currentTime + 0.002,
      duration: 0.12,
      velocity: 0.85,
      palmMute: true,
    });

    setTapFlash(true);
    window.setTimeout(() => setTapFlash(false), 110);

    if (!runningRef.current) {
      return;
    }

    const beatSec = 60 / Math.max(50, Math.min(200, bpmRef.current));
    const elapsedBeats = (ctx.currentTime - transportOriginTimeRef.current) / beatSec;
    const evaluation = evaluateRhythmTapOffset(
      elapsedBeats,
      patternRef.current.targetBeats,
      beatSec * 1000,
    );

    setLastEval(evaluation);
    totalTapsRef.current += 1;
    const isGood =
      evaluation.grade === "locked" || evaluation.grade === "tight";
    if (isGood) {
      tightTapsRef.current += 1;
      streakRef.current += 1;
    } else {
      streakRef.current = 0;
    }

    const nextPct = Math.round(
      (tightTapsRef.current / Math.max(1, totalTapsRef.current)) * 100,
    );
    setTotalTaps(totalTapsRef.current);
    setTightTaps(tightTapsRef.current);
    setLockStreak(streakRef.current);

    if (
      streakRef.current > bestLockStreak ||
      (totalTapsRef.current >= 12 && nextPct > bestTightPct)
    ) {
      onRecordBest(
        Math.max(streakRef.current, bestLockStreak),
        totalTapsRef.current >= 12 ? Math.max(nextPct, bestTightPct) : bestTightPct,
      );
    }
  };

  useEffect(() => {
    if (!isActive && runningRef.current) {
      stopGroove();
    }
  }, [isActive, stopGroove]);

  useEffect(() => {
    return () => {
      runningRef.current = false;
      if (schedulerTimerRef.current !== null) {
        window.clearTimeout(schedulerTimerRef.current);
      }
      visualTimersRef.current.forEach((id) => window.clearTimeout(id));
      onAudioActiveChange?.(false);
      if (ctxRef.current) {
        ctxRef.current.close().catch(() => {});
        ctxRef.current = null;
      }
    };
  }, [onAudioActiveChange]);

  const tightPct =
    totalTaps > 0 ? Math.round((tightTaps / totalTaps) * 100) : 0;

  // Map offsetMs (-90..+90) to 0..100% gauge position
  const gaugePct = lastEval
    ? Math.max(4, Math.min(96, 50 + (lastEval.offsetMs / 90) * 46))
    : 50;

  return (
    <div className="space-y-4">
      {/* Header & Pattern Selector */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/85 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Drum
                className="h-4 w-4 text-emerald-400 shrink-0"
                aria-hidden="true"
              />
              <h2 className="text-sm font-bold text-zinc-100">
                Picking-Hand Rhythm Pad
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">
              {pattern.description}
            </p>
          </div>

          <button
            type="button"
            onClick={resetStats}
            title="Reset tap stats"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Pattern Pills */}
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {RHYTHM_PAD_PATTERNS.map((p) => {
            const selected = p.id === pattern.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setPatternId(p.id);
                  setBpm(p.defaultBpm);
                  resetStats();
                }}
                className={`rounded-xl border px-3 py-2 text-xs font-bold transition-colors touch-manipulation ${
                  selected
                    ? "border-emerald-400/70 bg-emerald-500/15 text-emerald-100"
                    : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                }`}
              >
                {p.shortLabel}
              </button>
            );
          })}
        </div>

        {/* Transport + BPM + Guide Click Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-3">
          <div className="flex items-center gap-2">
            <button
              id="btn-rhythm-pad-play"
              type="button"
              onClick={isPlaying ? stopGroove : startGroove}
              className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-bold transition-colors touch-manipulation ${
                isPlaying
                  ? "bg-emerald-400 text-zinc-950 shadow-[0_0_16px_rgba(52,211,153,0.4)]"
                  : "bg-zinc-100 text-zinc-950 hover:bg-white"
              }`}
            >
              {isPlaying ? (
                <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              )}
              <span>{isPlaying ? "Stop Beat" : "Start Beat"}</span>
            </button>

            <div className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
              <button
                type="button"
                aria-label="Decrease BPM by 5"
                onClick={() => setBpm((b) => Math.max(60, b - 5))}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-300 hover:bg-zinc-800"
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span className="min-w-[4.2rem] text-center font-mono text-xs font-bold text-zinc-100 tabular-nums">
                {bpm} BPM
              </span>
              <button
                type="button"
                aria-label="Increase BPM by 5"
                onClick={() => setBpm((b) => Math.min(180, b + 5))}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-300 hover:bg-zinc-800"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <button
            type="button"
            aria-pressed={guideClicks}
            onClick={() => setGuideClicks((v) => !v)}
            className={`h-9 rounded-xl border px-3 text-xs font-semibold transition-colors ${
              guideClicks
                ? "border-amber-400/60 bg-amber-500/15 text-amber-200"
                : "border-zinc-800 bg-zinc-950 text-zinc-400"
            }`}
          >
            Guide Clicks {guideClicks ? "ON" : "OFF"}
          </button>
        </div>
      </div>

      {/* Beat Visual + Timing Accuracy Gauge */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-950/90 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {[0, 1, 2, 3].map((b) => (
              <span
                key={b}
                className={`inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-[11px] font-bold transition-all ${
                  activeBeatIdx === b
                    ? b === 0
                      ? "bg-amber-400 text-zinc-950 scale-110"
                      : "bg-emerald-400 text-zinc-950 scale-105"
                    : "bg-zinc-900 text-zinc-500 border border-zinc-800"
                }`}
              >
                {b + 1}
              </span>
            ))}
            <span className="ml-2 font-mono text-[11px] text-zinc-400 hidden sm:inline">
              {pattern.countNotation}
            </span>
          </div>

          <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
            <span className="text-zinc-400">
              Streak:{" "}
              <strong className="text-emerald-300">{lockStreak}</strong>
            </span>
            <span className="text-zinc-400">
              Tight:{" "}
              <strong className="text-amber-300">
                {totalTaps > 0 ? `${tightPct}%` : "—"}
              </strong>
            </span>
            {bestLockStreak > 0 && (
              <span className="hidden sm:inline text-zinc-500">
                Best: {bestLockStreak}
              </span>
            )}
          </div>
        </div>

        {/* ±ms Offset Gauge Bar */}
        <div className="space-y-1">
          <div className="relative h-4 w-full overflow-hidden rounded-full border border-zinc-800 bg-zinc-900">
            {/* Sweet spot ±28ms center zone */}
            <div
              className="absolute inset-y-0 left-[35%] w-[30%] bg-emerald-500/20 border-x border-emerald-400/35"
              aria-hidden="true"
            />
            <div
              className="absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 bg-emerald-400/60"
              aria-hidden="true"
            />
            {lastEval && (
              <span
                className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full shadow transition-all duration-75 ${
                  lastEval.grade === "locked"
                    ? "bg-emerald-300 ring-2 ring-emerald-200"
                    : lastEval.grade === "tight"
                      ? "bg-amber-300"
                      : "bg-rose-400"
                }`}
                style={{ left: `${gaugePct}%` }}
              />
            )}
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-500">
            <span>Early (-ms)</span>
            <span
              className={`font-bold ${
                !lastEval
                  ? "text-zinc-500"
                  : lastEval.grade === "locked"
                    ? "text-emerald-300"
                    : lastEval.grade === "tight"
                      ? "text-amber-300"
                      : "text-rose-300"
              }`}
            >
              {!lastEval
                ? isPlaying
                  ? "Tap the pad in pocket!"
                  : "Start beat or tap to audition chug"
                : `${lastEval.grade.toUpperCase()} (${
                    lastEval.offsetMs > 0
                      ? `+${lastEval.offsetMs}`
                      : lastEval.offsetMs
                  } ms)`}
            </span>
            <span>Late (+ms)</span>
          </div>
        </div>

        {/* Massive Ergonomic Picking Thumb Pad (onPointerDown = zero touch lag) */}
        <button
          id="btn-rhythm-tap-zone"
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            handlePadTap();
          }}
          className={`flex h-40 sm:h-44 w-full select-none flex-col items-center justify-center gap-1.5 rounded-2xl border-2 transition-all touch-manipulation ${
            tapFlash
              ? "border-amber-300 bg-amber-400/25 scale-[0.985] shadow-[0_0_32px_rgba(251,191,36,0.35)]"
              : isPlaying
                ? "border-emerald-400/50 bg-zinc-900/90 hover:border-emerald-400/80 active:scale-[0.985]"
                : "border-zinc-700 bg-zinc-900/70 hover:border-zinc-600"
          }`}
        >
          <span className="text-xl font-black uppercase tracking-widest text-zinc-100">
            CHUG / PICK PAD
          </span>
          <span className="font-mono text-xs text-zinc-400">
            {pattern.name} · Tap with thumb or index finger
          </span>
        </button>
      </div>
    </div>
  );
}
