import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import type {
  DegreeStatRecord,
  EarTrainerPersistedState,
  ScaleDegreeSemitone,
} from "../../types/earTrainer";
import { PATH_PRESETS } from "../../utils/earTrainerPresets";
import {
  CHROMATIC_DEGREES,
  SCALE_DEGREES_BY_SEMITONE,
  SCALE_DEGREES_CIRCLE_ORDER,
} from "../../utils/earTrainerTheory";
import {
  SonofieldCircle,
  type CircleNodeFeedback,
} from "./SonofieldCircle";
import { FlameBadge } from "./FlameBadge";

type StatFilter = "all" | "degrees" | "melodies" | "voice";

interface TrainStatsViewProps {
  state: EarTrainerPersistedState;
  onResetStats: () => void;
}

export function TrainStatsView({ state, onResetStats }: TrainStatsViewProps) {
  const [filter, setFilter] = useState<StatFilter>("all");
  const [confirmReset, setConfirmReset] = useState(false);

  const aggregated = useMemo(() => {
    const modes: ("degrees" | "melodies" | "voice")[] =
      filter === "all" ? ["degrees", "melodies", "voice"] : [filter];

    let sessionsCompleted = 0;
    let totalAttempts = 0;
    let totalCorrect = 0;
    const byDegree = {} as Record<ScaleDegreeSemitone, DegreeStatRecord>;

    for (const deg of CHROMATIC_DEGREES) {
      let attempts = 0;
      let correct = 0;
      const recent: (0 | 1)[] = [];
      for (const m of modes) {
        const rec = state.statsByMode[m].byDegree[deg];
        attempts += rec.attempts;
        correct += rec.correct;
        recent.push(...rec.recent);
      }
      byDegree[deg] = { attempts, correct, recent: recent.slice(-20) };
    }

    for (const m of modes) {
      sessionsCompleted += state.statsByMode[m].sessionsCompleted;
      totalAttempts += state.statsByMode[m].totalAttempts;
      totalCorrect += state.statsByMode[m].totalCorrect;
    }

    const overallAccuracy =
      totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : null;

    return {
      sessionsCompleted,
      totalAttempts,
      totalCorrect,
      overallAccuracy,
      byDegree,
    };
  }, [filter, state.statsByMode]);

  const { circleSubLabels, circleFeedback, practicedDegrees } = useMemo(() => {
    const subLabels: Partial<Record<ScaleDegreeSemitone, string>> = {};
    const feedback: Partial<Record<ScaleDegreeSemitone, CircleNodeFeedback>> = {};
    const practiced: ScaleDegreeSemitone[] = [];

    for (const deg of CHROMATIC_DEGREES) {
      const rec = aggregated.byDegree[deg];
      if (rec.attempts > 0) {
        practiced.push(deg);
        const pct = Math.round((rec.correct / rec.attempts) * 100);
        subLabels[deg] = `${pct}%`;
        if (pct >= 85) {
          feedback[deg] = "correct";
        } else if (pct < 60) {
          feedback[deg] = "incorrect";
        }
      }
    }
    return {
      circleSubLabels: subLabels,
      circleFeedback: feedback,
      practicedDegrees: practiced,
    };
  }, [aggregated.byDegree]);

  return (
    <div className="space-y-5">
      {/* Mode Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1">
          {(
            [
              { id: "all", label: "All Modes" },
              { id: "degrees", label: "Degrees" },
              { id: "melodies", label: "Melodies" },
              { id: "voice", label: "Voice" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === tab.id
                  ? "bg-zinc-800 text-indigo-200"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {aggregated.totalAttempts > 0 && (
          <div>
            {confirmReset ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onResetStats();
                    setConfirmReset(false);
                  }}
                  className="h-8 rounded-lg bg-rose-500/20 border border-rose-500/40 px-2.5 text-xs font-medium text-rose-200 hover:bg-rose-500/30"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="h-8 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-zinc-400"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-zinc-400 hover:text-zinc-200"
              >
                <RotateCcw className="h-3 w-3" />
                Reset Stats
              </button>
            )}
          </div>
        )}
      </div>

      {/* Overview Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-3.5">
          <div className="text-xl font-semibold text-emerald-300 tabular-nums">
            {aggregated.overallAccuracy !== null
              ? `${aggregated.overallAccuracy}%`
              : "—"}
          </div>
          <div className="mt-0.5 text-[11px] text-zinc-500">Overall Accuracy</div>
        </div>
        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-3.5">
          <div className="text-xl font-semibold text-zinc-100 tabular-nums">
            {aggregated.totalAttempts}
          </div>
          <div className="mt-0.5 text-[11px] text-zinc-500">Notes Identified</div>
        </div>
        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-3.5">
          <div className="text-xl font-semibold text-zinc-100 tabular-nums">
            {aggregated.sessionsCompleted}
          </div>
          <div className="mt-0.5 text-[11px] text-zinc-500">Sessions Finished</div>
        </div>
        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-3.5">
          <div className="text-xl font-semibold text-cyan-300 tabular-nums">
            {state.pocketPromptsHeard}
          </div>
          <div className="mt-0.5 text-[11px] text-zinc-500">Pocket Prompts</div>
        </div>
      </div>

      {/* Visual Mastery Circle + Per-Degree Bars */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center rounded-3xl border border-zinc-800/90 bg-zinc-900/50 p-5">
        <div className="lg:col-span-5">
          <SonofieldCircle
            size="md"
            activeDegrees={
              practicedDegrees.length > 0 ? practicedDegrees : CHROMATIC_DEGREES
            }
            nodeSubLabels={circleSubLabels}
            nodeFeedback={circleFeedback}
            interactive={false}
            centerContent={
              <div className="px-2">
                <div className="text-2xl font-bold text-zinc-100 tabular-nums">
                  {aggregated.overallAccuracy !== null
                    ? `${aggregated.overallAccuracy}%`
                    : "New"}
                </div>
                <div className="text-[11px] text-zinc-400">
                  {practicedDegrees.length}/12 degrees heard
                </div>
              </div>
            }
          />
        </div>

        <div className="lg:col-span-7 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-2">
            Accuracy by Scale Degree
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {SCALE_DEGREES_CIRCLE_ORDER.map((deg) => {
              const rec = aggregated.byDegree[deg.semitone];
              const pct =
                rec.attempts > 0
                  ? Math.round((rec.correct / rec.attempts) * 100)
                  : null;
              return (
                <div
                  key={deg.semitone}
                  className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 px-3 py-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-100">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: deg.color }}
                      />
                      {deg.label}
                      <span className="font-normal text-[11px] text-zinc-500">
                        {deg.feelings[0]}
                      </span>
                    </span>
                    <span className="tabular-nums text-zinc-300">
                      {pct !== null ? `${pct}%` : "—"}
                      <span className="ml-1 text-[10px] text-zinc-600">
                        ({rec.attempts})
                      </span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${pct ?? 0}%`,
                        backgroundColor: deg.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Path Mastery Flames Table */}
      <section className="rounded-3xl border border-zinc-800/90 bg-zinc-900/50 p-5 space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          The Path Mastery Flames
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {PATH_PRESETS.map((preset) => {
            const degFlames = state.levelMastery[`degrees:${preset.id}`] ?? 0;
            const melFlames = state.levelMastery[`melodies:${preset.id}`] ?? 0;
            const voiFlames = state.levelMastery[`voice:${preset.id}`] ?? 0;
            const best = Math.max(degFlames, melFlames, voiFlames) as
              | 0
              | 1
              | 2
              | 3;
            return (
              <div
                key={preset.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/70 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-zinc-200">
                    {preset.name}
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    {preset.degrees.map((d) => (
                      <span
                        key={d}
                        className="text-[10px] font-medium"
                        style={{ color: SCALE_DEGREES_BY_SEMITONE[d].color }}
                      >
                        {SCALE_DEGREES_BY_SEMITONE[d].label}
                      </span>
                    ))}
                  </div>
                </div>
                <FlameBadge flames={best} />
              </div>
            );
          })}
        </div>
      </section>

      {/* Recent Sessions */}
      {state.recentSessions.length > 0 && (
        <section className="rounded-3xl border border-zinc-800/90 bg-zinc-900/50 p-5 space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Recent Sessions
          </h3>
          <div className="space-y-1.5">
            {state.recentSessions.slice(0, 8).map((sess) => (
              <div
                key={sess.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800/70 bg-zinc-950/70 px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-zinc-200">
                    <span className="capitalize text-indigo-300">
                      {sess.mode}
                    </span>{" "}
                    · {sess.presetName}
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {sess.correct}/{sess.total} correct ·{" "}
                    {new Date(sess.createdAt).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    })}
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="font-semibold text-emerald-300 tabular-nums">
                    {sess.accuracy}%
                  </span>
                  <FlameBadge flames={sess.flamesEarned} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
