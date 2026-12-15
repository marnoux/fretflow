import { useCallback, useEffect, useState } from "react";
import {
  Drum,
  EyeOff,
  Hand,
  Headphones,
  TrainFront,
  WifiOff,
} from "lucide-react";
import { usePractice } from "../../context/PracticeContext";
import { useActiveFeatureDwell } from "../../hooks/useFeatureTracking";
import type { FeatureId } from "../../types/featureUsage";
import { createDefaultCommuteState } from "../../utils/earTrainerDefaults";
import { ActiveIntervalHunter } from "./ActiveIntervalHunter";
import { ClosedEyeVizGuide } from "./ClosedEyeVizGuide";
import { RhythmTapPad } from "./RhythmTapPad";
import { FingerShapeTapper } from "./FingerShapeTapper";

export type CommuteToolId = "hunter" | "viz" | "rhythm" | "fingers";

const COMMUTE_FEATURE: Record<CommuteToolId, FeatureId> = {
  hunter: "train.commute_hunter",
  viz: "train.commute_viz",
  rhythm: "train.commute_rhythm",
  fingers: "train.commute_fingers",
};

interface CommuteWorkspaceViewProps {
  isActive: boolean;
  globalMasterVolume: number;
  onAudioActiveChange?: (active: boolean) => void;
  onLogTrainingSession?: (payload: {
    section: string;
    durationSeconds: number;
    cleanBpm?: number | null;
    note?: string;
  }) => void;
}

const COMMUTE_TOOLS: readonly {
  id: CommuteToolId;
  label: string;
  shortLabel: string;
  desc: string;
  icon: typeof Headphones;
  activeClass: string;
}[] = [
  {
    id: "hunter",
    label: "Interval Hunter",
    shortLabel: "Hunter",
    desc: "Spot intervals in playlists",
    icon: Headphones,
    activeClass: "border-amber-400/70 bg-amber-500/15 text-amber-100",
  },
  {
    id: "viz",
    label: "Closed-Eye Viz",
    shortLabel: "Viz Guide",
    desc: "2m spoken 7-str sprints",
    icon: EyeOff,
    activeClass: "border-indigo-400/70 bg-indigo-500/15 text-indigo-100",
  },
  {
    id: "rhythm",
    label: "Rhythm Pad",
    shortLabel: "Rhythm",
    desc: "Gallop & triplet tapper",
    icon: Drum,
    activeClass: "border-emerald-400/70 bg-emerald-500/15 text-emerald-100",
  },
  {
    id: "fingers",
    label: "3NPS Tapper",
    shortLabel: "3NPS",
    desc: "Pinky shape drills",
    icon: Hand,
    activeClass: "border-teal-400/70 bg-teal-500/15 text-teal-100",
  },
];

