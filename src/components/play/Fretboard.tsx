import { useEffect, useMemo, useRef } from "react";
import { Lock, Unlock } from "lucide-react";
import type {
  ChordVoicing,
  DiatonicChord,
  FretboardDisplaySettings,
  FretboardLabelMode,
  FretboardPalette,
  FretboardViewMode,
  PitchClass,
  ScaleDefinition,
  TargetDegree,
  TuningConfig,
} from "../../types/scalePlayer";
import {
  classifyFretNote,
  computePositionBoxStart,
  getScalePitchClasses,
  shouldUseFlats,
  type FretNoteClassification,
} from "../../utils/musicTheory";
import { midiToNoteName, midiToNoteWithOctave, midiToPitchClass } from "../../utils/tunings";

interface FretboardProps {
  rootPc: PitchClass;
  activeScale: ScaleDefinition;
  activeChord: DiatonicChord;
  tuning: TuningConfig;
  voicing: ChordVoicing;
  fretboardView: FretboardViewMode;
  labelMode: FretboardLabelMode;
  targetDegree: TargetDegree;
  neckLocked: boolean;
  display: FretboardDisplaySettings;
  hearingMidi: number | null;
  flashedMidi: number | null;
  onToggleNeckLock: () => void;
  onPlayFretNote: (midi: number) => void;
}

const FRET_WIDTH_PX = 62;
const COMPACT_FRET_MIN_WIDTH_PX = 48;
const SINGLE_INLAY_FRETS = new Set([3, 5, 7, 9, 15, 17, 19, 21]);
const DOUBLE_INLAY_FRETS = new Set([12, 24]);

interface PaletteColors {
  targetBorder: string;
  targetFill: string;
  targetText: string;
  chordBorder: string;
  chordFill: string;
  chordText: string;
  boxBorder: string;
  boxFill: string;
  safeBorder: string;
  safeText: string;
  avoidBorder: string;
  avoidText: string;
  dimBorder: string;
  dimText: string;
}

const PALETTES: Record<FretboardPalette, PaletteColors> = {
  original: {
    targetBorder: "#4ade80",
    targetFill: "rgba(74, 222, 128, 0.22)",
    targetText: "#86efac",
    chordBorder: "#fbbf24",
    chordFill: "rgba(251, 191, 36, 0.2)",
    chordText: "#fde68a",
    boxBorder: "#fbbf24",
    boxFill: "rgba(251, 191, 36, 0.14)",
    safeBorder: "#71717a",
    safeText: "#d4d4d8",
    avoidBorder: "#27272a",
    avoidText: "#52525b",
    dimBorder: "#3f3f46",
    dimText: "#71717a",
  },
  classic: {
    targetBorder: "#34d399",
    targetFill: "rgba(52, 211, 153, 0.24)",
    targetText: "#6ee7b7",
    chordBorder: "#facc15",
    chordFill: "rgba(250, 204, 21, 0.2)",
    chordText: "#fef08a",
    boxBorder: "#facc15",
    boxFill: "rgba(250, 204, 21, 0.14)",
    safeBorder: "#a1a1aa",
    safeText: "#e4e4e7",
    avoidBorder: "#3f3f46",
    avoidText: "#52525b",
    dimBorder: "#3f3f46",
    dimText: "#71717a",
  },
  ember: {
    targetBorder: "#fb923c",
    targetFill: "rgba(251, 146, 60, 0.26)",
    targetText: "#fdba74",
    chordBorder: "#f43f5e",
    chordFill: "rgba(244, 63, 94, 0.22)",
    chordText: "#fda4af",
    boxBorder: "#f59e0b",
    boxFill: "rgba(245, 158, 11, 0.16)",
    safeBorder: "#a8a29e",
    safeText: "#e7e5e4",
    avoidBorder: "#292524",
    avoidText: "#57534e",
    dimBorder: "#44403c",
    dimText: "#78716c",
  },
};

