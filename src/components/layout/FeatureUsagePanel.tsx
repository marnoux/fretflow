import { useMemo, useState } from "react";
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Check,
  Clock,
  Copy,
  Flame,
  RotateCcw,
} from "lucide-react";
import type {
  FeatureUsageState,
  FeatureUsageStatus,
  FeatureWorkspace,
} from "../../types/featureUsage";
import {
  FEATURE_CATALOG,
  WORKSPACE_LABELS,
  classifyFeatureUsage,
  computePracticeTimeSummary,
  formatFeatureUsageReportMarkdown,
  formatRelativeLastUsed,
  formatUsageDuration,
  getTrackingDaysCount,
} from "../../utils/featureUsage";

interface FeatureUsagePanelProps {
  featureUsage: FeatureUsageState;
  onReset: () => void;
}

type StatusFilter = "all" | FeatureUsageStatus;
type WorkspaceFilter = "all" | FeatureWorkspace;
type SortMode = "bloat-first" | "most-used";
type SplitRange = "7d" | "all";

const WORKSPACE_BADGE: Record<FeatureWorkspace, string> = {
  play: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
  train: "border-indigo-400/30 bg-indigo-400/10 text-indigo-300",
  practice: "border-amber-400/30 bg-amber-400/10 text-amber-300",
};

const WORKSPACE_BAR_COLOR: Record<FeatureWorkspace, string> = {
  play: "bg-emerald-400",
  train: "bg-indigo-400",
  practice: "bg-amber-400",
};

const WORKSPACE_DOT_COLOR: Record<FeatureWorkspace, string> = {
  play: "bg-emerald-400",
  train: "bg-indigo-400",
  practice: "bg-amber-400",
};

const STATUS_BADGE: Record<
  FeatureUsageStatus,
  { label: string; className: string }
> = {
  unused: {
    label: "Unused",
    className: "border-rose-400/35 bg-rose-500/10 text-rose-300",
  },
  rare: {
    label: "Rare",
    className: "border-amber-400/35 bg-amber-500/10 text-amber-300",
  },
  active: {
    label: "Active",
    className: "border-teal-400/35 bg-teal-500/10 text-teal-300",
  },
};

