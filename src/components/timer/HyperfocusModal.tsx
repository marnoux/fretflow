import { Coffee, FolderKanban, Play, CheckCircle2 } from "lucide-react";

interface HyperfocusModalProps {
  isOpen: boolean;
  cumulativeMinutes: number;
  onKeepGoing: () => void;
  onSwitchProject: () => void;
  onWrapUp: () => void;
}

export function HyperfocusModal({
  isOpen,
  cumulativeMinutes,
  onKeepGoing,
  onSwitchProject,
  onWrapUp,
}: HyperfocusModalProps) {
  if (!isOpen) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="hyperfocus-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl animate-slide-up">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-400/15 text-teal-300">
            <Coffee className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-teal-400">
              Gentle Check-In · {cumulativeMinutes} min played
            </p>
            <h2
              id="hyperfocus-modal-title"
              className="text-lg font-semibold text-zinc-100"
            >
              Take a quick breather
            </h2>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-zinc-300">
          Stretch your wrists, drop your shoulders, and grab some water. Keep
          going, switch projects, or wrap up while it still feels good?
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            id="btn-hyperfocus-continue"
            type="button"
            onClick={onKeepGoing}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-400 px-4 py-3 text-sm font-semibold text-zinc-950 transition-colors hover:bg-teal-300 touch-manipulation"
          >
            <Play className="h-4 w-4 fill-zinc-950" aria-hidden="true" />
            Keep going
          </button>

          <button
            id="btn-hyperfocus-switch"
            type="button"
            onClick={onSwitchProject}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-3 text-sm font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-800/70 touch-manipulation"
          >
            <FolderKanban
              className="h-4 w-4 text-amber-400"
              aria-hidden="true"
            />
            Switch projects
          </button>

          <button
            id="btn-hyperfocus-wrapup"
            type="button"
            onClick={onWrapUp}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm font-medium text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100 touch-manipulation"
          >
            <CheckCircle2
              className="h-4 w-4 text-zinc-400"
              aria-hidden="true"
            />
            Wrap up &amp; save quick log
          </button>
        </div>
      </div>
    </div>
  );
}
