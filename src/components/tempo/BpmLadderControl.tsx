import { useEffect, useState } from "react";
import { Check, Minus, RotateCcw, Sparkles } from "lucide-react";
import type { LadderEvent } from "../../types/practice";

interface BpmLadderControlProps {
  bpm: number;
  cleanStreak: number;
  repsRequired: number;
  stepSize: number;
  highestCleanBpm: number | null;
  lastEvent: LadderEvent | null;
  onClean: () => void;
  onMiss: () => void;
  onResetSession: () => void;
}

export function BpmLadderControl({
  bpm,
  cleanStreak,
  repsRequired,
  stepSize,
  highestCleanBpm,
  lastEvent,
  onClean,
  onMiss,
  onResetSession,
}: BpmLadderControlProps) {
  const [celebrating, setCelebrating] = useState(false);

  useEffect(() => {
    if (lastEvent?.type !== "level_up") {
      return;
    }
    setCelebrating(true);
    const timer = window.setTimeout(() => setCelebrating(false), 950);
    return () => window.clearTimeout(timer);
  }, [lastEvent]);

  const remainingForBump = Math.max(1, repsRequired - cleanStreak);

  let statusMessage = `${repsRequired} clean reps bumps +${stepSize} BPM automatically.`;
  if (lastEvent?.type === "level_up") {
    statusMessage = `Clean x${repsRequired}! Stepped up to ${lastEvent.newBpm} BPM.`;
  } else if (lastEvent?.type === "clean" && cleanStreak > 0) {
    statusMessage = `${cleanStreak}/${repsRequired} clean at ${bpm} BPM — ${remainingForBump} more for +${stepSize} BPM.`;
  } else if (lastEvent?.type === "miss") {
    statusMessage =
      lastEvent.newBpm < lastEvent.previousBpm
        ? `Reset to ${lastEvent.newBpm} BPM — lock in the feel cleanly.`
        : `At ${lastEvent.newBpm} BPM floor — take it nice and relaxed.`;
  }

  return (
    <section
      aria-label="BPM ladder repetition control"
      className={`rounded-2xl border bg-zinc-900 p-4 sm:p-5 transition-colors duration-300 ${
        celebrating
          ? "border-amber-400/70 bg-amber-400/[0.06] animate-ladder-pop"
          : "border-zinc-800"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            BPM Ladder
          </h2>
          <span className="rounded-md bg-zinc-800 px-1.5 py-0.5 text-[11px] font-medium text-zinc-300 tabular-nums">
            ±{stepSize} BPM
          </span>
        </div>

        <div className="flex items-center gap-2">
          {highestCleanBpm !== null && (
            <span className="inline-flex items-center gap-1 rounded-md bg-teal-400/10 px-2 py-0.5 text-xs font-medium text-teal-300 tabular-nums">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Peak {highestCleanBpm}
            </span>
          )}
          {(highestCleanBpm !== null || cleanStreak > 0) && (
            <button
              id="btn-ladder-reset"
              type="button"
              onClick={onResetSession}
              aria-label="Reset session ladder peak"
              title="Reset session peak"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Streak Pips */}
      <div
        className="mt-3.5 flex items-center gap-2"
        aria-label={`${cleanStreak} of ${repsRequired} consecutive clean reps`}
      >
        {Array.from({ length: repsRequired }).map((_, idx) => {
          const isFilled = celebrating || idx < cleanStreak;
          return (
            <div
              key={idx}
              className={`h-2.5 flex-1 rounded-full transition-all duration-200 ${
                celebrating
                  ? "bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.4)]"
                  : isFilled
                    ? "bg-teal-400"
                    : "bg-zinc-800"
              }`}
            />
          );
        })}
      </div>

      {/* Calm feedback line */}
      <p
        aria-live="polite"
        className={`mt-2.5 text-xs transition-colors ${
          celebrating ? "font-medium text-amber-300" : "text-zinc-400"
        }`}
      >
        {statusMessage}
      </p>

      {/* Clean / Miss tactile buttons */}
      <div className="mt-3.5 grid grid-cols-2 gap-2.5">
        <button
          id="btn-ladder-clean"
          type="button"
          onClick={onClean}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-teal-400/40 bg-teal-400/15 px-4 py-3 text-sm font-semibold text-teal-200 transition-all hover:bg-teal-400/25 active:scale-[0.98] touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
        >
          <Check className="h-4 w-4 text-teal-300" aria-hidden="true" />
          <span>Clean</span>
          <kbd className="hidden lg:inline-flex items-center rounded bg-teal-400/15 px-1.5 py-0.5 font-mono text-[10px] text-teal-200">
            C
          </kbd>
        </button>

        <button
          id="btn-ladder-miss"
          type="button"
          onClick={onMiss}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-3 text-sm font-medium text-zinc-300 transition-all hover:border-zinc-700 hover:bg-zinc-800/80 hover:text-zinc-100 active:scale-[0.98] touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500"
        >
          <Minus className="h-4 w-4 text-zinc-400" aria-hidden="true" />
          <span>Miss (-{stepSize})</span>
          <kbd className="hidden lg:inline-flex items-center rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
            M
          </kbd>
        </button>
      </div>
    </section>
  );
}
