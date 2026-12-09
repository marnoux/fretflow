import { useMemo, useState } from "react";
import { RotateCcw, Sparkles, Target } from "lucide-react";
import type {
  FretCount,
  PitchClass,
  TuningConfig,
} from "../../types/scalePlayer";
import type { NoteTrainerPersistedState } from "../../types/noteTrainer";
import {
  FLAT_NAMES,
  SHARP_NAMES,
  midiToNoteWithOctave,
} from "../../utils/tunings";
import {
  computeFlamesForRecord,
  getGuitarStringNumber,
  getRecordAccuracy,
} from "../../utils/noteTrainerLogic";
import { FlameBadge } from "./FlameBadge";
import { NoteTrainerFretboard } from "./NoteTrainerFretboard";

const ALL_PITCH_CLASSES: readonly PitchClass[] = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
];

interface NoteTrainerMasteryViewProps {
  noteTrainerState: NoteTrainerPersistedState;
  tuning: TuningConfig;
  leftHanded: boolean;
  showNeckInlays: boolean;
  onPlayFretMidi: (midi: number) => void;
  onDrillWeakSpots: (targetMode: "blind" | "mic") => void;
  onResetStats: () => void;
}

export function NoteTrainerMasteryView({
  noteTrainerState,
  tuning,
  leftHanded,
  showNeckInlays,
  onPlayFretMidi,
  onDrillWeakSpots,
  onResetStats,
}: NoteTrainerMasteryViewProps) {
  const [heatmapFrets, setHeatmapFrets] = useState<FretCount>(12);
  const [preferFlats, setPreferFlats] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const overallAccuracy = useMemo(() => {
    if (noteTrainerState.totalAttempts === 0) return null;
    return Math.round(
      (noteTrainerState.totalHits / noteTrainerState.totalAttempts) * 100,
    );
  }, [noteTrainerState.totalAttempts, noteTrainerState.totalHits]);

  const stringRows = useMemo(() => {
    const total = tuning.midiNotes.length;
    return tuning.midiNotes
      .map((openMidi, idx) => {
        const rec = noteTrainerState.byStringMidi[String(openMidi)];
        const acc = getRecordAccuracy(rec);
        const flames = computeFlamesForRecord(rec);
        return {
          stringIndex: idx,
          guitarNumber: getGuitarStringNumber(idx, total),
          openMidi,
          label: midiToNoteWithOctave(openMidi, false),
          attempts: rec?.attempts ?? 0,
          correct: rec?.correct ?? 0,
          accuracyPct: rec && rec.attempts > 0 ? Math.round(acc * 100) : null,
          avgResponseMs: rec?.avgResponseMs ?? null,
          flames,
        };
      })
      .reverse(); // High string (Str 1) -> Low string (Str N)
  }, [noteTrainerState.byStringMidi, tuning.midiNotes]);

  const noteCards = useMemo(() => {
    return ALL_PITCH_CLASSES.map((pc) => {
      const rec = noteTrainerState.byPitchClass[pc];
      const acc = getRecordAccuracy(rec);
      const flames = computeFlamesForRecord(rec);
      return {
        pc,
        label: preferFlats ? FLAT_NAMES[pc] : SHARP_NAMES[pc],
        attempts: rec?.attempts ?? 0,
        accuracyPct: rec && rec.attempts > 0 ? Math.round(acc * 100) : null,
        avgResponseMs: rec?.avgResponseMs ?? null,
        flames,
      };
    });
  }, [noteTrainerState.byPitchClass, preferFlats]);

  return (
    <div className="space-y-5">
      {/* KPI Overview + Weak-Spot Action */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/75 p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            Accuracy
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-300">
            {overallAccuracy !== null ? `${overallAccuracy}%` : "—"}
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            {noteTrainerState.totalHits} / {noteTrainerState.totalAttempts} hits
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/75 p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            Best Streak
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-amber-300">
            {noteTrainerState.bestStreak}
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            Consecutive clean notes
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/75 p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            Sessions
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-sky-300">
            {noteTrainerState.sessionsCompleted}
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            Drills logged
          </p>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
            <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
            Drill Weak Spots
          </div>
          <div className="mt-2 flex gap-1.5">
            <button
              type="button"
              onClick={() => onDrillWeakSpots("blind")}
              className="flex-1 rounded-xl bg-emerald-500/20 border border-emerald-400/40 px-2 py-1.5 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/30 transition-colors"
            >
              Blind
            </button>
            <button
              type="button"
              onClick={() => onDrillWeakSpots("mic")}
              className="flex-1 rounded-xl bg-violet-500/20 border border-violet-400/40 px-2 py-1.5 text-[11px] font-semibold text-violet-100 hover:bg-violet-500/30 transition-colors"
            >
              Guitar Mic
            </button>
          </div>
        </div>
      </div>

      {/* Fretboard Mastery Heatmap */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Neck Mastery Heatmap
            </h2>
            <p className="text-xs text-zinc-400">
              Click any fret to hear it · Colors reflect accuracy per string &amp;
              note in your active tuning
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-900 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setPreferFlats(false)}
                className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                  !preferFlats
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                ♯ Sharps
              </button>
              <button
                type="button"
                onClick={() => setPreferFlats(true)}
                className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                  preferFlats
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                ♭ Flats
              </button>
            </div>

            <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-900 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setHeatmapFrets(12)}
                className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                  heatmapFrets === 12
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                12 frets
              </button>
              <button
                type="button"
                onClick={() => setHeatmapFrets(24)}
                className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                  heatmapFrets === 24
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                24 frets
              </button>
            </div>
          </div>
        </div>

        <NoteTrainerFretboard
          tuning={tuning}
          leftHanded={leftHanded}
          showNeckInlays={showNeckInlays}
          fretCount={heatmapFrets}
          minFret={0}
          maxFret={heatmapFrets}
          variant="heatmap"
          enabledStringIndices={tuning.midiNotes.map((_, i) => i)}
          activePrompt={null}
          byCell={noteTrainerState.byCell}
          preferFlats={preferFlats}
          onFretClick={(_strIdx, _fret, midi) => onPlayFretMidi(midi)}
        />

        <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-400 px-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-zinc-700 bg-zinc-900" />
            Not practiced
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-rose-400 bg-rose-500/25" />
            Needs work (&lt;65%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-amber-400 bg-amber-400/25" />
            Building (65–79%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-emerald-400 bg-emerald-400/25" />
            Solid (80%+)
          </span>
        </div>
      </div>

      {/* Per-String & Per-Note Mastery Grids */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Per-String Mastery */}
        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/70 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
              Mastery by String
            </h3>
            <span className="text-[11px] text-zinc-500">
              Active tuning ({tuning.stringCount}-str)
            </span>
          </div>
          <div className="space-y-2">
            {stringRows.map((row) => (
              <div
                key={`str-stat-${row.stringIndex}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/75 px-3 py-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-900 border border-zinc-800 text-xs font-bold text-zinc-200">
                    {row.guitarNumber}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-zinc-100">
                      String {row.guitarNumber} · {row.label}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      {row.attempts > 0
                        ? `${row.correct}/${row.attempts} hits${
                            row.avgResponseMs
                              ? ` · ${(row.avgResponseMs / 1000).toFixed(1)}s avg`
                              : ""
                          }`
                        : "Not drilled yet"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="text-xs font-semibold tabular-nums text-zinc-300">
                    {row.accuracyPct !== null ? `${row.accuracyPct}%` : "—"}
                  </span>
                  <FlameBadge flames={row.flames} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Per-Note Mastery */}
        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/70 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
              Mastery by Note
            </h3>
            <span className="text-[11px] text-zinc-500">All 12 pitch classes</span>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {noteCards.map((item) => (
              <div
                key={`pc-stat-${item.pc}`}
                className="flex flex-col items-center justify-between rounded-xl border border-zinc-800/80 bg-zinc-950/75 p-2.5 text-center"
              >
                <span className="text-base font-bold text-zinc-100">
                  {item.label}
                </span>
                <span className="mt-0.5 text-[11px] font-semibold tabular-nums text-zinc-400">
                  {item.accuracyPct !== null ? `${item.accuracyPct}%` : "—"}
                </span>
                <div className="mt-1.5">
                  <FlameBadge flames={item.flames} size="sm" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Sessions + Reset */}
      <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-sky-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
              Recent Note Drills
            </h3>
          </div>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-400 hover:border-rose-500/40 hover:text-rose-300 transition-colors"
            >
              <RotateCcw className="h-3 w-3" />
              Reset Note Mastery
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-rose-300">Clear all note stats?</span>
              <button
                type="button"
                onClick={() => {
                  onResetStats();
                  setConfirmReset(false);
                }}
                className="rounded-lg bg-rose-500/20 border border-rose-400/50 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/30"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-lg border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        {noteTrainerState.recentSessions.length === 0 ? (
          <p className="text-xs text-zinc-500">
            Complete a Blind Recall or Guitar Mic drill and click &ldquo;Save
            Session&rdquo; to track your progress over time.
          </p>
        ) : (
          <div className="divide-y divide-zinc-800/70">
            {noteTrainerState.recentSessions.slice(0, 8).map((sess) => (
              <div
                key={sess.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="rounded-md border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-200">
                    {sess.mode === "mic"
                      ? "Guitar Mic"
                      : sess.mode === "blind"
                        ? "Blind"
                        : "Guided"}
                  </span>
                  <span className="font-medium text-zinc-200">
                    {sess.tuningLabel} · Frets {sess.fretRange}
                  </span>
                  {sess.bpm && (
                    <span className="text-zinc-500">{sess.bpm} BPM</span>
                  )}
                </div>
                <div className="flex items-center gap-3 text-zinc-400 tabular-nums">
                  <span className="font-semibold text-emerald-300">
                    {sess.accuracy}% ({sess.correct}/{sess.total})
                  </span>
                  <span>
                    {Math.max(1, Math.round(sess.durationSeconds / 60))}m
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
