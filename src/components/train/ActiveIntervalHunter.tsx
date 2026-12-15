import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Dices,
  Headphones,
  Minus,
  Plus,
  RotateCcw,
  Volume2,
} from "lucide-react";
import { signalPracticeActivity } from "../../hooks/useFeatureTracking";
import {
  INTERVAL_HUNT_MISSIONS,
  computeMissionProgress,
  playCommuteGuitarSequence,
} from "../../utils/commuteDrills";

interface ActiveIntervalHunterProps {
  globalMasterVolume: number;
  missionsCompleted: number;
  onMissionComplete: (missionTitle: string) => void;
}

export function ActiveIntervalHunter({
  globalMasterVolume,
  missionsCompleted,
  onMissionComplete,
}: ActiveIntervalHunterProps) {
  const [missionIdx, setMissionIdx] = useState(0);
  const [tallies, setTallies] = useState<Record<string, number>>({});
  const [claimedMissionKey, setClaimedMissionKey] = useState<string | null>(
    null,
  );

  const mission =
    INTERVAL_HUNT_MISSIONS[missionIdx % INTERVAL_HUNT_MISSIONS.length] ??
    INTERVAL_HUNT_MISSIONS[0];

  const progress = useMemo(
    () => computeMissionProgress(mission, tallies),
    [mission, tallies],
  );

  const switchMission = (nextIdx: number) => {
    setMissionIdx(nextIdx);
    setTallies({});
    setClaimedMissionKey(null);
  };

  const handleRollMission = () => {
    const next = (missionIdx + 1) % INTERVAL_HUNT_MISSIONS.length;
    switchMission(next);
  };

  const handleIncrement = (targetId: string) => {
    signalPracticeActivity("train");
    setTallies((prev) => ({
      ...prev,
      [targetId]: (prev[targetId] ?? 0) + 1,
    }));
  };

  const handleDecrement = (targetId: string) => {
    setTallies((prev) => ({
      ...prev,
      [targetId]: Math.max(0, (prev[targetId] ?? 0) - 1),
    }));
  };

  const handlePlayEarRef = (semitone: number) => {
    signalPracticeActivity("train");
    // Play Open A2 (MIDI 45) -> target interval -> back to A2 softly for mid-commute ear refresh
    const rootMidi = 45;
    playCommuteGuitarSequence([rootMidi, rootMidi + semitone, rootMidi], {
      volume: Math.min(0.75, globalMasterVolume),
      stepSec: 0.36,
      highGain: true,
    });
  };

  const handleClaimAndNext = () => {
    const key = `${mission.id}-${missionsCompleted}`;
    if (claimedMissionKey !== key) {
      setClaimedMissionKey(key);
      onMissionComplete(mission.title);
    }
    handleRollMission();
  };

  return (
    <div className="space-y-4">
      {/* Header & Mission Picker */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/85 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Headphones
                className="h-4 w-4 text-amber-400 shrink-0"
                aria-hidden="true"
              />
              <h2 className="text-sm font-bold text-zinc-100">
                Active Interval Hunter
              </h2>
              <span className="rounded-full border border-zinc-800 bg-zinc-950 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                {missionsCompleted} cleared
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Put on your own metal playlist and tap{" "}
              <span className="font-semibold text-zinc-200">+1</span> every time
              your ear catches these intervals in the wild.
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTallies({})}
              title="Reset current tallies"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleRollMission}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 touch-manipulation"
            >
              <Dices className="h-3.5 w-3.5" aria-hidden="true" />
              Next Mission
            </button>
          </div>
        </div>

        {/* Mission Selector Strip */}
        <div className="flex flex-wrap gap-1.5">
          {INTERVAL_HUNT_MISSIONS.map((m, idx) => {
            const active = idx === missionIdx;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                onClick={() => switchMission(idx)}
                className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors touch-manipulation ${
                  active
                    ? "border-amber-400/70 bg-amber-400/15 text-amber-100"
                    : "border-zinc-800 bg-zinc-950/80 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                }`}
              >
                {m.title}
              </button>
            );
          })}
        </div>

        {/* Active Mission Banner + Progress Bar */}
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/90 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-zinc-200">
              {mission.subtitle}
            </p>
            <span className="font-mono text-xs font-bold text-amber-300 tabular-nums shrink-0">
              {progress.pct}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                progress.isComplete ? "bg-emerald-400" : "bg-amber-400"
              }`}
              style={{ width: `${progress.pct}%` }}
            />
          </div>
        </div>
      </div>

      {/* One-Thumb Target Tally Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {mission.targets.map((target) => {
          const count = tallies[target.id] ?? 0;
          const met = count >= target.goalCount;
          const pct = Math.min(100, Math.round((count / target.goalCount) * 100));

          return (
            <div
              key={target.id}
              className={`rounded-2xl border p-4 transition-colors ${
                met
                  ? "border-emerald-400/60 bg-emerald-500/[0.08]"
                  : "border-zinc-800 bg-zinc-900/80"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${target.bucketColorClass}`}
                    >
                      {target.bucketLabel}
                    </span>
                    {met && (
                      <CheckCircle2
                        className="h-4 w-4 text-emerald-400 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <h3 className="text-sm font-bold text-zinc-100">
                    {target.label}
                  </h3>
                  <p className="text-xs text-zinc-400">{target.cue}</p>
                  <p className="text-[11px] text-zinc-500">
                    Ref: <span className="text-zinc-300">{target.songRef}</span>
                  </p>
                </div>

                {/* Quiet Ear Reference Preview */}
                <button
                  type="button"
                  onClick={() => handlePlayEarRef(target.semitone)}
                  title={`Hear ${target.label} over Open A`}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-zinc-700/80 bg-zinc-950 px-2.5 text-[11px] font-semibold text-zinc-200 hover:border-amber-400/60 hover:text-amber-200 touch-manipulation"
                >
                  <Volume2 className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  <span>Ref</span>
                </button>
              </div>

              {/* Progress + One-Thumb +1 Pad */}
              <div className="mt-3.5 space-y-2.5">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${
                      met ? "bg-emerald-400" : "bg-amber-400"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={count === 0}
                    onClick={() => handleDecrement(target.id)}
                    aria-label={`Remove 1 ${target.label}`}
                    className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100 disabled:opacity-35 touch-manipulation"
                  >
                    <Minus className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleIncrement(target.id)}
                    className={`flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border text-sm font-bold transition-all active:scale-[0.98] touch-manipulation ${
                      met
                        ? "border-emerald-400/70 bg-emerald-400/20 text-emerald-100 hover:bg-emerald-400/25"
                        : "border-amber-400/60 bg-amber-400/15 text-amber-100 hover:bg-amber-400/25"
                    }`}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Spotted!</span>
                    <span className="ml-1 rounded-lg bg-zinc-950/70 px-2 py-0.5 font-mono text-xs tabular-nums">
                      {count} / {target.goalCount}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Mission Complete Banner */}
      {progress.isComplete && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/60 bg-emerald-500/15 p-4 animate-slide-up">
          <div className="flex items-center gap-2.5">
            <CheckCircle2
              className="h-5 w-5 text-emerald-300 shrink-0"
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-bold text-emerald-100">
                Mission Cleared — {mission.title}!
              </p>
              <p className="text-xs text-emerald-200/80">
                Your metal ear radar just leveled up without touching a guitar.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClaimAndNext}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-400 px-4 text-xs font-bold text-zinc-950 hover:bg-emerald-300 touch-manipulation"
          >
            Log &amp; Next Mission
          </button>
        </div>
      )}
    </div>
  );
}
