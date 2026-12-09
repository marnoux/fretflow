import { ArrowRight, Music, Play } from "lucide-react";
import type { ActiveProject } from "../../types/practice";

interface TwoMinuteHeroProps {
  activeProject: ActiveProject | null;
  lastResumeLine: string | null;
  isTimerRunning: boolean;
  isPolishSprint: boolean;
  onJustPlayTwoMinutes: () => void;
  onOpenProjects: () => void;
}

export function TwoMinuteHero({
  activeProject,
  lastResumeLine,
  isTimerRunning,
  isPolishSprint,
  onJustPlayTwoMinutes,
  onOpenProjects,
}: TwoMinuteHeroProps) {
  // While a sprint is actively running, stay ultra-compact so mobile keeps
  // the Active Project, Last Log, Timer Ring, and BPM readout above the fold.
  if (isTimerRunning) {
    return (
      <section
        aria-label="Active session context"
        className="rounded-2xl border border-zinc-800/90 bg-zinc-900/90 px-4 py-3"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-2 w-2 shrink-0 rounded-full bg-teal-400 animate-calm-pulse" />
              <p className="truncate text-sm font-medium text-zinc-100">
                {activeProject ? activeProject.title : "Free Play"}
              </p>
              {activeProject?.subtitle && (
                <span className="hidden sm:inline-block truncate rounded-md bg-zinc-800 px-2 py-0.5 text-xs text-zinc-400">
                  {activeProject.subtitle}
                </span>
              )}
              {isPolishSprint && (
                <span className="shrink-0 rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-300">
                  Polish 10m
                </span>
              )}
            </div>
            {lastResumeLine && (
              <p className="mt-0.5 truncate text-xs text-zinc-400">
                Last: {lastResumeLine}
              </p>
            )}
          </div>
          <button
            id="btn-switch-project-compact"
            type="button"
            onClick={onOpenProjects}
            className="shrink-0 rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100 touch-manipulation"
          >
            Switch
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Quick start guitar practice"
      className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
            <span className="inline-flex items-center gap-1.5 font-medium text-zinc-300">
              <Music
                className="h-3.5 w-3.5 text-amber-400"
                aria-hidden="true"
              />
              {activeProject ? activeProject.title : "Free Play"}
            </span>
            {activeProject?.subtitle && (
              <span className="rounded-md bg-zinc-800/90 px-2 py-0.5 text-[11px] text-zinc-400">
                {activeProject.subtitle}
              </span>
            )}
          </div>

          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-zinc-100">
            Pick up the guitar. Start small.
          </h1>

          <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
            {lastResumeLine ? (
              <>
                <span className="text-zinc-500">Where you left off: </span>
                <span className="text-zinc-200">{lastResumeLine}</span>
              </>
            ) : (
              "No setup needed — two minutes is always enough to count."
            )}
          </p>
        </div>

        <button
          id="btn-just-play-2m"
          type="button"
          onClick={onJustPlayTwoMinutes}
          className="group inline-flex min-h-14 w-full sm:w-auto shrink-0 items-center justify-center gap-2.5 rounded-xl bg-amber-400 px-5 py-3.5 text-sm sm:text-base font-semibold text-zinc-950 shadow-sm transition-all hover:bg-amber-300 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-900 touch-manipulation"
        >
          <Play className="h-4 w-4 fill-zinc-950" aria-hidden="true" />
          <span>Just Play 2 Minutes</span>
          <ArrowRight
            className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </button>
      </div>
    </section>
  );
}
