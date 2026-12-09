import { useMemo } from "react";
import type {
  FretCount,
  PitchClass,
  TuningConfig,
} from "../../types/scalePlayer";
import type {
  NoteMasteryRecord,
  NotePromptItem,
  NoteTrainerMode,
} from "../../types/noteTrainer";
import {
  midiToNoteName,
  midiToNoteWithOctave,
  midiToPitchClass,
} from "../../utils/tunings";
import {
  getCellKey,
  getGuitarStringNumber,
  getRecordAccuracy,
} from "../../utils/noteTrainerLogic";

const SINGLE_INLAY_FRETS = new Set([3, 5, 7, 9, 15, 17, 19, 21]);
const DOUBLE_INLAY_FRETS = new Set([12, 24]);

export interface FretTapFlash {
  stringIndex: number;
  fret: number;
  kind: "correct" | "wrong" | "peek";
  label: string;
}

interface NoteTrainerFretboardProps {
  tuning: TuningConfig;
  leftHanded: boolean;
  showNeckInlays: boolean;
  fretCount: FretCount;
  minFret: number;
  maxFret: number;
  /** "drill" renders Guided / Blind / Mic; "heatmap" renders mastery colors */
  variant: "drill" | "heatmap";
  mode?: NoteTrainerMode;
  enabledStringIndices: readonly number[];
  activePrompt: NotePromptItem | null;
  /** Show answer marker on active target fret in Blind or Mic mode */
  revealAnswer?: boolean;
  /** Latest tap / lock flash feedback */
  tapFlash?: FretTapFlash | null;
  /** Persistent emerald found markers (keyed `${stringIndex}:${fret}`) for 60s Note Hunt */
  foundCells?: ReadonlySet<string>;
  foundLabel?: string;
  /** Live pitch-detected MIDI note in Mic mode */
  detectedMidi?: number | null;
  detectedPc?: PitchClass | null;
  showDetectedOnNeck?: boolean;
  /** Heatmap mastery data (used when variant === "heatmap") */
  byCell?: Readonly<Record<string, NoteMasteryRecord>>;
  preferFlats?: boolean;
  onToggleString?: (stringIndex: number) => void;
  onFretClick: (stringIndex: number, fret: number, midi: number) => void;
}

