import { Sparkles, Timer } from "lucide-react";
import type { ActiveProject } from "../../types/practice";

interface PolishSprintBannerProps {
  activeProject: ActiveProject | null;
  isPolishSprintActive: boolean;
  onStartPolishSprint: () => void;
}

export function PolishSprintBanner({
  activeProject,
  isPolishSprintActive,
  onStartPolishSprint,
}: PolishSprintBannerProps) {
  if (!activeProject) {
    return null;
  }

  return (
    <section
      aria-label="90 percent wall polish sprint"
      className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>The &ldquo;90% Wall&rdquo; Polish Sprint</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-zinc-300">
            Keep final-10% work bounded on{" "}
            <span className="font-medium text-zinc-100">
              {activeProject.title}
            </span>{" "}
            — 10 minutes on transitions, micro-timing, or a full clean pass.
          </p>
        </div>

        <button
          id="btn-start-polish-sprint"
          type="button"
          onClick={onStartPolishSprint}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/15 px-4 py-2.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-400/25 active:scale-[0.98] touch-manipulation"
        >
          <Timer className="h-4 w-4 text-amber-300" aria-hidden="true" />
          <span>
            {isPolishSprintActive ? "Restart 10m Polish" : "10m Polish Sprint"}
          </span>
        </button>
      </div>
    </section>
  );
}