const DEGREE_COLORS: Record<
  TargetDegree,
  { border: string; fill: string; text: string }
> = {
  "1": {
    border: "#4ade80",
    fill: "rgba(74, 222, 128, 0.24)",
    text: "#86efac",
  },
  "3": {
    border: "#fbbf24",
    fill: "rgba(251, 191, 36, 0.22)",
    text: "#fde68a",
  },
  "5": {
    border: "#38bdf8",
    fill: "rgba(56, 189, 248, 0.22)",
    text: "#7dd3fc",
  },
  "7": {
    border: "#c084fc",
    fill: "rgba(192, 132, 252, 0.24)",
    text: "#e9d5ff",
  },
};

function getMarkerStyle(
  info: FretNoteClassification,
  fretboardView: FretboardViewMode,
  palette: PaletteColors,
  colourByDegree: boolean,
  moneyNotes: boolean,
): {
  borderColor: string;
  backgroundColor: string;
  textColor: string;
  borderWidth: number;
  opacity: number;
} {
  // "All" mode: highlight active 5-fret position box in target/chord colors; dim outside
  if (fretboardView === "all") {
    if (!info.inPositionBox) {
      return {
        borderColor: palette.dimBorder,
        backgroundColor: "#09090b",
        textColor: palette.dimText,
        borderWidth: 1.5,
        opacity: 0.6,
      };
    }

    if (colourByDegree && info.chordDegree) {
      const deg = DEGREE_COLORS[info.chordDegree];
      return {
        borderColor: deg.border,
        backgroundColor:
          moneyNotes && info.isMoneyNote ? deg.fill : "#09090b",
        textColor: deg.text,
        borderWidth: info.role === "target" ? 2.5 : 2,
        opacity: 1,
      };
    }

    if (info.role === "target") {
      return {
        borderColor: palette.targetBorder,
        backgroundColor: moneyNotes ? palette.targetFill : "#09090b",
        textColor: palette.targetText,
        borderWidth: 2.5,
        opacity: 1,
      };
    }

    return {
      borderColor: palette.boxBorder,
      backgroundColor:
        moneyNotes && info.isMoneyNote ? palette.boxFill : "#09090b",
      textColor: palette.chordText,
      borderWidth: info.isSquare ? 2.2 : 1.8,
      opacity: 1,
    };
  }

  // "Safe" mode: show chord tones & target across the full neck, safe passing bright grey, avoid dim
  if (
    colourByDegree &&
    info.chordDegree &&
    (info.role === "target" || info.role === "chord-tone")
  ) {
    const deg = DEGREE_COLORS[info.chordDegree];
    return {
      borderColor: deg.border,
      backgroundColor: moneyNotes ? deg.fill : "#09090b",
      textColor: deg.text,
      borderWidth: info.role === "target" ? 2.5 : 2.2,
      opacity: 1,
    };
  }

  if (info.role === "target") {
    return {
      borderColor: palette.targetBorder,
      backgroundColor: moneyNotes ? palette.targetFill : "#09090b",
      textColor: palette.targetText,
      borderWidth: 2.5,
      opacity: 1,
    };
  }

  if (info.role === "chord-tone") {
    return {
      borderColor: palette.chordBorder,
      backgroundColor: moneyNotes ? palette.chordFill : "#09090b",
      textColor: palette.chordText,
      borderWidth: 2.2,
      opacity: 1,
    };
  }

  if (info.role === "safe") {
    return {
      borderColor: palette.safeBorder,
      backgroundColor: "#09090b",
      textColor: palette.safeText,
      borderWidth: 1.5,
      opacity: 0.92,
    };
  }

  // avoid
  return {
    borderColor: palette.avoidBorder,
    backgroundColor: "#0a0a0c",
    textColor: palette.avoidText,
    borderWidth: 1.5,
    opacity: 0.72,
  };
}