export function NoteTrainerFretboard({
  tuning,
  leftHanded,
  showNeckInlays,
  fretCount,
  minFret,
  maxFret,
  variant,
  mode = "guided",
  enabledStringIndices,
  activePrompt,
  revealAnswer = false,
  tapFlash = null,
  foundCells,
  foundLabel,
  detectedMidi = null,
  detectedPc = null,
  showDetectedOnNeck = false,
  byCell,
  preferFlats = false,
  onToggleString,
  onFretClick,
}: NoteTrainerFretboardProps) {
  const stringCount = tuning.midiNotes.length;
  const enabledSet = useMemo(
    () => new Set(enabledStringIndices),
    [enabledStringIndices],
  );

  // Include Fret 0 column when the active range includes open strings (minFret === 0) or in heatmap
  const includeOpenFretColumn = minFret === 0 || variant === "heatmap";

  // Display strings top-to-bottom: HIGHEST pitch (thinnest) at top, LOWEST (thickest) at bottom
  const displayStrings = useMemo(() => {
    return tuning.midiNotes
      .map((openMidi, lowToHighIdx) => ({
        stringIndex: lowToHighIdx,
        guitarNumber: getGuitarStringNumber(lowToHighIdx, stringCount),
        openMidi,
        noteName: midiToNoteName(openMidi, false),
        fullLabel: midiToNoteWithOctave(openMidi, false),
        thicknessPx:
          stringCount <= 4
            ? 3.4 - lowToHighIdx * 0.65
            : 1.1 + ((stringCount - 1 - lowToHighIdx) / (stringCount - 1)) * 2.4,
      }))
      .reverse();
  }, [stringCount, tuning.midiNotes]);

  const fretNumbers = useMemo(() => {
    const start = includeOpenFretColumn ? 0 : 1;
    const arr: number[] = [];
    for (let f = start; f <= fretCount; f += 1) {
      arr.push(f);
    }
    return leftHanded ? arr.reverse() : arr;
  }, [fretCount, includeOpenFretColumn, leftHanded]);

  const rowHeightPx =
    stringCount >= 8 ? 36 : stringCount === 7 ? 40 : 44;
  const markerSizePx = stringCount >= 8 ? 27 : 31;
  const totalBoardHeight = rowHeightPx * stringCount;
  const totalCols = fretNumbers.length;
  const minColWidthPx = fretCount === 24 ? 46 : 56;
  const gridTemplate = `repeat(${totalCols}, minmax(0, 1fr))`;

  const singleInlayTopPx = totalBoardHeight / 2;
  const doubleInlayTop1Px = rowHeightPx * Math.max(1, Math.round(stringCount * 0.28));
  const doubleInlayTop2Px = totalBoardHeight - doubleInlayTop1Px;

  const isClickableStringFilter = variant === "drill" && Boolean(onToggleString);

  // Left (or right if left-handed) string filter & label column
  const nutColumn = (
    <div
      className={`flex shrink-0 flex-col bg-zinc-950/95 ${
        leftHanded
          ? "border-l-2 border-zinc-600/80 pl-2"
          : "border-r-2 border-zinc-600/80 pr-2"
      }`}
    >
      {/* Top header spacer matching fret number row */}
      <div className="flex h-8 items-center justify-center">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          {isClickableStringFilter ? "Str" : "Open"}
        </span>
      </div>

      {/* Per-string toggle buttons */}
      <div className="flex flex-col">
        {displayStrings.map((str) => {
          const isEnabled = enabledSet.has(str.stringIndex);
          const isTargetString =
            variant === "drill" &&
            activePrompt !== null &&
            activePrompt.stringIndex === str.stringIndex;
          const isOnlyEnabled = isEnabled && enabledSet.size <= 1;

          return (
            <div
              key={`nut-${str.stringIndex}`}
              className="flex items-center justify-center"
              style={{ height: rowHeightPx }}
            >
              {isClickableStringFilter ? (
                <button
                  type="button"
                  onClick={() => onToggleString?.(str.stringIndex)}
                  aria-pressed={isEnabled}
                  title={
                    isOnlyEnabled
                      ? `String ${str.guitarNumber} (${str.fullLabel}) — at least 1 string must stay active`
                      : isEnabled
                        ? `Click to mute String ${str.guitarNumber} (${str.fullLabel})`
                        : `Click to enable String ${str.guitarNumber} (${str.fullLabel})`
                  }
                  className={`inline-flex h-8 min-w-[3.1rem] items-center justify-center gap-1 rounded-lg border px-1.5 text-[11px] font-bold transition-all touch-manipulation ${
                    isTargetString
                      ? "border-sky-400/80 bg-sky-500/20 text-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.3)]"
                      : isEnabled
                        ? "border-zinc-700/90 bg-zinc-900 text-zinc-100 hover:border-emerald-400/50 hover:text-emerald-200"
                        : "border-zinc-800/60 bg-zinc-950 text-zinc-600 line-through opacity-55 hover:opacity-85 hover:text-zinc-400"
                  }`}
                >
                  <span className="text-[9px] font-medium opacity-70">
                    {str.guitarNumber}
                  </span>
                  <span>{str.noteName}</span>
                </button>
              ) : (
                <div
                  className="inline-flex h-7 min-w-[2.9rem] items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900/80 px-1.5 text-[11px] font-bold text-zinc-300"
                  title={`String ${str.guitarNumber} · ${str.fullLabel}`}
                >
                  <span className="text-[9px] font-medium text-zinc-500">
                    {str.guitarNumber}
                  </span>
                  <span>{str.noteName}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom spacer matching bottom fret number row */}
      <div className="h-8" />
    </div>
  );

  const renderFretHeaderRow = (position: "top" | "bottom") => (
    <div
      className="grid h-8 items-center"
      style={{ gridTemplateColumns: gridTemplate }}
    >
      {fretNumbers.map((fret) => {
        const inRange = fret >= minFret && fret <= maxFret;
        const isInlay =
          SINGLE_INLAY_FRETS.has(fret) || DOUBLE_INLAY_FRETS.has(fret);
        return (
          <div
            key={`${position}-fret-${fret}`}
            className={`flex items-center justify-center text-[11px] tabular-nums ${
              !inRange && variant === "drill"
                ? "text-zinc-700"
                : fret === 0
                  ? "font-semibold text-emerald-400/80"
                  : isInlay
                    ? "font-semibold text-zinc-300"
                    : "text-zinc-500"
            }`}
          >
            {fret === 0 ? "0" : fret}
          </div>
        );
      })}
    </div>
  );

  return (
    <section
      aria-label={
        variant === "heatmap"
          ? "Fretboard Mastery Heatmap"
          : "Note Trainer Interactive Fretboard"
      }
      className="relative rounded-2xl border border-zinc-800/90 bg-[#070709] p-2 sm:p-3 overflow-hidden"
    >
      <div className="flex items-stretch">
        {!leftHanded && nutColumn}

        {/* Horizontally scrollable guitar neck */}
        <div className="flex-1 overflow-x-auto overscroll-x-contain pb-1">
          <div
            className="w-full"
            style={{ minWidth: totalCols * minColWidthPx }}
          >
            {renderFretHeaderRow("top")}

            <div
              className="relative select-none"
              style={{ height: totalBoardHeight }}
            >
              {/* Fret column backgrounds, fret wires & inlays */}
              <div
                className="pointer-events-none absolute inset-0 grid"
                style={{ gridTemplateColumns: gridTemplate }}
              >
                {fretNumbers.map((fret) => {
                  const inRange = fret >= minFret && fret <= maxFret;
                  const isInlay =
                    SINGLE_INLAY_FRETS.has(fret) ||
                    DOUBLE_INLAY_FRETS.has(fret);
                  return (
                    <div
                      key={`col-${fret}`}
                      className={`relative h-full border-r ${
                        fret === 0
                          ? "border-r-2 border-zinc-600/80 bg-zinc-900/60"
                          : "border-zinc-800/80"
                      } ${
                        !inRange && variant === "drill"
                          ? "bg-zinc-950/75"
                          : isInlay
                            ? "bg-zinc-900/45"
                            : "bg-transparent"
                      }`}
                    >
                      {showNeckInlays && SINGLE_INLAY_FRETS.has(fret) && (
                        <span
                          className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full shadow-sm ${
                            inRange || variant === "heatmap"
                              ? "bg-zinc-200/75"
                              : "bg-zinc-700/40"
                          }`}
                          style={{ top: singleInlayTopPx }}
                        />
                      )}
                      {showNeckInlays && DOUBLE_INLAY_FRETS.has(fret) && (
                        <>
                          <span
                            className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full shadow-sm ${
                              inRange || variant === "heatmap"
                                ? "bg-zinc-200/75"
                                : "bg-zinc-700/40"
                            }`}
                            style={{ top: doubleInlayTop1Px }}
                          />
                          <span
                            className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full shadow-sm ${
                              inRange || variant === "heatmap"
                                ? "bg-zinc-200/75"
                                : "bg-zinc-700/40"
                            }`}
                            style={{ top: doubleInlayTop2Px }}
                          />
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Horizontal string lanes & string lines */}
              <div className="pointer-events-none absolute inset-0 flex flex-col">
                {displayStrings.map((str) => {
                  const isEnabled = enabledSet.has(str.stringIndex);
                  const isTargetString =
                    variant === "drill" &&
                    activePrompt !== null &&
                    activePrompt.stringIndex === str.stringIndex;
                  return (
                    <div
                      key={`line-${str.stringIndex}`}
                      className={`flex items-center transition-colors ${
                        isTargetString
                          ? "bg-sky-500/[0.08]"
                          : !isEnabled && variant === "drill"
                            ? "bg-zinc-950/60"
                            : ""
                      }`}
                      style={{ height: rowHeightPx }}
                    >
                      <div
                        className={`w-full transition-colors ${
                          isTargetString
                            ? "bg-sky-400/70"
                            : isEnabled || variant === "heatmap"
                              ? "bg-zinc-700/75"
                              : "bg-zinc-800/40"
                        }`}
                        style={{ height: `${str.thicknessPx}px` }}
                      />
                    </div>
                  );
                })}
              </div>

              {/* Interactive Fret x String Grid */}
              <div className="relative z-[2] flex flex-col">
                {displayStrings.map((str) => {
                  const isEnabled = enabledSet.has(str.stringIndex);
                  const isTargetString =
                    variant === "drill" &&
                    activePrompt !== null &&
                    activePrompt.stringIndex === str.stringIndex;

                  return (
                    <div
                      key={`row-${str.stringIndex}`}
                      className="grid"
                      style={{
                        height: rowHeightPx,
                        gridTemplateColumns: gridTemplate,
                      }}
                    >
                      {fretNumbers.map((fret) => {
                        const midi = str.openMidi + fret;
                        const pc = midiToPitchClass(midi);
                        const inRange = fret >= minFret && fret <= maxFret;
                        const cellNoteLabel = midiToNoteName(
                          midi,
                          activePrompt?.preferFlats ?? preferFlats,
                        );

                        // --- HEATMAP VARIANT ---
                        if (variant === "heatmap") {
                          const cellKey = getCellKey(str.openMidi, pc);
                          const rec = byCell?.[cellKey];
                          const attempts = rec?.attempts ?? 0;
                          const acc = getRecordAccuracy(rec);
                          const pct = Math.round(acc * 100);

                          let borderColor = "#27272a";
                          let bgColor = "rgba(24,24,27,0.75)";
                          let textColor = "#71717a";

                          if (attempts > 0) {
                            if (acc >= 0.9 && attempts >= 6) {
                              borderColor = "#34d399";
                              bgColor = "rgba(16,185,129,0.28)";
                              textColor = "#a7f3d0";
                            } else if (acc >= 0.8) {
                              borderColor = "#4ade80";
                              bgColor = "rgba(74,222,128,0.18)";
                              textColor = "#bbf7d0";
                            } else if (acc >= 0.65) {
                              borderColor = "#fbbf24";
                              bgColor = "rgba(251,191,36,0.20)";
                              textColor = "#fde68a";
                            } else {
                              borderColor = "#fb7185";
                              bgColor = "rgba(244,63,94,0.22)";
                              textColor = "#fecdd3";
                            }
                          }

                          const titleText =
                            attempts > 0
                              ? `${midiToNoteWithOctave(midi, preferFlats)} (fret ${fret}) · ${pct}% (${rec?.correct}/${attempts})${
                                  rec?.avgResponseMs
                                    ? ` · ${(rec.avgResponseMs / 1000).toFixed(1)}s avg`
                                    : ""
                                }`
                              : `${midiToNoteWithOctave(midi, preferFlats)} (fret ${fret}) · Not practiced yet`;

                          return (
                            <button
                              key={`hm-${str.stringIndex}-${fret}`}
                              type="button"
                              onClick={() =>
                                onFretClick(str.stringIndex, fret, midi)
                              }
                              title={titleText}
                              aria-label={titleText}
                              className="group flex h-full w-full items-center justify-center focus:outline-none touch-manipulation"
                            >
                              <span
                                style={{
                                  width: markerSizePx,
                                  height: markerSizePx,
                                  borderColor,
                                  backgroundColor: bgColor,
                                  color: textColor,
                                }}
                                className="inline-flex flex-col items-center justify-center rounded-full border text-[10px] font-bold leading-none transition-transform group-hover:scale-110 group-active:scale-95"
                              >
                                <span>{midiToNoteName(midi, preferFlats)}</span>
                                {attempts > 0 && (
                                  <span className="text-[8px] font-semibold opacity-80">
                                    {pct}%
                                  </span>
                                )}
                              </span>
                            </button>
                          );
                        }

                        // --- DRILL VARIANT (Guided / Blind / Mic) ---
                        const isTargetNoteOnThisCell =
                          activePrompt !== null &&
                          isEnabled &&
                          inRange &&
                          pc === activePrompt.pitchClass;

                        const isExactPrimaryTarget =
                          isTargetString &&
                          activePrompt !== null &&
                          activePrompt.validFrets.includes(fret);

                        const isFlashCell =
                          tapFlash !== null &&
                          tapFlash.stringIndex === str.stringIndex &&
                          tapFlash.fret === fret;

                        const isDetectedExact =
                          mode === "mic" &&
                          showDetectedOnNeck &&
                          inRange &&
                          isEnabled &&
                          ((detectedMidi !== null && midi === detectedMidi) ||
                            (isTargetString &&
                              detectedMidi === null &&
                              detectedPc !== null &&
                              pc === detectedPc));

                        const isDetectedOnTargetStringSamePc =
                          mode === "mic" &&
                          showDetectedOnNeck &&
                          isTargetString &&
                          inRange &&
                          detectedPc !== null &&
                          pc === detectedPc;

                        // Determine marker appearance
                        let showMarker = false;
                        let markerLabel = cellNoteLabel;
                        let markerClass = "";

                        if (isFlashCell) {
                          showMarker = true;
                          markerLabel = tapFlash.label;
                          if (tapFlash.kind === "correct") {
                            markerClass =
                              "border-emerald-300 bg-emerald-400/30 text-emerald-100 ring-2 ring-emerald-300/80 shadow-[0_0_18px_rgba(52,211,153,0.75)] scale-110";
                          } else if (tapFlash.kind === "wrong") {
                            markerClass =
                              "border-rose-400 bg-rose-500/30 text-rose-100 ring-2 ring-rose-400/75 shadow-[0_0_14px_rgba(251,113,133,0.6)]";
                          } else {
                            markerClass =
                              "border-amber-300 bg-amber-400/25 text-amber-100 ring-2 ring-amber-300/70 shadow-[0_0_14px_rgba(251,191,36,0.55)]";
                          }
                        } else if (
                          foundCells?.has(`${str.stringIndex}:${fret}`)
                        ) {
                          showMarker = true;
                          markerLabel = foundLabel ?? cellNoteLabel;
                          markerClass =
                            "border-emerald-400 bg-emerald-500/30 text-emerald-100 ring-1 ring-emerald-400/70 shadow-[0_0_12px_rgba(52,211,153,0.45)]";
                        } else if (mode === "guided") {
                          if (isExactPrimaryTarget) {
                            showMarker = true;
                            markerLabel = activePrompt.noteLabel;
                            markerClass =
                              "border-sky-300 bg-sky-400/30 text-white ring-2 ring-sky-300/85 shadow-[0_0_18px_rgba(56,189,248,0.8)] scale-110";
                          } else if (isTargetNoteOnThisCell) {
                            showMarker = true;
                            markerLabel = activePrompt.noteLabel;
                            markerClass =
                              "border-amber-400/85 bg-amber-400/20 text-amber-200";
                          }
                        } else if (mode === "blind") {
                          if (revealAnswer && isExactPrimaryTarget) {
                            showMarker = true;
                            markerLabel = activePrompt.noteLabel;
                            markerClass =
                              "border-amber-300 bg-amber-400/25 text-amber-100 ring-2 ring-amber-300/70 shadow-[0_0_16px_rgba(251,191,36,0.6)]";
                          }
                        } else if (mode === "mic") {
                          if (revealAnswer && isExactPrimaryTarget) {
                            showMarker = true;
                            markerLabel = activePrompt.noteLabel;
                            markerClass =
                              "border-amber-300 bg-amber-400/25 text-amber-100 ring-2 ring-amber-300/70 shadow-[0_0_16px_rgba(251,191,36,0.6)]";
                          } else if (isDetectedExact || isDetectedOnTargetStringSamePc) {
                            showMarker = true;
                            markerLabel = midiToNoteName(
                              midi,
                              activePrompt?.preferFlats ?? preferFlats,
                            );
                            markerClass = isExactPrimaryTarget
                              ? "border-emerald-300 bg-emerald-400/30 text-emerald-100 ring-2 ring-emerald-300/80 shadow-[0_0_16px_rgba(52,211,153,0.75)] scale-110"
                              : "border-violet-400 bg-violet-500/25 text-violet-100 ring-2 ring-violet-400/65 shadow-[0_0_14px_rgba(167,139,250,0.6)]";
                          }
                        }

                        const canTap =
                          inRange && isEnabled && variant === "drill";

                        return (
                          <button
                            key={`cell-${str.stringIndex}-${fret}`}
                            type="button"
                            onClick={() =>
                              onFretClick(str.stringIndex, fret, midi)
                            }
                            aria-label={`String ${str.guitarNumber} (${str.noteName}), fret ${fret}`}
                            className={`group flex h-full w-full items-center justify-center focus:outline-none touch-manipulation ${
                              !inRange || !isEnabled
                                ? "opacity-35"
                                : "cursor-pointer"
                            }`}
                          >
                            {showMarker ? (
                              <span
                                style={{
                                  width: markerSizePx,
                                  height: markerSizePx,
                                }}
                                className={`inline-flex items-center justify-center rounded-full border-2 text-[11px] font-bold leading-none transition-all duration-150 ${markerClass}`}
                              >
                                {markerLabel}
                              </span>
                            ) : (
                              <span
                                className={`h-3 w-3 rounded-full transition-all ${
                                  canTap && isTargetString && mode === "blind"
                                    ? "bg-transparent group-hover:bg-sky-400/45 group-hover:scale-125"
                                    : canTap
                                      ? "bg-transparent group-hover:bg-zinc-500/45"
                                      : "bg-transparent"
                                }`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>

            {renderFretHeaderRow("bottom")}
          </div>
        </div>

        {leftHanded && nutColumn}
      </div>
    </section>
  );
}
