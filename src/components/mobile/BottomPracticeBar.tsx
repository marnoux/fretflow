import { Check, Mic, Minus, Pause, Play, Square } from "lucide-react";
import { formatClock } from "../../hooks/useVisualTimer";

interface BottomPracticeBarProps {
  isTempoPlaying: boolean;
  bpm: number;
  cleanStreak: number;
  repsRequired: number;
  isRecording: boolean;
  recordingSeconds: number;
  onToggleTempo: () => void;
  onClean: () => void;
  onMiss: () => void;
  onToggleRecord: () => void;
}

/**
 * Guitar-in-hand thumb-zone mobile dock with 56px+ (min-h-14) tap targets
 * and touch-manipulation to eliminate 300ms double-tap zoom delays.
 */
export function BottomPracticeBar({
  isTempoPlaying,
  bpm,
  cleanStreak,
  repsRequired,
  isRecording,
  recordingSeconds,
  onToggleTempo,
  onClean,
  onMiss,
  onToggleRecord,
}: BottomPracticeBarProps) {
  return (
    <div
      role="toolbar"
      aria-label="Live guitar practice thumb controls"
      className="grid grid-cols-4 gap-2 px-3 pt-2.5 pb-1.5"
    >
      <button
        id="mobile-btn-tempo"
        type="button"
        onClick={onToggleTempo}
        className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-xs font-semibold transition-all active:scale-95 touch-manipulation ${
          isTempoPlaying
            ? "bg-amber-400 text-zinc-950"
            : "border border-zinc-800 bg-zinc-900 text-zinc-100"
        }`}
      >
        {isTempoPlaying ? (
          <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
        ) : (
          <Play className="h-4 w-4 fill-current" aria-hidden="true" />
        )}
        <span className="font-mono text-[11px] tabular-nums">{bpm}</span>
      </button>

      <button
        id="mobile-btn-clean"
        type="button"
        onClick={onClean}
        className="flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border border-teal-400/40 bg-teal-400/15 px-2 text-xs font-semibold text-teal-200 transition-all active:scale-95 touch-manipulation"
      >
        <Check className="h-4 w-4 text-teal-300" aria-hidden="true" />
        <span className="text-[11px] tabular-nums">
          Clean {cleanStreak}/{repsRequired}
        </span>
      </button>

      <button
        id="mobile-btn-miss"
        type="button"
        onClick={onMiss}
        className="flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border border-zinc-800 bg-zinc-900 px-2 text-xs font-medium text-zinc-300 transition-all active:scale-95 touch-manipulation"
      >
        <Minus className="h-4 w-4 text-zinc-400" aria-hidden="true" />
        <span className="text-[11px]">Miss</span>
      </button>

      <button
        id="mobile-btn-record"
        type="button"
        onClick={onToggleRecord}
        className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border px-2 text-xs font-semibold transition-all active:scale-95 touch-manipulation ${
          isRecording
            ? "border-amber-400/60 bg-amber-400/20 text-amber-200"
            : "border-zinc-800 bg-zinc-900 text-zinc-200"
        }`}
      >
        {isRecording ? (
          <>
            <Square
              className="h-3.5 w-3.5 fill-amber-300 text-amber-300 animate-calm-pulse"
              aria-hidden="true"
            />
            <span className="font-mono text-[11px] tabular-nums">
              {formatClock(recordingSeconds)}
            </span>
          </>
        ) : (
          <>
            <Mic className="h-4 w-4 text-zinc-300" aria-hidden="true" />
            <span className="text-[11px]">Riff</span>
          </>
        )}
      </button>
    </div>
  );
}
