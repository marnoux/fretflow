import { MoreHorizontal, Pause, Play } from "lucide-react";
import type {
  BeatSoundMode,
  ChordVoicing,
  DiatonicChord,
  PlayTimeSignature,
  TuningConfig,
} from "../../types/scalePlayer";
import {
  getDropBarreFretForPitchClass,
  hasDropPowerBarreTuning,
} from "../../utils/dropAMetalTheory";
import { METAL_GROOVES, isMetalGrooveId } from "../../utils/metalGrooves";
import type { ResolvedProgressionSlot } from "../../hooks/useScalePlayerAudio";

interface ChordDeckProps {
  diatonicChords: DiatonicChord[];
  selectedChordDegree: number;
  activeChord: DiatonicChord;
  tuning: TuningConfig;
  isProgressionPlaying: boolean;
  isAutoMode: boolean;
  progressionSlots: ResolvedProgressionSlot[];
  activeSlotIndex: number;
  slotProgress: number;
  progressionName: string;
  voicing: ChordVoicing;
  bpm: number;
  timeSignature: PlayTimeSignature;
  beatSound: BeatSoundMode;
  isBeatPlaying: boolean;
  activeBeatInBar: number;
  showStartTip: boolean;
  onSelectChordPad: (chord: DiatonicChord) => void;
  onToggleProgression: () => void;
  onOpenProgressionDrawer: () => void;
  onToggleBeat: () => void;
  onOpenBeatPopover: () => void;
  onCycleVoicing: () => void;
  onOpenVoicingPopover: () => void;
}

function MetronomeIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M6 20L10.5 4h3L18 20H6z" />
      <path d="M12 16l4-9" />
      <circle cx="15" cy="9.5" r="1.4" fill="currentColor" />
    </svg>
  );
}

