import { useCallback, useEffect, useState } from "react";
import { Ear, Guitar, Orbit, TrainFront } from "lucide-react";
import type { PitchClass } from "../../types/scalePlayer";
import { EarTrainerView } from "./EarTrainerView";
import { NoteTrainerView } from "./NoteTrainerView";
import { CircleOfFifthsTrainerView } from "./CircleOfFifthsTrainerView";
import { CommuteWorkspaceView } from "./CommuteWorkspaceView";

export type TrainToolId = "ear" | "notes" | "circle" | "commute";

interface TrainWorkspaceViewProps {
  isActive: boolean;
  disableShortcuts: boolean;
  globalMasterVolume: number;
  noteHuntLaunchRequest?: { targetPc: PitchClass; nonce: number } | null;
  onAudioActiveChange?: (active: boolean) => void;
  onLogTrainingSession?: (payload: {
    section: string;
    durationSeconds: number;
    cleanBpm?: number | null;
    note?: string;
  }) => void;
}

export function TrainWorkspaceView({
  isActive,
  disableShortcuts,
  globalMasterVolume,
  noteHuntLaunchRequest = null,
  onAudioActiveChange,
  onLogTrainingSession,
}: TrainWorkspaceViewProps) {
  const [activeTool, setActiveTool] = useState<TrainToolId>("ear");
  const [earAudioActive, setEarAudioActive] = useState(false);
  const [noteAudioActive, setNoteAudioActive] = useState(false);
  const [circleAudioActive, setCircleAudioActive] = useState(false);
  const [commuteAudioActive, setCommuteAudioActive] = useState(false);

  // Switch directly to Note Trainer when launched from a 60s Note Hunt constraint
  useEffect(() => {
    if (noteHuntLaunchRequest) {
      setActiveTool("notes");
    }
  }, [noteHuntLaunchRequest]);

  useEffect(() => {
    onAudioActiveChange?.(
      isActive &&
        (earAudioActive ||
          noteAudioActive ||
          circleAudioActive ||
          commuteAudioActive),
    );
  }, [
    isActive,
    earAudioActive,
    noteAudioActive,
    circleAudioActive,
    commuteAudioActive,
    onAudioActiveChange,
  ]);

  const handleLogEar = useCallback(
    (payload: { section: string; durationSeconds: number; note?: string }) => {
      onLogTrainingSession?.({
        section: payload.section,
        durationSeconds: payload.durationSeconds,
        cleanBpm: null,
        note: payload.note,
      });
    },
    [onLogTrainingSession],
  );

  const handleLogNotes = useCallback(
    (payload: {
      section: string;
      durationSeconds: number;
      cleanBpm: number | null;
      note?: string;
    }) => {
      onLogTrainingSession?.(payload);
    },
    [onLogTrainingSession],
  );

  return (
    <div className="space-y-4">
      {/* Unified Train Tool Switcher: Ear Trainer | Note Trainer | Circle of 5ths | Commute */}
      <div className="flex justify-center">
        <nav
          aria-label="Training tools"
          className="inline-flex max-w-full items-center gap-1 rounded-2xl border border-zinc-800/90 bg-zinc-900/90 p-1 shadow-sm"
        >
          <button
            id="train-tool-ear"
            type="button"
            onClick={() => setActiveTool("ear")}
            aria-pressed={activeTool === "ear"}
            className={`inline-flex h-9 items-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-4 text-xs font-semibold transition-all touch-manipulation ${
              activeTool === "ear"
                ? "bg-zinc-800 text-indigo-300 shadow-sm"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            <Ear className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="sm:hidden">Ear</span>
            <span className="hidden sm:inline">Ear Trainer</span>
          </button>
          <button
            id="train-tool-notes"
            type="button"
            onClick={() => setActiveTool("notes")}
            aria-pressed={activeTool === "notes"}
            className={`inline-flex h-9 items-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-4 text-xs font-semibold transition-all touch-manipulation ${
              activeTool === "notes"
                ? "bg-zinc-800 text-sky-300 shadow-sm"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            <Guitar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="sm:hidden">Notes</span>
            <span className="hidden sm:inline">Note Trainer</span>
          </button>
          <button
            id="train-tool-circle"
            type="button"
            onClick={() => setActiveTool("circle")}
            aria-pressed={activeTool === "circle"}
            className={`inline-flex h-9 items-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-4 text-xs font-semibold transition-all touch-manipulation ${
              activeTool === "circle"
                ? "bg-zinc-800 text-cyan-300 shadow-sm"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            <Orbit className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="sm:hidden">5ths</span>
            <span className="hidden sm:inline">Circle of 5ths</span>
          </button>
          <button
            id="train-tool-commute"
            type="button"
            onClick={() => setActiveTool("commute")}
            aria-pressed={activeTool === "commute"}
            className={`inline-flex h-9 items-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-4 text-xs font-semibold transition-all touch-manipulation ${
              activeTool === "commute"
                ? "bg-zinc-800 text-amber-300 shadow-sm"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            <TrainFront className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Commute</span>
          </button>
        </nav>
      </div>

      {activeTool === "ear" ? (
        <EarTrainerView
          isActive={isActive && activeTool === "ear"}
          disableShortcuts={disableShortcuts}
          globalMasterVolume={globalMasterVolume}
          onAudioActiveChange={setEarAudioActive}
          onLogEarTrainingSession={handleLogEar}
        />
      ) : activeTool === "notes" ? (
        <NoteTrainerView
          isActive={isActive && activeTool === "notes"}
          disableShortcuts={disableShortcuts}
          globalMasterVolume={globalMasterVolume}
          initialHuntRequest={noteHuntLaunchRequest}
          onAudioActiveChange={setNoteAudioActive}
          onLogNoteTrainingSession={handleLogNotes}
        />
      ) : activeTool === "circle" ? (
        <CircleOfFifthsTrainerView
          isActive={isActive && activeTool === "circle"}
          disableShortcuts={disableShortcuts}
          globalMasterVolume={globalMasterVolume}
          onAudioActiveChange={setCircleAudioActive}
          onLogTrainingSession={onLogTrainingSession}
        />
      ) : (
        <CommuteWorkspaceView
          isActive={isActive && activeTool === "commute"}
          globalMasterVolume={globalMasterVolume}
          onAudioActiveChange={setCommuteAudioActive}
          onLogTrainingSession={onLogTrainingSession}
        />
      )}
    </div>
  );
}
