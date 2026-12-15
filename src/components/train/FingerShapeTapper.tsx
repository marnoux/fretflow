import { useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Hand, RotateCcw } from "lucide-react";
import { signalPracticeActivity } from "../../hooks/useFeatureTracking";
import {
  FINGER_SHAPE_DRILLS,
  buildFingerTapSequence,
  playCommuteGuitarSequence,
  type FingerDrillDirection,
  type FingerNumber,
} from "../../utils/commuteDrills";

interface FingerShapeTapperProps {
  globalMasterVolume: number;
  totalFingerTapReps: number;
  bestFingerTapBpm: number;
  onRepCompleted: (equivalentBpm: number) => void;
}

const FINGER_META: readonly {
  finger: FingerNumber;
  name: string;
  shortName: string;
}[] = [
  { finger: 1, name: "Index", shortName: "1 · Index" },
  { finger: 2, name: "Middle", shortName: "2 · Middle" },
  { finger: 3, name: "Ring", shortName: "3 · Ring" },
  { finger: 4, name: "Pinky", shortName: "4 · Pinky" },
];

export function FingerShapeTapper({
  globalMasterVolume,
  totalFingerTapReps,
  bestFingerTapBpm,
  onRepCompleted,
}: FingerShapeTapperProps) {
  const [drillId, setDrillId] = useState<string>(FINGER_SHAPE_DRILLS[0].id);
  const [direction, setDirection] = useState<FingerDrillDirection>("asc");
  const [flipOrder, setFlipOrder] = useState<boolean>(false);

  const [stepIdx, setStepIdx] = useState<number>(0);
  const [sessionReps, setSessionReps] = useState<number>(0);
  const [wrongFinger, setWrongFinger] = useState<FingerNumber | null>(null);
  const [flashedFinger, setFlashedFinger] = useState<FingerNumber | null>(null);
  const [pinkyAttempts, setPinkyAttempts] = useState<number>(0);
  const [pinkyHits, setPinkyHits] = useState<number>(0);
  const [currentEqBpm, setCurrentEqBpm] = useState<number>(0);

  const tapTimestampsRef = useRef<number[]>([]);

  const drill =
    FINGER_SHAPE_DRILLS.find((d) => d.id === drillId) ?? FINGER_SHAPE_DRILLS[0];

  const sequence = useMemo(
    () => buildFingerTapSequence(drill, direction, 45),
    [direction, drill],
  );

  const expectedStep = sequence[stepIdx % sequence.length] ?? sequence[0];
  const activeFingersSet = useMemo(
    () => new Set<FingerNumber>(drill.fingers),
    [drill.fingers],
  );

  const orderedPads = flipOrder ? [...FINGER_META].reverse() : FINGER_META;

  const resetDrill = () => {
    setStepIdx(0);
    setSessionReps(0);
    setWrongFinger(null);
    setPinkyAttempts(0);
    setPinkyHits(0);
    setCurrentEqBpm(0);
    tapTimestampsRef.current = [];
  };

  const handleFingerDown = (finger: FingerNumber) => {
    signalPracticeActivity("train");
    const now = performance.now();
    const isExpectingPinky = expectedStep.finger === 4;
    if (isExpectingPinky) {
      setPinkyAttempts((n) => n + 1);
    }

    if (finger === expectedStep.finger) {
      if (isExpectingPinky) {
        setPinkyHits((n) => n + 1);
      }
      setWrongFinger(null);
      setFlashedFinger(finger);
      window.setTimeout(() => setFlashedFinger(null), 110);

      // Instant ascending/descending guitar pitch confirmation
      playCommuteGuitarSequence([expectedStep.midi], {
        volume: Math.min(0.75, globalMasterVolume),
        stepSec: 0.14,
        highGain: true,
        palmMute: false,
      });

      // Track rolling tap speed -> equivalent 16th-note BPM (4 notes per beat)
      const stamps = tapTimestampsRef.current;
      if (stamps.length > 0 && now - stamps[stamps.length - 1] > 2000) {
        tapTimestampsRef.current = [now];
      } else {
        stamps.push(now);
        if (stamps.length > 9) stamps.shift();
      }

      let eqBpm = currentEqBpm;
      if (tapTimestampsRef.current.length >= 4) {
        const spanMs =
          tapTimestampsRef.current[tapTimestampsRef.current.length - 1] -
          tapTimestampsRef.current[0];
        const intervals = tapTimestampsRef.current.length - 1;
        if (spanMs > 0) {
          const notesPerSec = (intervals / spanMs) * 1000;
          eqBpm = Math.min(260, Math.round((notesPerSec / 4) * 60));
          setCurrentEqBpm(eqBpm);
        }
      }

      const nextIdx = stepIdx + 1;
      if (nextIdx >= sequence.length) {
        setStepIdx(0);
        setSessionReps((r) => r + 1);
        onRepCompleted(eqBpm);
      } else {
        setStepIdx(nextIdx);
      }
    } else {
      setWrongFinger(finger);
      window.setTimeout(() => setWrongFinger(null), 220);
    }
  };

  const pinkyPct =
    pinkyAttempts > 0 ? Math.round((pinkyHits / pinkyAttempts) * 100) : 100;

  return (
    <div className="space-y-4">
      {/* Header & Shape Picker */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/85 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Hand
                className="h-4 w-4 text-teal-400 shrink-0"
                aria-hidden="true"
              />
              <h2 className="text-sm font-bold text-zinc-100">
                3NPS Finger-Shape Tapper
              </h2>
              <span className="rounded-full border border-zinc-800 bg-zinc-950 px-2 py-0.5 font-mono text-[10px] font-semibold text-teal-300">
                {totalFingerTapReps} lifetime reps
              </span>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">{drill.description}</p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFlipOrder((v) => !v)}
              title="Flip pad order (1-2-3-4 vs 4-3-2-1) for left/right hand ergonomics"
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 text-[11px] font-semibold text-zinc-300 hover:border-zinc-700"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Flip</span>
            </button>
            <button
              type="button"
              onClick={resetDrill}
              title="Reset rep counter"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* 3 Core Metal 3NPS Finger Shapes */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {FINGER_SHAPE_DRILLS.map((item) => {
            const selected = item.id === drill.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setDrillId(item.id);
                  setStepIdx(0);
                  setWrongFinger(null);
                }}
                className={`rounded-xl border p-2.5 text-left transition-colors touch-manipulation ${
                  selected
                    ? "border-teal-400/70 bg-teal-500/15"
                    : "border-zinc-800 bg-zinc-950/80 hover:border-zinc-700"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`text-xs font-bold ${
                      selected ? "text-teal-200" : "text-zinc-100"
                    }`}
                  >
                    {item.name}
                  </span>
                  <span className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                    {item.fretShapeLabel}
                  </span>
                </div>
                <p className="mt-0.5 text-[10px] text-zinc-400">
                  {item.fingerPatternLabel}
                </p>
              </button>
            );
          })}
        </div>

        {/* Direction + Live Stats Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-3">
          <div
            role="group"
            aria-label="Finger pattern direction"
            className="inline-flex items-center rounded-xl border border-zinc-800 bg-zinc-950 p-0.5"
          >
            {(
              [
                { id: "asc", label: "Ascending" },
                { id: "desc", label: "Descending" },
                { id: "up-down", label: "Up & Down" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={direction === opt.id}
                onClick={() => {
                  setDirection(opt.id);
                  setStepIdx(0);
                }}
                className={`h-7 rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
                  direction === opt.id
                    ? "bg-teal-400/20 text-teal-200"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums">
            <span className="text-zinc-400">
              Reps: <strong className="text-teal-300">{sessionReps}</strong>
            </span>
            <span className="text-zinc-400">
              Speed:{" "}
              <strong className="text-amber-300">
                {currentEqBpm > 0 ? `${currentEqBpm} BPM` : "—"}
              </strong>
            </span>
            <span className="text-zinc-400">
              Pinky:{" "}
              <strong className="text-emerald-300">{pinkyPct}%</strong>
            </span>
            {bestFingerTapBpm > 0 && (
              <span className="hidden sm:inline text-zinc-500">
                Best: {bestFingerTapBpm} BPM
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Active Target Sequence Strip + 4 Ergonomic Finger Touch Zones */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-950/90 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-center gap-2">
          {sequence.map((step, idx) => {
            const isCurrent = idx === stepIdx;
            const isPast = idx < stepIdx;
            return (
              <div
                key={`${step.finger}-${idx}`}
                className={`flex flex-col items-center rounded-xl border px-3 py-1.5 font-mono transition-all ${
                  isCurrent
                    ? "border-teal-300 bg-teal-400/20 text-white scale-110 shadow-[0_0_16px_rgba(45,212,191,0.35)]"
                    : isPast
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                      : "border-zinc-800 bg-zinc-900/70 text-zinc-400"
                }`}
              >
                <span className="text-sm font-black">F{step.finger}</span>
                <span className="text-[10px] opacity-80">fr {step.fret}</span>
              </div>
            );
          })}
        </div>

        {drill.isWideStretch && (
          <p className="text-center text-[11px] font-semibold text-amber-300/90">
            Wide Stretch (5–7–9): keep 1-fret air gap between Index → Middle →
            Pinky!
          </p>
        )}

        {/* 4 Large Touch Pads (Index, Middle, Ring, Pinky) */}
        <div className="grid grid-cols-4 gap-2 sm:gap-3">
          {orderedPads.map((pad) => {
            const isNext = expectedStep.finger === pad.finger;
            const isUsedInShape = activeFingersSet.has(pad.finger);
            const isFlashed = flashedFinger === pad.finger;
            const isWrong = wrongFinger === pad.finger;
            const fretForFinger =
              drill.fingers.indexOf(pad.finger) !== -1
                ? drill.frets[drill.fingers.indexOf(pad.finger)]
                : null;

            return (
              <button
                key={pad.finger}
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleFingerDown(pad.finger);
                }}
                className={`flex h-36 sm:h-40 select-none flex-col items-center justify-between rounded-2xl border-2 p-2.5 transition-all touch-manipulation ${
                  isWrong
                    ? "border-rose-400 bg-rose-500/25 text-rose-100 scale-[0.97]"
                    : isFlashed
                      ? "border-emerald-300 bg-emerald-400/30 text-white scale-[0.97]"
                      : isNext
                        ? pad.finger === 4
                          ? "border-amber-300 bg-amber-400/20 text-amber-100 shadow-[0_0_24px_rgba(251,191,36,0.28)]"
                          : "border-teal-300 bg-teal-400/20 text-teal-100 shadow-[0_0_24px_rgba(45,212,191,0.28)]"
                        : isUsedInShape
                          ? "border-zinc-700 bg-zinc-900/90 text-zinc-200 hover:border-zinc-600"
                          : "border-zinc-800/60 bg-zinc-950/60 text-zinc-600"
                }`}
              >
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider opacity-80">
                  {pad.name}
                </span>

                <span className="text-3xl sm:text-4xl font-black leading-none tabular-nums">
                  {pad.finger}
                </span>

                <span className="rounded-md bg-zinc-950/75 px-2 py-0.5 font-mono text-[10px] font-semibold">
                  {fretForFinger !== null ? `Fr ${fretForFinger}` : "skip"}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