export function FeatureUsagePanel({
  featureUsage,
  onReset,
}: FeatureUsagePanelProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [workspaceFilter, setWorkspaceFilter] =
    useState<WorkspaceFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("bloat-first");
  const [splitRange, setSplitRange] = useState<SplitRange>("all");
  const [inspectedDayKey, setInspectedDayKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const now = useMemo(
    () =>
      new Date(
        Math.max(Date.now(), Date.parse(featureUsage.trackingStartedAt) || 0),
      ),
    [featureUsage],
  );
  const daysTracked = getTrackingDaysCount(featureUsage, now.getTime());
  const startedDate = featureUsage.trackingStartedAt.slice(0, 10);

  const practiceSummary = useMemo(
    () => computePracticeTimeSummary(featureUsage, now),
    [featureUsage, now],
  );

  const splitByWorkspace =
    splitRange === "7d"
      ? practiceSummary.byWorkspaceLast7Days
      : practiceSummary.byWorkspaceAllTime;
  const splitTotalSeconds =
    splitByWorkspace.play +
    splitByWorkspace.train +
    splitByWorkspace.practice;

  const inspectedDay = useMemo(() => {
    if (inspectedDayKey) {
      const match = practiceSummary.last14Days.find(
        (d) => d.dateKey === inspectedDayKey,
      );
      if (match) return match;
    }
    return practiceSummary.last14Days[practiceSummary.last14Days.length - 1];
  }, [inspectedDayKey, practiceSummary.last14Days]);

  const allRows = useMemo(() => {
    return FEATURE_CATALOG.map((def) => {
      const entry = featureUsage.features[def.id];
      const status = classifyFeatureUsage(entry);
      return {
        def,
        entry,
        status,
        uses: entry?.uses ?? 0,
        seconds: entry?.totalSeconds ?? 0,
        days: entry?.activeDays.length ?? 0,
        lastUsedAt: entry?.lastUsedAt,
        lastUsedLabel: formatRelativeLastUsed(entry?.lastUsedAt, now),
      };
    });
  }, [featureUsage, now]);

  const counts = useMemo(() => {
    let unused = 0;
    let rare = 0;
    let active = 0;
    let totalUses = 0;
    let maxScore = 1;

    for (const row of allRows) {
      if (row.status === "unused") unused += 1;
      else if (row.status === "rare") rare += 1;
      else active += 1;
      totalUses += row.uses;
      const score = row.seconds + row.uses * 15;
      if (score > maxScore) maxScore = score;
    }

    return {
      total: allRows.length,
      used: allRows.length - unused,
      unused,
      rare,
      active,
      totalUses,
      maxScore,
    };
  }, [allRows]);

  const visibleRows = useMemo(() => {
    const filtered = allRows.filter((row) => {
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (workspaceFilter !== "all" && row.def.workspace !== workspaceFilter) {
        return false;
      }
      return true;
    });

    const statusRank: Record<FeatureUsageStatus, number> = {
      unused: 0,
      rare: 1,
      active: 2,
    };

    return filtered.sort((a, b) => {
      if (sortMode === "bloat-first") {
        if (statusRank[a.status] !== statusRank[b.status]) {
          return statusRank[a.status] - statusRank[b.status];
        }
        if (a.days !== b.days) return a.days - b.days;
        if (a.seconds !== b.seconds) return a.seconds - b.seconds;
        if (a.uses !== b.uses) return a.uses - b.uses;
        return a.def.label.localeCompare(b.def.label);
      }

      if (b.seconds !== a.seconds) return b.seconds - a.seconds;
      if (b.uses !== a.uses) return b.uses - a.uses;
      if (b.days !== a.days) return b.days - a.days;
      return a.def.label.localeCompare(b.def.label);
    });
  }, [allRows, sortMode, statusFilter, workspaceFilter]);

  const handleCopyReport = async () => {
    const markdown = formatFeatureUsageReportMarkdown(featureUsage, new Date());
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for restricted clipboard contexts
      const textarea = document.createElement("textarea");
      textarea.value = markdown;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="space-y-4">
      {/* Deduplicated Practice Time Overview */}
      <section
        aria-label="Practice time summary"
        className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-4 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
              <Clock className="h-3.5 w-3.5 text-teal-400" aria-hidden="true" />
              <span>Practice Time</span>
            </div>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Deduplicated active wall-clock time across Play, Train &amp; Practice
            </p>
          </div>

          <div
            title={`Current streak: ${practiceSummary.currentStreakDays}d · Best streak: ${practiceSummary.bestStreakDays}d · ${practiceSummary.activeDaysCount} active day${practiceSummary.activeDaysCount === 1 ? "" : "s"}`}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium tabular-nums ${
              practiceSummary.currentStreakDays > 0
                ? "border-amber-400/35 bg-amber-500/10 text-amber-200"
                : "border-zinc-800 bg-zinc-900 text-zinc-400"
            }`}
          >
            <Flame
              className={`h-3 w-3 ${
                practiceSummary.currentStreakDays > 0
                  ? "text-amber-400"
                  : "text-zinc-500"
              }`}
              aria-hidden="true"
            />
            {practiceSummary.currentStreakDays > 0 ? (
              <span>
                {practiceSummary.currentStreakDays}d streak
                {practiceSummary.bestStreakDays >
                practiceSummary.currentStreakDays
                  ? ` · best ${practiceSummary.bestStreakDays}d`
                  : ""}
              </span>
            ) : (
              <span>
                {practiceSummary.activeDaysCount}{" "}
                {practiceSummary.activeDaysCount === 1
                  ? "active day"
                  : "active days"}
              </span>
            )}
          </div>
        </div>

        {/* 4 Practice Time KPI Tiles */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-lg border border-zinc-800/90 bg-zinc-900/70 px-3 py-2.5">
            <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
              Today
            </p>
            <p
              className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                practiceSummary.todaySeconds > 0
                  ? "text-teal-300"
                  : "text-zinc-200"
              }`}
            >
              {formatUsageDuration(practiceSummary.todaySeconds)}
            </p>
          </div>

          <div className="rounded-lg border border-zinc-800/90 bg-zinc-900/70 px-3 py-2.5">
            <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
              Last 7 Days
            </p>
            <p className="mt-1 font-mono text-sm font-semibold text-zinc-100 tabular-nums">
              {formatUsageDuration(practiceSummary.last7DaysSeconds)}
            </p>
          </div>

          <div className="rounded-lg border border-zinc-800/90 bg-zinc-900/70 px-3 py-2.5">
            <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
              Last 30 Days
            </p>
            <p className="mt-1 font-mono text-sm font-semibold text-zinc-100 tabular-nums">
              {formatUsageDuration(practiceSummary.last30DaysSeconds)}
            </p>
          </div>

          <div className="rounded-lg border border-zinc-800/90 bg-zinc-900/70 px-3 py-2.5">
            <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
              All Time
            </p>
            <p className="mt-1 font-mono text-sm font-semibold text-zinc-100 tabular-nums">
              {formatUsageDuration(practiceSummary.allTimeSeconds)}
            </p>
          </div>
        </div>

        {/* Play / Train / Practice Split Bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-zinc-400">
              Workspace Split
            </span>
            <div
              role="group"
              aria-label="Workspace split range"
              className="inline-flex rounded-lg border border-zinc-800 bg-zinc-900 p-0.5"
            >
              {(
                [
                  { id: "7d", label: "7d" },
                  { id: "all", label: "All time" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSplitRange(opt.id)}
                  aria-pressed={splitRange === opt.id}
                  className={`h-5 rounded-md px-2 text-[10px] font-medium transition-colors ${
                    splitRange === opt.id
                      ? "bg-zinc-800 text-zinc-100"
                      : "text-zinc-500 hover:text-zinc-300"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex h-2 w-full overflow-hidden rounded-full bg-zinc-800/90">
            {splitTotalSeconds > 0 &&
              (["play", "train", "practice"] as const).map((ws) => {
                const secs = splitByWorkspace[ws];
                if (secs <= 0) return null;
                const pct = (secs / splitTotalSeconds) * 100;
                return (
                  <div
                    key={ws}
                    title={`${WORKSPACE_LABELS[ws]}: ${formatUsageDuration(secs)} (${Math.round(pct)}%)`}
                    className={`h-full transition-all ${WORKSPACE_BAR_COLOR[ws]}`}
                    style={{ width: `${pct}%` }}
                  />
                );
              })}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-400 tabular-nums">
            {(["play", "train", "practice"] as const).map((ws) => {
              const secs = splitByWorkspace[ws];
              const pct =
                splitTotalSeconds > 0
                  ? Math.round((secs / splitTotalSeconds) * 100)
                  : 0;
              return (
                <span key={ws} className="inline-flex items-center gap-1.5">
                  <span
                    className={`h-2 w-2 rounded-full ${WORKSPACE_DOT_COLOR[ws]}`}
                    aria-hidden="true"
                  />
                  <span className="text-zinc-300">{WORKSPACE_LABELS[ws]}</span>
                  <span className="font-mono text-zinc-400">
                    {formatUsageDuration(secs)}
                  </span>
                  {splitTotalSeconds > 0 && (
                    <span className="text-zinc-500">({pct}%)</span>
                  )}
                </span>
              );
            })}
          </div>
        </div>

        {/* Last 14 Days Stacked Bar Chart */}
        <div className="space-y-2 border-t border-zinc-800/80 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
            <span className="font-medium text-zinc-400">Last 14 Days</span>
            {inspectedDay && (
              <span className="font-mono text-[11px] text-zinc-300 tabular-nums">
                {inspectedDay.isToday ? "Today" : inspectedDay.dateLabel}:{" "}
                <strong className="font-semibold text-zinc-100">
                  {formatUsageDuration(inspectedDay.total)}
                </strong>
                {inspectedDay.total > 0 && (
                  <span className="text-zinc-500">
                    {" "}
                    (
                    {[
                      inspectedDay.play > 0
                        ? `Play ${formatUsageDuration(inspectedDay.play)}`
                        : null,
                      inspectedDay.train > 0
                        ? `Train ${formatUsageDuration(inspectedDay.train)}`
                        : null,
                      inspectedDay.practice > 0
                        ? `Practice ${formatUsageDuration(inspectedDay.practice)}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    )
                  </span>
                )}
              </span>
            )}
          </div>

          <div
            role="list"
            aria-label="Daily practice time for the last 14 days"
            className="flex items-end gap-1 sm:gap-1.5 pt-1"
          >
            {practiceSummary.last14Days.map((day) => {
              const isSelected = inspectedDay?.dateKey === day.dateKey;
              const barHeightPct =
                day.total > 0 && practiceSummary.maxDailySecondsIn14Days > 0
                  ? Math.max(
                      10,
                      Math.round(
                        (day.total / practiceSummary.maxDailySecondsIn14Days) *
                          100,
                      ),
                    )
                  : 0;

              const tooltip = `${day.isToday ? "Today" : `${day.weekdayShort}, ${day.dateLabel}`}: ${formatUsageDuration(day.total)}`;

              return (
                <button
                  key={day.dateKey}
                  type="button"
                  role="listitem"
                  title={tooltip}
                  aria-label={tooltip}
                  onMouseEnter={() => setInspectedDayKey(day.dateKey)}
                  onFocus={() => setInspectedDayKey(day.dateKey)}
                  onClick={() => setInspectedDayKey(day.dateKey)}
                  className={`group flex min-w-0 flex-1 flex-col items-center gap-1 rounded-md py-0.5 transition-colors touch-manipulation ${
                    isSelected ? "bg-zinc-900/90" : "hover:bg-zinc-900/50"
                  }`}
                >
                  <div className="flex h-16 w-full items-end justify-center px-0.5">
                    {day.total > 0 ? (
                      <div
                        className={`flex w-full max-w-[18px] flex-col-reverse overflow-hidden rounded-t-sm transition-all ${
                          isSelected
                            ? "ring-1 ring-teal-300/70"
                            : "opacity-90 group-hover:opacity-100"
                        }`}
                        style={{ height: `${barHeightPct}%` }}
                      >
                        {day.play > 0 && (
                          <div
                            className="w-full bg-emerald-400"
                            style={{
                              height: `${(day.play / day.total) * 100}%`,
                            }}
                          />
                        )}
                        {day.train > 0 && (
                          <div
                            className="w-full bg-indigo-400"
                            style={{
                              height: `${(day.train / day.total) * 100}%`,
                            }}
                          />
                        )}
                        {day.practice > 0 && (
                          <div
                            className="w-full bg-amber-400"
                            style={{
                              height: `${(day.practice / day.total) * 100}%`,
                            }}
                          />
                        )}
                      </div>
                    ) : (
                      <div
                        className={`h-0.5 w-full max-w-[14px] rounded-full ${
                          day.isToday ? "bg-teal-500/50" : "bg-zinc-800"
                        }`}
                      />
                    )}
                  </div>
                  <span
                    className={`font-mono text-[10px] leading-none ${
                      day.isToday
                        ? "font-semibold text-teal-300"
                        : isSelected
                          ? "text-zinc-200"
                          : "text-zinc-500"
                    }`}
                  >
                    {day.dayLetter}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Feature Bloat Audit Summary Strip */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3">
          <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
            Tracking Window
          </p>
          <p className="mt-1 text-sm font-semibold text-zinc-100 tabular-nums">
            {daysTracked} {daysTracked === 1 ? "day" : "days"}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            Since {startedDate}
          </p>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3">
          <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
            Features Used
          </p>
          <p className="mt-1 text-sm font-semibold text-zinc-100 tabular-nums">
            {counts.used} / {counts.total}
          </p>
          <p className="text-[11px] text-rose-300/90 tabular-nums">
            {counts.unused} unused · {counts.rare} rare
          </p>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3">
          <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
            Feature Uses
          </p>
          <p className="mt-1 text-sm font-semibold text-zinc-100 tabular-nums">
            {counts.totalUses}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {counts.active} active tools
          </p>
        </div>
      </div>

      {/* Actions: Copy Report & Reset */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-2.5">
        <p className="text-[11px] leading-snug text-zinc-400">
          Copy a Markdown report of practice time &amp; feature usage to review
          which features to trim next.
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            id="btn-copy-usage-report"
            type="button"
            onClick={() => void handleCopyReport()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-teal-400/40 bg-teal-500/15 px-2.5 text-xs font-semibold text-teal-200 transition-colors hover:bg-teal-500/25 touch-manipulation"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy Report
              </>
            )}
          </button>

          {confirmingReset ? (
            <div className="inline-flex items-center gap-1">
              <button
                id="btn-confirm-reset-usage"
                type="button"
                onClick={() => {
                  onReset();
                  setConfirmingReset(false);
                }}
                className="inline-flex h-8 items-center rounded-lg border border-rose-400/50 bg-rose-500/20 px-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/30 touch-manipulation"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmingReset(false)}
                className="inline-flex h-8 items-center rounded-lg border border-zinc-800 bg-zinc-900 px-2 text-xs text-zinc-400 hover:text-zinc-200 touch-manipulation"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              id="btn-reset-usage"
              type="button"
              onClick={() => setConfirmingReset(true)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-200 touch-manipulation"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Filters & Sort */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: "all", label: `All (${counts.total})` },
              { id: "unused", label: `Unused (${counts.unused})` },
              { id: "rare", label: `Rare (${counts.rare})` },
              { id: "active", label: `Active (${counts.active})` },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setStatusFilter(opt.id)}
              aria-pressed={statusFilter === opt.id}
              className={`h-7 rounded-lg border px-2 text-[11px] font-medium transition-colors touch-manipulation ${
                statusFilter === opt.id
                  ? "border-zinc-600 bg-zinc-800 text-zinc-100"
                  : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <div
            role="group"
            aria-label="Filter by workspace"
            className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5"
          >
            {(["all", "play", "train", "practice"] as const).map((ws) => (
              <button
                key={ws}
                type="button"
                onClick={() => setWorkspaceFilter(ws)}
                aria-pressed={workspaceFilter === ws}
                className={`h-6 rounded-md px-2 text-[11px] font-medium transition-colors ${
                  workspaceFilter === ws
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {ws === "all" ? "All tabs" : WORKSPACE_LABELS[ws]}
              </button>
            ))}
          </div>

          <button
            id="btn-toggle-usage-sort"
            type="button"
            onClick={() =>
              setSortMode((prev) =>
                prev === "bloat-first" ? "most-used" : "bloat-first",
              )
            }
            title="Toggle sort order"
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 text-[11px] font-medium text-zinc-300 hover:border-zinc-700 hover:text-zinc-100 touch-manipulation"
          >
            {sortMode === "bloat-first" ? (
              <>
                <ArrowUpNarrowWide className="h-3 w-3 text-rose-300" />
                <span>Least used</span>
              </>
            ) : (
              <>
                <ArrowDownWideNarrow className="h-3 w-3 text-teal-300" />
                <span>Most used</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Feature List */}
      <div className="space-y-1.5">
        {visibleRows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-800 py-6 text-center text-xs text-zinc-500">
            No features match the current filter.
          </p>
        ) : (
          visibleRows.map((row) => {
            const score = row.seconds + row.uses * 15;
            const barPct =
              score > 0
                ? Math.max(
                    4,
                    Math.min(100, Math.round((score / counts.maxScore) * 100)),
                  )
                : 0;
            const badge = STATUS_BADGE[row.status];

            return (
              <div
                key={row.def.id}
                className="rounded-xl border border-zinc-800/90 bg-zinc-950/70 px-3 py-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${WORKSPACE_BADGE[row.def.workspace]}`}
                      >
                        {WORKSPACE_LABELS[row.def.workspace]}
                      </span>
                      <span className="truncate text-xs font-semibold text-zinc-100">
                        {row.def.label}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                      {row.def.description}
                    </p>
                  </div>

                  <span
                    className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                </div>

                {/* Usage bar + metrics */}
                <div className="mt-2 flex items-center gap-3">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-800/90">
                    <div
                      className={`h-full rounded-full transition-all ${
                        row.status === "active"
                          ? "bg-teal-400"
                          : row.status === "rare"
                            ? "bg-amber-400/80"
                            : "bg-zinc-700"
                      }`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5 font-mono text-[11px] text-zinc-400 tabular-nums">
                    <span title="Active time">
                      {formatUsageDuration(row.seconds)}
                    </span>
                    <span title="Distinct uses">{row.uses}×</span>
                    <span title="Distinct calendar days">{row.days}d</span>
                    <span
                      title={row.lastUsedAt ?? "Never used"}
                      className="text-zinc-500"
                    >
                      {row.lastUsedLabel}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-zinc-500">
        <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" />
        <span>
          Practice time uses one deduplicated wall-clock timer (never
          double-counting overlapping tools) and pauses automatically when the
          tab is hidden or idle for 3+ minutes unless audio, timer, or recording
          is running. Stats merge and sync across your devices via PocketBase.
        </span>
      </p>
    </div>
  );
}