export function CommuteWorkspaceView({
  isActive,
  globalMasterVolume,
  onAudioActiveChange,
  onLogTrainingSession,
}: CommuteWorkspaceViewProps) {
  const { earTrainerState, setEarTrainerState, trackFeatureUse } = usePractice();
  const [activeTool, setActiveTool] = useState<CommuteToolId>("hunter");
  const [vizAudioActive, setVizAudioActive] = useState(false);
  const [rhythmAudioActive, setRhythmAudioActive] = useState(false);

  useActiveFeatureDwell([COMMUTE_FEATURE[activeTool]], {
    active: isActive,
    keepAlive: vizAudioActive || rhythmAudioActive,
  });

  const commuteStats = earTrainerState.commute ?? createDefaultCommuteState();

  useEffect(() => {
    onAudioActiveChange?.(isActive && (vizAudioActive || rhythmAudioActive));
  }, [isActive, onAudioActiveChange, rhythmAudioActive, vizAudioActive]);

  const updateCommuteStats = useCallback(
    (
      updater: (
        prev: ReturnType<typeof createDefaultCommuteState>,
      ) => ReturnType<typeof createDefaultCommuteState>,
    ) => {
      setEarTrainerState((prev) => ({
        ...prev,
        commute: updater(prev.commute ?? createDefaultCommuteState()),
      }));
    },
    [setEarTrainerState],
  );

  const handleMissionComplete = useCallback(
    (missionTitle: string) => {
      updateCommuteStats((prev) => ({
        ...prev,
        missionsCompleted: prev.missionsCompleted + 1,
      }));
      onLogTrainingSession?.({
        section: `Commute Interval Hunt · ${missionTitle}`,
        durationSeconds: 180,
        cleanBpm: null,
        note: "Active listening mission cleared",
      });
    },
    [onLogTrainingSession, updateCommuteStats],
  );

  const handleVizSprintComplete = useCallback(
    (sprintTitle: string, durationSec: number) => {
      updateCommuteStats((prev) => ({
        ...prev,
        vizSprintsCompleted: prev.vizSprintsCompleted + 1,
      }));
      onLogTrainingSession?.({
        section: `Closed-Eye Viz · ${sprintTitle}`,
        durationSeconds: durationSec,
        cleanBpm: null,
        note: "7-string Drop A mental fretboard sprint",
      });
    },
    [onLogTrainingSession, updateCommuteStats],
  );

  const handleRhythmBest = useCallback(
    (streak: number, tightPct: number) => {
      updateCommuteStats((prev) => ({
        ...prev,
        bestRhythmLockStreak: Math.max(prev.bestRhythmLockStreak, streak),
        bestRhythmTightPct: Math.max(prev.bestRhythmTightPct, tightPct),
      }));
    },
    [updateCommuteStats],
  );

  const handleFingerRep = useCallback(
    (eqBpm: number) => {
      updateCommuteStats((prev) => ({
        ...prev,
        totalFingerTapReps: prev.totalFingerTapReps + 1,
        bestFingerTapBpm: Math.max(prev.bestFingerTapBpm, eqBpm),
      }));
    },
    [updateCommuteStats],
  );

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {/* Compact Offline Commute Header */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
            <TrainFront className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h1 className="text-sm font-bold text-zinc-100">
                Away-From-Guitar Commute Companion
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                <WifiOff className="h-2.5 w-2.5" aria-hidden="true" />
                Offline Ready
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Thumb-friendly Drop A ear, visualization, picking rhythm &amp;
              3NPS finger drills — no guitar needed.
            </p>
          </div>
        </div>

        {/* Lifetime Micro-Stats */}
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-zinc-400">
          <span className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1">
            Hunts: <strong className="text-amber-300">{commuteStats.missionsCompleted}</strong>
          </span>
          <span className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1">
            Viz: <strong className="text-indigo-300">{commuteStats.vizSprintsCompleted}</strong>
          </span>
          <span className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1">
            3NPS: <strong className="text-teal-300">{commuteStats.totalFingerTapReps}</strong>
          </span>
        </div>
      </div>

      {/* 4 Commute Tool Cards */}
      <div
        role="tablist"
        aria-label="Commute Companion drills"
        className="grid grid-cols-2 gap-2 sm:grid-cols-4"
      >
        {COMMUTE_TOOLS.map((tool) => {
          const Icon = tool.icon;
          const active = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              id={`commute-tool-${tool.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveTool(tool.id);
                trackFeatureUse(COMMUTE_FEATURE[tool.id]);
              }}
              className={`flex flex-col items-start gap-1 rounded-2xl border p-3 text-left transition-all touch-manipulation ${
                active
                  ? tool.activeClass
                  : "border-zinc-800 bg-zinc-900/75 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-900"
              }`}
            >
              <div className="flex items-center gap-1.5">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="text-xs font-bold sm:hidden">
                  {tool.shortLabel}
                </span>
                <span className="hidden text-xs font-bold sm:inline">
                  {tool.label}
                </span>
              </div>
              <span className="text-[10px] opacity-75 leading-tight">
                {tool.desc}
              </span>
            </button>
          );
        })}
      </div>

      {/* Active Commute Module */}
      {activeTool === "hunter" && (
        <ActiveIntervalHunter
          globalMasterVolume={globalMasterVolume}
          missionsCompleted={commuteStats.missionsCompleted}
          onMissionComplete={handleMissionComplete}
        />
      )}

      {activeTool === "viz" && (
        <ClosedEyeVizGuide
          isActive={isActive && activeTool === "viz"}
          globalMasterVolume={globalMasterVolume}
          vizSprintsCompleted={commuteStats.vizSprintsCompleted}
          onAudioActiveChange={setVizAudioActive}
          onSprintComplete={handleVizSprintComplete}
        />
      )}

      {activeTool === "rhythm" && (
        <RhythmTapPad
          isActive={isActive && activeTool === "rhythm"}
          globalMasterVolume={globalMasterVolume}
          bestLockStreak={commuteStats.bestRhythmLockStreak}
          bestTightPct={commuteStats.bestRhythmTightPct}
          onRecordBest={handleRhythmBest}
          onAudioActiveChange={setRhythmAudioActive}
        />
      )}

      {activeTool === "fingers" && (
        <FingerShapeTapper
          globalMasterVolume={globalMasterVolume}
          totalFingerTapReps={commuteStats.totalFingerTapReps}
          bestFingerTapBpm={commuteStats.bestFingerTapBpm}
          onRepCompleted={handleFingerRep}
        />
      )}
    </div>
  );
}
