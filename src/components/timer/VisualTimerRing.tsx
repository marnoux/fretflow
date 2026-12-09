import { Clock, Pause, Play, RotateCcw, Sparkles } from "lucide-react";
import { PRACTICE_BUCKETS, type PracticeBucket } from "../../types/practice";
import { TIMER_PRESETS, formatClock } from "../../hooks/useVisualTimer";

interface VisualTimerRingProps {
  targetSeconds: number | null;
  remainingSeconds: number;
  elapsedSeconds: number;
  progress: number;
  isUntimed: boolean;
  isRunning: boolean;
  isCompleted: boolean;
  isPolishSprint: boolean;
  activeBucket: PracticeBucket;
  cumulativeSessionSeconds: number;
  hyperfocusCheckInMinutes: number;
  onToggle: () => void;
  onReset: () => void;
  onSelectPreset: (minutes: number | null) => void;
  onOpenQuickLog: () => void;
}

const RADIUS = 92;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function VisualTimerRing({
  targetSeconds,
  remainingSeconds,
  elapsedSeconds,
  progress,
  isUntimed,
  isRunning,
  isCompleted,
  isPolishSprint,
  activeBucket,
  cumulativeSessionSeconds,
  hyperfocusCheckInMinutes,
  onToggle,
  onReset,
  onSelectPreset,
  onOpenQuickLog,
}: VisualTimerRingProps) {
  const bucketLabel =
    PRACTICE_BUCKETS.find((b) => b.id === activeBucket)?.shortLabel ??
    "Practice";

  // Shift ring color subtly from calm teal -> warm amber as countdown nears completion
  const strokeColor = isUntimed
    ? "#2dd4bf" // teal-400
    : isCompleted
      ? "#f59e0b" // amber-500
      : progress > 0.35
        ? "#2dd4bf" // teal-400
        : progress > 0.15
          ? "#fbbf24" // amber-400
          : "#f59e0b"; // amber-500

  const dashOffset = isUntimed
    ? CIRCUMFERENCE * 0.25
    : CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, progress)));

  const sessionMinutes = Math.floor(cumulativeSessionSeconds / 60);
  const activePresetMinutes =
    targetSeconds === null ? null : Math.round(targetSeconds / 60);

  return (
    <section
      aria-label="Visual practice timer"
      className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5 sm:p-5"
    >
      {/* Top status strip */}
      <div className="mb-2 sm:mb-3 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-zinc-800 px-2 py-0.5 font-medium text-zinc-200">
            {bucketLabel}
          </span>
          {isPolishSprint && (
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 font-medium text-amber-300">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Polish Sprint
            </span>
          )}
        </div>

        <div
          className="inline-flex items-center gap-1.5 text-zinc-400 tabular-nums"
          title={
            hyperfocusCheckInMinutes > 0
              ? `Gentle break check-in every ${hyperfocusCheckInMinutes} min`
              : "Hyperfocus check-in paused"
          }
        >
          <Clock className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
          <span>Session {sessionMinutes}m</span>
          {hyperfocusCheckInMinutes > 0 && (
            <span className="hidden sm:inline text-zinc-500">
              / {hyperfocusCheckInMinutes}m check-in
            </span>
          )}
        </div>
      </div>

      {/* SVG circular depleting ring */}
      <div className="flex flex-col items-center">
        <div className="relative flex h-40 w-40 sm:h-52 sm:w-52 items-center justify-center">
          <svg
            viewBox="0 0 220 220"
            className="h-full w-full -rotate-90"
            role="img"
            aria-label={
              isUntimed
                ? `Untimed session, ${formatClock(elapsedSeconds)} elapsed`
                : `${formatClock(remainingSeconds)} remaining`
            }
          >
            {/* Background ring track */}
            <circle
              cx="110"
              cy="110"
              r={RADIUS}
              fill="none"
              stroke="#27272a"
              strokeWidth="10"
            />
            {/* Active depleting progress ring */}
            <circle
              cx="110"
              cy="110"
              r={RADIUS}
              fill="none"
              stroke={strokeColor}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
              className="transition-[stroke-dashoffset,stroke] duration-300 ease-linear"
            />
          </svg>

          {/* Center readout & controls */}
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[10px] sm:text-[11px] font-medium uppercase tracking-widest text-zinc-400">
              {isUntimed
                ? "Stopwatch"
                : isCompleted
                  ? "Sprint Done"
                  : isRunning
                    ? "Remaining"
                    : "Ready"}
            </span>
            <span className="mt-0.5 sm:mt-1 font-mono text-3xl sm:text-[2.5rem] font-semibold tracking-tight text-zinc-100 tabular-nums leading-none">
              {isUntimed
                ? formatClock(elapsedSeconds)
                : formatClock(remainingSeconds)}
            </span>

            <div className="mt-2.5 sm:mt-3.5 flex items-center gap-1.5 sm:gap-2">
              <button
                id="btn-timer-toggle"
                type="button"
                onClick={onToggle}
                className={`inline-flex h-8 sm:h-10 items-center gap-1.5 rounded-full px-3.5 sm:px-4 text-xs font-semibold transition-all active:scale-95 touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  isRunning
                    ? "bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
                    : "bg-teal-400 text-zinc-950 hover:bg-teal-300"
                }`}
              >
                {isRunning ? (
                  <>
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play
                      className="h-3.5 w-3.5 fill-current"
                      aria-hidden="true"
                    />
                    {elapsedSeconds > 0 && !isCompleted ? "Resume" : "Start"}
                  </>
                )}
              </button>

              {(elapsedSeconds > 0 || isCompleted) && (
                <button
                  id="btn-timer-reset"
                  type="button"
                  onClick={onReset}
                  aria-label="Reset sprint timer"
                  className="inline-flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-full border border-zinc-800 bg-zinc-950/70 text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-100 touch-manipulation"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Sprint complete gentle callout */}
        {isCompleted && (
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 animate-slide-up">
            <span>Nice work — sprint finished.</span>
            <button
              id="btn-sprint-done-log"
              type="button"
              onClick={onOpenQuickLog}
              className="font-semibold text-amber-300 underline underline-offset-2 hover:text-amber-200"
            >
              Log it
            </button>
          </div>
        )}

        {/* Preset pills */}
        <div
          role="group"
          aria-label="Sprint duration presets"
          className="mt-4 flex flex-wrap items-center justify-center gap-1.5"
        >
          {TIMER_PRESETS.map((preset) => {
            const isSelected = activePresetMinutes === preset.minutes;
            return (
              <button
                key={preset.label}
                id={`preset-${preset.label.toLowerCase()}`}
                type="button"
                onClick={() => onSelectPreset(preset.minutes)}
                aria-pressed={isSelected}
                className={`min-h-9 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 ${
                  isSelected
                    ? "bg-zinc-100 text-zinc-950"
                    : "bg-zinc-950/70 text-zinc-400 border border-zinc-800 hover:border-zinc-700 hover:text-zinc-200"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