export function Fretboard({
  rootPc,
  activeScale,
  activeChord,
  tuning,
  voicing,
  fretboardView,
  labelMode,
  targetDegree,
  neckLocked,
  display,
  hearingMidi,
  flashedMidi,
  onToggleNeckLock,
  onPlayFretNote,
}: FretboardProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const preferFlats = useMemo(
    () => shouldUseFlats(rootPc, activeScale),
    [rootPc, activeScale],
  );

  const scalePitchSet = useMemo(
    () => new Set<PitchClass>(getScalePitchClasses(rootPc, activeScale)),
    [rootPc, activeScale],
  );

  // Strings rendered top-to-bottom from HIGHEST pitch to LOWEST pitch (standard TAB layout)
  const displayStrings = useMemo(() => {
    return [...tuning.midiNotes].reverse().map((midi, visualIdx) => ({
      visualIdx,
      midi,
      openPc: midiToPitchClass(midi),
      noteName: midiToNoteName(midi, preferFlats),
      fullLabel: midiToNoteWithOctave(midi, preferFlats),
      // Gauge scales smoothly from top (thinnest) to bottom (thickest)
      thicknessPx:
        1.1 +
        (visualIdx / Math.max(1, tuning.midiNotes.length - 1)) *
          (tuning.stringCount >= 7 ? 2.4 : 2.0),
    }));
  }, [preferFlats, tuning.midiNotes, tuning.stringCount]);

  const totalFrets = display.fretCount;
  const minFretWidthPx =
    totalFrets === 12 ? COMPACT_FRET_MIN_WIDTH_PX : FRET_WIDTH_PX;
  const fretGridTemplate = `repeat(${totalFrets}, minmax(${minFretWidthPx}px, 1fr))`;

  const fretNumbers = useMemo(() => {
    const arr = Array.from({ length: totalFrets }, (_, i) => i + 1);
    return display.leftHanded ? arr.reverse() : arr;
  }, [display.leftHanded, totalFrets]);

  const positionBoxStart = useMemo(
    () =>
      computePositionBoxStart(
        activeChord.rootPc,
        tuning.midiNotes,
        totalFrets,
      ),
    [activeChord.rootPc, totalFrets, tuning.midiNotes],
  );

  // Auto-scroll horizontally to keep the active chord's position centered when unlocked
  useEffect(() => {
    if (neckLocked) {
      return;
    }
    const el = scrollRef.current;
    if (!el) {
      return;
    }
    const centerFret = Math.max(1, Math.min(totalFrets, positionBoxStart + 2));
    const fretIdx = display.leftHanded
      ? totalFrets - centerFret
      : centerFret - 1;
    const actualFretWidth =
      el.scrollWidth > 0 ? el.scrollWidth / totalFrets : minFretWidthPx;
    const targetScrollLeft = Math.max(
      0,
      fretIdx * actualFretWidth + actualFretWidth / 2 - el.clientWidth / 2,
    );
    el.scrollTo({
      left: targetScrollLeft,
      behavior: "smooth",
    });
  }, [display.leftHanded, minFretWidthPx, neckLocked, positionBoxStart, totalFrets]);

  const palette = PALETTES[display.palette];

  // Dynamic row height so 4–9 strings all fit comfortably without feeling cramped
  const rowHeightPx =
    tuning.stringCount <= 6
      ? 46
      : tuning.stringCount === 7
        ? 42
        : tuning.stringCount === 8
          ? 38
          : 35;

  const markerSizePx =
    tuning.stringCount <= 6 ? 31 : tuning.stringCount === 7 ? 29 : 26;

  const totalBoardHeight = displayStrings.length * rowHeightPx;

  // Neck inlay vertical positions (between middle strings, works for 4..9 strings)
  const singleInlayTopPx = totalBoardHeight / 2;
  const doubleInlayTop1Px =
    Math.max(1, Math.floor(displayStrings.length * 0.28)) * rowHeightPx;
  const doubleInlayTop2Px =
    Math.min(
      displayStrings.length - 1,
      Math.ceil(displayStrings.length * 0.72),
    ) * rowHeightPx;

  const renderFretHeaderRow = (position: "top" | "bottom") => (
    <div
      className="grid items-center select-none"
      style={{
        gridTemplateColumns: fretGridTemplate,
      }}
    >
      {fretNumbers.map((fret) => {
        const isSingle = SINGLE_INLAY_FRETS.has(fret);
        const isDouble = DOUBLE_INLAY_FRETS.has(fret);
        const isMarkerFret = isSingle || isDouble;

        const numberEl = (
          <span
            className={`text-[11px] font-mono tabular-nums leading-none ${
              isMarkerFret ? "font-semibold text-zinc-200" : "text-zinc-500"
            }`}
          >
            {fret}
          </span>
        );

        const dotEl = display.showFretPositionDots ? (
          <div className="flex h-2.5 items-center justify-center gap-1.5">
            {isSingle && (
              <span className="h-1.5 w-1.5 rounded-full bg-zinc-200/90" />
            )}
            {isDouble && (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-zinc-200/90" />
                <span className="h-1.5 w-1.5 rounded-full bg-zinc-200/90" />
              </>
            )}
          </div>
        ) : (
          <div className="h-1" />
        );

        return (
          <div
            key={`${position}-${fret}`}
            className="flex flex-col items-center justify-center gap-1 py-1"
          >
            {position === "top" ? (
              <>
                {numberEl}
                {dotEl}
              </>
            ) : (
              <>
                {dotEl}
                {numberEl}
              </>
            )}
          </div>
        );
      })}
    </div>
  );

  const nutColumn = (
    <div
      className={`shrink-0 z-10 flex flex-col bg-zinc-950 ${
        display.leftHanded
          ? "border-l-2 border-zinc-700/80 pl-1.5 pr-1"
          : "border-r-2 border-zinc-700/80 pr-1.5 pl-1"
      }`}
      style={{ width: 52 }}
    >
      {/* Top nut header with Lock the neck toggle */}
      <div className="flex h-9 items-center justify-center">
        <button
          id="btn-neck-lock"
          type="button"
          onClick={onToggleNeckLock}
          aria-label={neckLocked ? "Unlock the neck" : "Lock the neck"}
          aria-pressed={neckLocked}
          title={
            neckLocked
              ? "Neck locked — chord changes keep your fret position (L)"
              : "Lock the neck to stop auto-scrolling on chord changes (L)"
          }
          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors touch-manipulation ${
            neckLocked
              ? "border-amber-400/60 bg-amber-400/15 text-amber-300"
              : "border-zinc-800 bg-zinc-900/90 text-zinc-400 hover:border-zinc-700 hover:text-zinc-100"
          }`}
        >
          {neckLocked ? (
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Open string markers */}
      <div className="flex flex-col">
        {displayStrings.map((str) => {
          const info = classifyFretNote({
            notePc: str.openPc,
            fret: 0,
            scalePitchClasses: scalePitchSet,
            scaleIntervals: activeScale.intervals,
            activeChord,
            voicing,
            targetDegree,
            fretboardView,
            positionBoxStart,
            preferFlats,
          });
          const style = info.inScale
            ? getMarkerStyle(
                info,
                fretboardView,
                palette,
                display.colourByDegree,
                display.moneyNotes,
              )
            : null;
          const isGlowing =
            hearingMidi === str.midi || flashedMidi === str.midi;

          return (
            <div
              key={`open-${str.visualIdx}-${str.midi}`}
              className="flex items-center justify-center"
              style={{ height: rowHeightPx }}
            >
              <button
                type="button"
                onClick={() => onPlayFretNote(str.midi)}
                aria-label={`Open string ${str.fullLabel}`}
                title={`Open string ${str.fullLabel} — click to hear`}
                style={
                  style
                    ? {
                        borderColor: style.borderColor,
                        backgroundColor: style.backgroundColor,
                        borderWidth: style.borderWidth,
                        color: style.textColor,
                        opacity: style.opacity,
                      }
                    : undefined
                }
                className={`inline-flex h-7 w-7 items-center justify-center text-[11px] font-bold transition-all touch-manipulation hover:scale-110 active:scale-95 ${
                  info.inScale
                    ? info.isSquare
                      ? "rounded-[6px] border-solid"
                      : "rounded-full border-solid"
                    : "rounded-full text-zinc-500 hover:text-zinc-300"
                } ${
                  isGlowing
                    ? "ring-2 ring-white shadow-[0_0_16px_rgba(255,255,255,0.9)] scale-110"
                    : ""
                }`}
              >
                {str.noteName}
              </button>
            </div>
          );
        })}
      </div>

      {/* Bottom spacer matching bottom fret numbers */}
      <div className="h-9" />
    </div>
  );

  return (
    <section
      aria-label="Interactive Guitar Fretboard"
      className="relative rounded-2xl border border-zinc-800/90 bg-[#070709] p-2 sm:p-3 overflow-hidden"
    >
      <div className="flex items-stretch">
        {!display.leftHanded && nutColumn}

        {/* Horizontally scrollable guitar neck (12 or 24 frets) */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-x-auto overscroll-x-contain pb-1"
        >
          <div
            className="w-full"
            style={{ minWidth: totalFrets * minFretWidthPx }}
          >
            {renderFretHeaderRow("top")}

            {/* Fretboard strings + wires + inlays + interactive note nodes */}
            <div
              className="relative select-none"
              style={{ height: totalBoardHeight }}
            >
              {/* Background fret column bands & fret wires */}
              <div
                className="pointer-events-none absolute inset-0 grid"
                style={{
                  gridTemplateColumns: fretGridTemplate,
                }}
              >
                {fretNumbers.map((fret) => {
                  const isInlayFret =
                    SINGLE_INLAY_FRETS.has(fret) ||
                    DOUBLE_INLAY_FRETS.has(fret);
                  return (
                    <div
                      key={`col-${fret}`}
                      className={`relative h-full border-r border-zinc-800/80 ${
                        isInlayFret ? "bg-zinc-900/45" : "bg-transparent"
                      }`}
                    >
                      {/* Center pearl neck inlays */}
                      {display.showNeckInlays &&
                        SINGLE_INLAY_FRETS.has(fret) && (
                          <span
                            className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full bg-zinc-200/80 shadow-sm"
                            style={{ top: singleInlayTopPx }}
                          />
                        )}
                      {display.showNeckInlays &&
                        DOUBLE_INLAY_FRETS.has(fret) && (
                          <>
                            <span
                              className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full bg-zinc-200/80 shadow-sm"
                              style={{ top: doubleInlayTop1Px }}
                            />
                            <span
                              className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full bg-zinc-200/80 shadow-sm"
                              style={{ top: doubleInlayTop2Px }}
                            />
                          </>
                        )}
                    </div>
                  );
                })}
              </div>

              {/* Horizontal string lines */}
              <div className="pointer-events-none absolute inset-0 flex flex-col">
                {displayStrings.map((str) => (
                  <div
                    key={`line-${str.visualIdx}`}
                    className="flex items-center"
                    style={{ height: rowHeightPx }}
                  >
                    <div
                      className="w-full bg-zinc-700/75"
                      style={{ height: `${str.thicknessPx}px` }}
                    />
                  </div>
                ))}
              </div>

              {/* Interactive Fret x String Note Grid */}
              <div className="relative z-[2] flex flex-col">
                {displayStrings.map((str) => (
                  <div
                    key={`row-${str.visualIdx}-${str.midi}`}
                    className="grid"
                    style={{
                      height: rowHeightPx,
                      gridTemplateColumns: fretGridTemplate,
                    }}
                  >
                    {fretNumbers.map((fret) => {
                      const midi = str.midi + fret;
                      const notePc = midiToPitchClass(midi);
                      const info = classifyFretNote({
                        notePc,
                        fret,
                        scalePitchClasses: scalePitchSet,
                        scaleIntervals: activeScale.intervals,
                        activeChord,
                        voicing,
                        targetDegree,
                        fretboardView,
                        positionBoxStart,
                        preferFlats,
                      });

                      const isExactGlowing =
                        hearingMidi === midi || flashedMidi === midi;
                      const isHearingPcGlow =
                        hearingMidi !== null &&
                        midiToPitchClass(hearingMidi) === notePc &&
                        fret >= positionBoxStart - 1 &&
                        fret <= positionBoxStart + 6;
                      const isGlowing = isExactGlowing || isHearingPcGlow;

                      const labelText =
                        labelMode === "degrees"
                          ? info.degreeLabel
                          : labelMode === "names"
                            ? info.noteName
                            : labelMode === "frets"
                              ? String(fret)
                              : "";

                      if (!info.inScale) {
                        return (
                          <button
                            key={`cell-${str.visualIdx}-${fret}`}
                            type="button"
                            onClick={() => onPlayFretNote(midi)}
                            aria-label={`${midiToNoteWithOctave(midi, preferFlats)}, fret ${fret}`}
                            className="group flex h-full w-full items-center justify-center focus:outline-none touch-manipulation"
                          >
                            <span
                              className={`h-2.5 w-2.5 rounded-full transition-all ${
                                isExactGlowing
                                  ? "bg-white ring-2 ring-white shadow-[0_0_14px_rgba(255,255,255,0.9)] scale-150"
                                  : "bg-transparent group-hover:bg-zinc-600/50"
                              }`}
                            />
                          </button>
                        );
                      }

                      const markerStyle = getMarkerStyle(
                        info,
                        fretboardView,
                        palette,
                        display.colourByDegree,
                        display.moneyNotes,
                      );

                      return (
                        <button
                          key={`cell-${str.visualIdx}-${fret}`}
                          type="button"
                          onClick={() => onPlayFretNote(midi)}
                          aria-label={`${midiToNoteWithOctave(midi, preferFlats)}, degree ${info.degreeLabel}, fret ${fret}`}
                          title={`${midiToNoteWithOctave(midi, preferFlats)} · ${info.degreeLabel} · fret ${fret}`}
                          className="group flex h-full w-full items-center justify-center focus:outline-none touch-manipulation"
                        >
                          <span
                            style={{
                              width: markerSizePx,
                              height: markerSizePx,
                              borderColor: isGlowing
                                ? "#ffffff"
                                : markerStyle.borderColor,
                              backgroundColor: isGlowing
                                ? "rgba(255,255,255,0.22)"
                                : markerStyle.backgroundColor,
                              borderWidth: isGlowing
                                ? 2.5
                                : markerStyle.borderWidth,
                              color: isGlowing
                                ? "#ffffff"
                                : markerStyle.textColor,
                              opacity: isGlowing ? 1 : markerStyle.opacity,
                            }}
                            className={`inline-flex items-center justify-center border-solid text-[11px] font-bold leading-none transition-transform duration-150 group-hover:scale-110 group-active:scale-95 ${
                              info.isSquare ? "rounded-[7px]" : "rounded-full"
                            } ${
                              isGlowing
                                ? "ring-2 ring-white/80 shadow-[0_0_16px_rgba(255,255,255,0.85)] scale-110"
                                : ""
                            }`}
                          >
                            {labelText}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            {renderFretHeaderRow("bottom")}
          </div>
        </div>

        {display.leftHanded && nutColumn}
      </div>
    </section>
  );
}
