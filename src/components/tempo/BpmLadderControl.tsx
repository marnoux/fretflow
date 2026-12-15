import { useEffect, useState } from "react";
import { Check, Flame, Minus, RotateCcw, Sparkles, Zap } from "lucide-react";
import type {
  LadderEvent,
  SpeedBurstConfig,
  SpeedBurstLiveStatus,
} from "../../types/practice";
import { usePractice } from "../../context/PracticeContext";

interface BpmLadderControlProps {
  bpm: number;
  cleanStreak: number;
  repsRequired: number;
  stepSize: number;
  highestCleanBpm: number | null;
  lastEvent: LadderEvent | null;
  isTempoPlaying: boolean;
  burstConfig: SpeedBurstConfig;
  burstStatus: SpeedBurstLiveStatus;
  onClean: () => void;
  onMiss: () => void;
  onResetSession: () => void;
  onUpdateBurstConfig: (patch: Partial<SpeedBurstConfig>) => void;
  onToggleTempoPlay: () => void;
}

export function BpmLadderControl({
  bpm,
  cleanStreak,
  repsRequired,
  stepSize,
  highestCleanBpm,
  lastEvent,
  isTempoPlaying,
  burstConfig,
  burstStatus,
  onClean,
  onMiss,
  onResetSession,
  onUpdateBurstConfig,
  onToggleTempoPlay,
}: BpmLadderControlProps) {
  const { trackFeatureUse } = usePractice();
  const [celebrating, setCelebrating] = useState(false);
  const [activeTab, setActiveTab] = useState<"ladder" | "burst">("ladder");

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

  const burstBpmPreview = Math.min(240, bpm + burstConfig.burstDeltaBpm);
  const isBurstFiring =
    isTempoPlaying && burstConfig.enabled && burstStatus.phase === "burst";

  return (
    <section
      aria-label="BPM ladder and speed-burst trainer"
      className={`rounded-2xl border bg-zinc-900 p-4 sm:p-5 transition-colors duration-300 ${
        isBurstFiring
          ? "border-rose-400/75 bg-rose-500/[0.07]"
          : celebrating
            ? "border-amber-400/70 bg-amber-400/[0.06] animate-ladder-pop"
            : "border-zinc-800"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Mode Switcher: BPM Ladder | Speed Burst (+25 BPM) */}
        <div
          role="group"
          aria-label="Speed training mode"
          className="inline-flex rounded-xl border border-zinc-800 bg-zinc-950 p-0.5"
        >
          <button
            id="btn-speed-tab-ladder"
            type="button"
            onClick={() => {
              setActiveTab("ladder");
              trackFeatureUse("practice.bpm_ladder");
              if (burstConfig.enabled) {
                onUpdateBurstConfig({ enabled: false });
              }
            }}
            aria-pressed={activeTab === "ladder"}
            className={`inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
              activeTab === "ladder"
                ? "bg-zinc-800 text-teal-200"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            BPM Ladder (±{stepSize})
          </button>
          <button
            id="btn-speed-tab-burst"
            type="button"
            onClick={() => {
              setActiveTab("burst");
              trackFeatureUse("practice.speed_burst");
              if (!burstConfig.enabled) {
                onUpdateBurstConfig({ enabled: true });
              }
            }}
            aria-pressed={activeTab === "burst"}
            className={`inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
              activeTab === "burst"
                ? "bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/45"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Zap className="h-3 w-3" aria-hidden="true" />
            Speed Burst (+{burstConfig.burstDeltaBpm})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {activeTab === "ladder" ? (
            <>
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
            </>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-200 tabular-nums">
              <Flame className="h-3 w-3" aria-hidden="true" />
              {bpm} → {burstBpmPreview} BPM
            </span>
          )}
        </div>
      </div>

      {activeTab === "burst" ? (
        <div className="mt-3.5 space-y-3">
          {/* Bar cycle visual timeline */}
          <div className="flex items-center gap-1.5">
            {Array.from({ length: burstConfig.baseBars }).map((_, i) => {
              const active =
                isTempoPlaying &&
                burstStatus.phase === "base" &&
                burstStatus.barInPhase === i + 1;
              return (
                <div
                  key={`base-${i}`}
                  className={`flex h-8 flex-1 items-center justify-center rounded-lg border text-[11px] font-semibold transition-all ${
                    active
                      ? "border-teal-400/70 bg-teal-400/20 text-teal-100"
                      : "border-zinc-800 bg-zinc-950 text-zinc-500"
                  }`}
                >
                  Base {i + 1}
                </div>
              );
            })}
            {Array.from({ length: burstConfig.burstBars }).map((_, i) => {
              const active =
                isTempoPlaying &&
                burstStatus.phase === "burst" &&
                burstStatus.barInPhase === i + 1;
              return (
                <div
                  key={`burst-${i}`}
                  className={`flex h-8 flex-1 items-center justify-center rounded-lg border text-[11px] font-bold transition-all ${
                    active
                      ? "border-rose-400 bg-rose-500/30 text-white shadow-[0_0_14px_rgba(244,63,94,0.45)]"
                      : "border-rose-500/35 bg-rose-500/10 text-rose-300"
                  }`}
                >
                  BURST +{burstConfig.burstDeltaBpm}
                </div>
              );
            })}
          </div>

          <p className="text-xs text-zinc-400">
            Plays{" "}
            <strong className="text-zinc-200">
              {burstConfig.baseBars} {burstConfig.baseBars === 1 ? "bar" : "bars"}
            </strong>{" "}
            at {bpm} BPM, rockets to{" "}
            <strong className="text-rose-300">{burstBpmPreview} BPM</strong> for{" "}
            <strong className="text-zinc-200">
              {burstConfig.burstBars} {burstConfig.burstBars === 1 ? "bar" : "bars"}
            </strong>
            , then drops right back down.
            {burstStatus.cyclesCompleted > 0 && (
              <span className="ml-1.5 text-amber-300 font-semibold">
                ({burstStatus.cyclesCompleted} bursts nailed)
              </span>
            )}
          </p>

          {/* Quick Burst Controls */}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500 mb-1">
                Burst Jump
              </span>
              <div className="grid grid-cols-3 gap-1">
                {[15, 25, 35].map((delta) => (
                  <button
                    key={delta}
                    type="button"
                    onClick={() => onUpdateBurstConfig({ burstDeltaBpm: delta })}
                    aria-pressed={burstConfig.burstDeltaBpm === delta}
                    className={`h-8 rounded-lg border font-mono text-[11px] font-semibold ${
                      burstConfig.burstDeltaBpm === delta
                        ? "border-rose-400/60 bg-rose-500/20 text-rose-200"
                        : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    +{delta}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500 mb-1">
                Base Bars
              </span>
              <div className="grid grid-cols-3 gap-1">
                {[1, 2, 4].map((bars) => (
                  <button
                    key={bars}
                    type="button"
                    onClick={() => onUpdateBurstConfig({ baseBars: bars })}
                    aria-pressed={burstConfig.baseBars === bars}
                    className={`h-8 rounded-lg border font-mono text-[11px] font-semibold ${
                      burstConfig.baseBars === bars
                        ? "border-teal-400/60 bg-teal-400/15 text-teal-200"
                        : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {bars}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500 mb-1">
                Burst Bars
              </span>
              <div className="grid grid-cols-2 gap-1">
                {[1, 2].map((bars) => (
                  <button
                    key={bars}
                    type="button"
                    onClick={() => onUpdateBurstConfig({ burstBars: bars })}
                    aria-pressed={burstConfig.burstBars === bars}
                    className={`h-8 rounded-lg border font-mono text-[11px] font-semibold ${
                      burstConfig.burstBars === bars
                        ? "border-rose-400/60 bg-rose-500/20 text-rose-200"
                        : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {bars}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {!isTempoPlaying && (
            <button
              id="btn-start-speed-burst"
              type="button"
              onClick={onToggleTempoPlay}
              className="w-full inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-rose-500 px-4 py-2.5 text-xs font-bold text-white hover:bg-rose-400 active:scale-[0.98] transition-all touch-manipulation"
            >
              <Zap className="h-4 w-4" aria-hidden="true" />
              Launch Speed-Burst Loop ({bpm} → {burstBpmPreview} BPM)
            </button>
          )}
        </div>
      ) : (
        <>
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
        </>
      )}
    </section>
  );
}