export function ChordDeck({
  diatonicChords,
  selectedChordDegree,
  tuning,
  isProgressionPlaying,
  isAutoMode,
  progressionSlots,
  activeSlotIndex,
  slotProgress,
  progressionName,
  voicing,
  bpm,
  timeSignature,
  beatSound,
  isBeatPlaying,
  activeBeatInBar,
  showStartTip,
  onSelectChordPad,
  onToggleProgression,
  onOpenProgressionDrawer,
  onToggleBeat,
  onOpenBeatPopover,
  onCycleVoicing,
  onOpenVoicingPopover,
}: ChordDeckProps) {
  const showCollapsedProgression =
    isProgressionPlaying && !isAutoMode && progressionSlots.length > 0;
  const isDropBarreTuning = hasDropPowerBarreTuning(tuning);

  const voicingNum =
    voicing === "drone"
      ? "1"
      : voicing === "power"
        ? "5"
        : voicing === "seventh"
          ? "7"
          : "3";
  const voicingLabel =
    voicing === "drone"
      ? "DRONE"
      : voicing === "power"
        ? "BARRE 5"
        : voicing === "seventh"
          ? "7TH"
          : "TRIAD";

  const controlCards = (
    <>
      {/* Progression Play / Pause Card */}
      <div className="relative flex min-h-[104px] flex-col rounded-2xl border border-zinc-200/90 bg-zinc-100 text-zinc-950 shadow-sm transition-colors hover:bg-white">
        <button
          id="btn-play-progression"
          type="button"
          onClick={onToggleProgression}
          aria-label={
            isProgressionPlaying ? "Pause progression" : "Play progression"
          }
          aria-pressed={isProgressionPlaying}
          className="flex flex-1 flex-col items-center justify-center gap-1.5 px-2.5 pt-5 pb-3 text-center touch-manipulation"
        >
          {isProgressionPlaying ? (
            <Pause className="h-5 w-5 fill-current" aria-hidden="true" />
          ) : (
            <Play className="h-5 w-5 fill-current" aria-hidden="true" />
          )}
          <span className="max-w-full truncate text-xs font-bold leading-tight">
            {isAutoMode ? "AUTO" : progressionName}
          </span>
        </button>
        <button
          id="btn-progression-settings"
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenProgressionDrawer();
          }}
          aria-label="Progression settings"
          title="Select or build a progression"
          className="absolute right-1.5 top-1.5 inline-flex h-7 w-7 items-center justify-center rounded-full bg-zinc-950/10 text-zinc-800 hover:bg-zinc-950/20 touch-manipulation"
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Beat / Tempo Card */}
      <div
        className={`relative flex min-h-[104px] flex-col rounded-2xl border transition-colors ${
          isBeatPlaying
            ? "border-emerald-400/70 bg-emerald-500/15 text-emerald-100"
            : "border-zinc-800 bg-zinc-900/90 text-zinc-200 hover:border-zinc-700"
        }`}
      >
        <button
          id="btn-play-beat"
          type="button"
          onClick={onToggleBeat}
          aria-label={isBeatPlaying ? "Stop beat" : "Start beat"}
          aria-pressed={isBeatPlaying}
          className="flex flex-1 flex-col items-center justify-center gap-1 px-2 pt-5 pb-2.5 text-center touch-manipulation"
        >
          <MetronomeIcon
            className={`h-5 w-5 transition-transform ${
              isBeatPlaying && activeBeatInBar === 0
                ? "scale-115 text-emerald-300"
                : isBeatPlaying
                  ? "text-emerald-400"
                  : "text-zinc-300"
            }`}
          />
          <span className="font-mono text-[11px] font-semibold leading-tight tabular-nums">
            {timeSignature}
          </span>
          <span className="font-mono text-[11px] text-zinc-400 leading-tight tabular-nums">
            {bpm} BPM
          </span>
          {beatSound !== "click" && (
            <span
              className={`text-[9px] font-semibold uppercase tracking-wider ${
                isMetalGrooveId(beatSound)
                  ? "text-amber-300"
                  : "text-emerald-400"
              }`}
            >
              {isMetalGrooveId(beatSound)
                ? (METAL_GROOVES.find((g) => g.id === beatSound)?.shortLabel ??
                  "Metal")
                : "Groove"}
            </span>
          )}
        </button>
        <button
          id="btn-beat-settings"
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenBeatPopover();
          }}
          aria-label="Beat settings"
          title="BPM, tap tempo, time signature & grooves"
          className="absolute right-1.5 top-1.5 inline-flex h-7 w-7 items-center justify-center rounded-full bg-zinc-800/90 text-zinc-300 hover:bg-zinc-700 hover:text-zinc-100 touch-manipulation"
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Voicing / Chord & Bass Card */}
      <div
        className={`relative flex min-h-[104px] flex-col rounded-2xl border transition-colors ${
          voicing === "seventh"
            ? "border-purple-400/70 bg-purple-600/25 text-purple-100 hover:border-purple-400"
            : voicing === "power"
              ? "border-amber-400/70 bg-amber-500/20 text-amber-100 hover:border-amber-400"
              : voicing === "drone"
                ? "border-sky-400/60 bg-sky-500/15 text-sky-100 hover:border-sky-400"
                : "border-zinc-800 bg-zinc-900/90 text-zinc-200 hover:border-zinc-700"
        }`}
      >
        <button
          id="btn-cycle-voicing"
          type="button"
          onClick={onCycleVoicing}
          aria-label={`Cycle chord voicing (current: ${voicingLabel})`}
          title="Click to cycle Triad → 7th → Power Barre → Drone (T)"
          className="flex flex-1 flex-col items-center justify-center gap-1 px-2 pt-5 pb-2.5 text-center touch-manipulation"
        >
          <span className="text-xl font-bold leading-none tabular-nums">
            {voicingNum}
          </span>
          <span className="text-[11px] font-bold tracking-wider uppercase">
            {voicingLabel}
          </span>
        </button>
        <button
          id="btn-voicing-settings"
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenVoicingPopover();
          }}
          aria-label="Chord and bass settings"
          title="Chord voicing & bass mode"
          className="absolute right-1.5 top-1.5 inline-flex h-7 w-7 items-center justify-center rounded-full bg-zinc-800/80 text-zinc-300 hover:bg-zinc-700 hover:text-zinc-100 touch-manipulation"
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </>
  );

  return (
    <section
      aria-label="Chord pads and playback controls"
      className="space-y-3"
    >
      {showCollapsedProgression ? (
        /* Active progression playback bar: collapsed to only the chords in the progression with sweeping green progress bar */
        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12">
          <div
            className="grid gap-2 lg:col-span-9"
            style={{
              gridTemplateColumns: `repeat(${Math.min(progressionSlots.length, 6)}, minmax(0, 1fr))`,
            }}
          >
            {progressionSlots.map((slot, idx) => {
              const isCurrent = idx === activeSlotIndex;
              const chord = slot.chord;
              return (
                <div
                  key={`${slot.id}-${idx}`}
                  className={`relative overflow-hidden rounded-2xl border p-3.5 min-h-[104px] flex flex-col justify-between transition-colors ${
                    isCurrent
                      ? "border-emerald-400/80 bg-zinc-900 text-emerald-100"
                      : "border-zinc-800/90 bg-zinc-900/60 text-zinc-400"
                  }`}
                >
                  {/* Smooth left-to-right green progress sweep */}
                  {isCurrent && (
                    <div
                      className="pointer-events-none absolute inset-y-0 left-0 bg-emerald-500/18 transition-none"
                      style={{ width: `${Math.round(slotProgress * 100)}%` }}
                    />
                  )}
                  {isCurrent && (
                    <div
                      className="pointer-events-none absolute bottom-0 left-0 h-1 bg-emerald-400"
                      style={{ width: `${Math.round(slotProgress * 100)}%` }}
                    />
                  )}

                  <div className="relative z-[1] flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-400">
                      {chord
                        ? isDropBarreTuning &&
                          (voicing === "power" || chord.quality === "power")
                          ? `Fret ${getDropBarreFretForPitchClass(chord.rootPc, tuning)}`
                          : chord.roman
                        : "Rest"}
                    </span>
                    {isCurrent && (
                      <span className="h-2.5 w-2.5 rounded-[3px] bg-emerald-400" />
                    )}
                  </div>

                  <div className="relative z-[1] text-center my-1">
                    <span
                      className={`text-2xl font-bold tracking-tight ${
                        isCurrent ? "text-emerald-300" : "text-zinc-200"
                      }`}
                    >
                      {chord ? chord.rootName : "—"}
                    </span>
                    {chord && chord.suffix && (
                      <span
                        className={`ml-0.5 text-sm font-semibold ${
                          isCurrent ? "text-emerald-200/90" : "text-zinc-400"
                        }`}
                      >
                        {chord.suffix}
                      </span>
                    )}
                  </div>

                  <p className="relative z-[1] truncate text-center text-[11px] text-zinc-500">
                    {chord ? chord.noteNames.join("—") : "Silence"}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-3 gap-2 lg:col-span-3">
            {controlCards}
          </div>
        </div>
      ) : (
        /* Full diatonic chord pads + 3 playback control cards */
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 xl:grid-cols-10">
          {diatonicChords.map((chord) => {
            const isSelected = chord.degreeIndex === selectedChordDegree;
            const showAutoProgress =
              isProgressionPlaying && isAutoMode && isSelected;
            const isFirst = chord.degreeIndex === 0;

            return (
              <div key={chord.degreeIndex} className="relative">
                {/* "Start here" tooltip bubble on chord I */}
                {isFirst && showStartTip && (
                  <div className="pointer-events-none absolute -top-9 left-1 z-20 rounded-xl bg-zinc-100 px-3 py-1.5 text-xs font-bold text-zinc-950 shadow-lg">
                    Start here
                    <span className="absolute -bottom-1 left-5 h-2.5 w-2.5 rotate-45 bg-zinc-100" />
                  </div>
                )}

                <button
                  id={`chord-pad-${chord.degreeIndex + 1}`}
                  type="button"
                  onClick={() => onSelectChordPad(chord)}
                  aria-pressed={isSelected}
                  aria-label={`${chord.roman} ${chord.symbol} (${chord.noteNames.join(" ")})`}
                  className={`relative flex min-h-[104px] w-full flex-col justify-between overflow-hidden rounded-2xl border p-2.5 text-left transition-all touch-manipulation active:scale-[0.98] ${
                    isSelected
                      ? "border-emerald-400/80 bg-zinc-900 shadow-[0_0_20px_rgba(74,222,128,0.08)]"
                      : "border-zinc-800/90 bg-zinc-900/75 hover:border-zinc-700 hover:bg-zinc-900"
                  }`}
                >
                  {showAutoProgress && (
                    <>
                      <div
                        className="pointer-events-none absolute inset-y-0 left-0 bg-emerald-500/18"
                        style={{ width: `${Math.round(slotProgress * 100)}%` }}
                      />
                      <div
                        className="pointer-events-none absolute bottom-0 left-0 h-1 bg-emerald-400"
                        style={{ width: `${Math.round(slotProgress * 100)}%` }}
                      />
                    </>
                  )}

                  <div className="relative z-[1] flex w-full items-center justify-between">
                    <span
                      className={`text-[11px] font-medium ${
                        isSelected ? "text-emerald-400/90" : "text-zinc-500"
                      }`}
                    >
                      {voicing === "drone"
                        ? ""
                        : voicing === "power" && isDropBarreTuning
                          ? `Fr ${getDropBarreFretForPitchClass(chord.rootPc, tuning)}`
                          : chord.roman}
                    </span>
                    {isSelected && (
                      <span className="h-2.5 w-2.5 rounded-[3px] bg-emerald-400" />
                    )}
                  </div>

                  <div className="relative z-[1] flex flex-col items-center justify-center py-0.5 text-center">
                    <span
                      className={`text-2xl font-bold leading-none tracking-tight ${
                        isSelected ? "text-emerald-300" : "text-zinc-100"
                      }`}
                    >
                      {chord.rootName}
                    </span>
                    {chord.suffix && (
                      <span
                        className={`mt-0.5 text-xs font-semibold leading-none ${
                          isSelected ? "text-emerald-200/90" : "text-zinc-400"
                        }`}
                      >
                        {chord.suffix}
                      </span>
                    )}
                  </div>

                  <p className="relative z-[1] w-full truncate text-center text-[10px] text-zinc-500">
                    {chord.noteNames.join("—")}
                  </p>
                </button>
              </div>
            );
          })}

          {controlCards}
        </div>
      )}
    </section>
  );
}
