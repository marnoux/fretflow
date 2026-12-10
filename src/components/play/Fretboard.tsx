import { useEffect, useMemo, useRef, useState } from "react";
import { Link2, Lock, Unlock } from "lucide-react";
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
import {
  STANDARD_INLAY_FRETS,
  computeChunkedPosition,
  computeOctavePaths,
  getDropBarreFretForPitchClass,
  getDropMirrorPair,
  getScaleColorTargets,
  hasDropPowerBarreTuning,
} from "../../utils/dropAMetalTheory";
import type { ActiveRiffHighlight } from "../../utils/riffSequencerEngine";
import type { HearingFretCell } from "../../hooks/useScalePlayerAudio";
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
  hearingCell?: HearingFretCell | null;
  flashedMidi: number | null;
  activeRiffHighlight?: ActiveRiffHighlight | null;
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
  hearingCell = null,
  flashedMidi,
  activeRiffHighlight = null,
  onToggleNeckLock,
  onPlayFretNote,
}: FretboardProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [hoveredCell, setHoveredCell] = useState<{
    stringIndex: number;
    fret: number;
  } | null>(null);

  const preferFlats = useMemo(
    () => shouldUseFlats(rootPc, activeScale),
    [rootPc, activeScale],
  );

  const scalePitchSet = useMemo(
    () => new Set<PitchClass>(getScalePitchClasses(rootPc, activeScale)),
    [rootPc, activeScale],
  );

  // Drop-tuning octave mirror pair (7th <-> 5th on 7-string Drop A)
  const dropMirror = useMemo(() => getDropMirrorPair(tuning), [tuning]);
  const isMirrorActive = Boolean(display.mirrorFifthString && dropMirror);

  // Drop A 1-finger power chord barre (strings 7-6-5)
  const isDropBarreActive =
    (voicing === "power" || activeChord.quality === "power") &&
    hasDropPowerBarreTuning(tuning);
  const dropBarreFret = useMemo(
    () =>
      isDropBarreActive
        ? getDropBarreFretForPitchClass(activeChord.rootPc, tuning)
        : null,
    [activeChord.rootPc, isDropBarreActive, tuning],
  );

  // Scale-specific Color-Note Tension Targets (e.g. ♭2 -> 1 in Phrygian, 7 -> 1 in Harmonic Minor)
  const colorTargetByPc = useMemo(() => {
    if (!display.showColorTargets) {
      return null;
    }
    return new Map(
      getScaleColorTargets(rootPc, activeScale).map((t) => [t.pitchClass, t]),
    );
  }, [activeScale, display.showColorTargets, rootPc]);

  // Strings rendered top-to-bottom from HIGHEST pitch to LOWEST pitch (standard TAB layout)
  const displayStrings = useMemo(() => {
    const count = tuning.midiNotes.length;
    return [...tuning.midiNotes].reverse().map((midi, visualIdx) => ({
      visualIdx,
      stringIndex: count - 1 - visualIdx, // Low-to-high index matching tuning.midiNotes
      guitarNumber: visualIdx + 1,
      midi,
      openPc: midiToPitchClass(midi),
      noteName: midiToNoteName(midi, preferFlats),
      fullLabel: midiToNoteWithOctave(midi, preferFlats),
      // Gauge scales smoothly from top (thinnest) to bottom (thickest)
      thicknessPx:
        1.1 +
        (visualIdx / Math.max(1, count - 1)) *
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

  // Anti-overload overlay derived geometry
  const focusOverlay = display.focusOverlay;
  const safeIslandLower = Math.max(
    0,
    Math.min(tuning.stringCount - 2, display.islandLowerStringIdx),
  );
  const safeIslandStart = Math.max(
    0,
    Math.min(Math.max(0, totalFrets - 4), display.islandStartFret),
  );
  const safeChunkAnchor = Math.max(
    0,
    Math.min(Math.max(0, totalFrets - 5), display.chunkAnchorFret),
  );

  const chunkedPosition = useMemo(() => {
    if (focusOverlay !== "chunks") return null;
    return computeChunkedPosition({
      rootPc,
      scale: activeScale,
      tuning,
      anchorFret: safeChunkAnchor,
      maxFrets: totalFrets,
    });
  }, [activeScale, focusOverlay, rootPc, safeChunkAnchor, totalFrets, tuning]);

  const octaveData = useMemo(() => {
    if (focusOverlay !== "octaves") return null;
    return computeOctavePaths({
      rootPc,
      tuning,
      maxFrets: totalFrets,
    });
  }, [focusOverlay, rootPc, totalFrets, tuning]);

  // Helper: check whether (stringIndex, fret) is currently mirrored by hover or audio flash
  const isMirroredTwin = (stringIndex: number, fret: number): boolean => {
    if (!isMirrorActive || !dropMirror) return false;
    const partnerIdx =
      stringIndex === dropMirror.lowerStringIdx
        ? dropMirror.upperStringIdx
        : stringIndex === dropMirror.upperStringIdx
          ? dropMirror.lowerStringIdx
          : -1;
    if (partnerIdx === -1) return false;

    if (
      hoveredCell &&
      hoveredCell.stringIndex === partnerIdx &&
      hoveredCell.fret === fret
    ) {
      return true;
    }

    if (
      hearingCell &&
      hearingCell.stringIndex === partnerIdx &&
      hearingCell.fret === fret
    ) {
      return true;
    }

    const partnerMidi = (tuning.midiNotes[partnerIdx] ?? 0) + fret;
    if (flashedMidi === partnerMidi || hearingMidi === partnerMidi) {
      return true;
    }
    return false;
  };

  // Auto-scroll horizontally to keep active chord, barre, island, or chunked position centered when unlocked
  const scrollTargetCenterFret = useMemo(() => {
    if (focusOverlay === "island") {
      return Math.max(1, Math.min(totalFrets, safeIslandStart + 2));
    }
    if (focusOverlay === "chunks") {
      return Math.max(1, Math.min(totalFrets, safeChunkAnchor + 2));
    }
    if (dropBarreFret !== null) {
      return Math.max(1, Math.min(totalFrets, dropBarreFret === 0 ? 2 : dropBarreFret));
    }
    return Math.max(1, Math.min(totalFrets, positionBoxStart + 2));
  }, [
    dropBarreFret,
    focusOverlay,
    positionBoxStart,
    safeChunkAnchor,
    safeIslandStart,
    totalFrets,
  ]);

  useEffect(() => {
    if (neckLocked) {
      return;
    }
    const el = scrollRef.current;
    if (!el) {
      return;
    }
    const fretIdx = display.leftHanded
      ? totalFrets - scrollTargetCenterFret
      : scrollTargetCenterFret - 1;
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
  }, [
    display.leftHanded,
    minFretWidthPx,
    neckLocked,
    scrollTargetCenterFret,
    totalFrets,
  ]);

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
      <div className="relative flex flex-col">
        {/* Visual vertical rail linking 7th and 5th open strings when 5th String Mirror is active */}
        {isMirrorActive && dropMirror && (() => {
          const upperVisual = tuning.stringCount - 1 - dropMirror.upperStringIdx;
          const lowerVisual = tuning.stringCount - 1 - dropMirror.lowerStringIdx;
          const topPx = (upperVisual + 0.5) * rowHeightPx;
          const heightPx = Math.max(0, (lowerVisual - upperVisual) * rowHeightPx);
          return (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0.5 z-0 flex flex-col items-center justify-center"
              style={{ top: topPx, height: heightPx }}
            >
              <div className="h-full w-[2px] rounded-full bg-amber-400/70" />
              <span className="absolute -left-0.5 rounded bg-zinc-950 p-0.5 text-amber-400">
                <Link2 className="h-2.5 w-2.5" />
              </span>
            </div>
          );
        })()}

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
          let style = info.inScale
            ? getMarkerStyle(
                info,
                fretboardView,
                palette,
                display.colourByDegree,
                display.moneyNotes,
              )
            : null;

          const isLinkedString =
            isMirrorActive &&
            dropMirror !== null &&
            (str.stringIndex === dropMirror.lowerStringIdx ||
              str.stringIndex === dropMirror.upperStringIdx);
          const mirrorGlow = isMirroredTwin(str.stringIndex, 0);

          // Apply anti-overload overlay styling to open strings
          if (focusOverlay === "island") {
            const inIslandString =
              str.stringIndex === safeIslandLower ||
              str.stringIndex === safeIslandLower + 1;
            const inIslandFret = safeIslandStart === 0;
            if (style && (!inIslandString || !inIslandFret)) {
              style = { ...style, opacity: 0.16 };
            }
          } else if (focusOverlay === "chunks" && chunkedPosition) {
            const row = chunkedPosition.byString.get(str.stringIndex);
            const inChunk = Boolean(row && row.frets.includes(0));
            if (row && inChunk) {
              style = {
                borderColor: row.style.color,
                backgroundColor: row.style.fill,
                textColor: row.style.text,
                borderWidth: 2.3,
                opacity: 1,
              };
            } else if (style) {
              style = { ...style, opacity: 0.16 };
            }
          } else if (focusOverlay === "inlays") {
            if (style) {
              style = { ...style, opacity: 0.22 };
            }
          } else if (focusOverlay === "octaves") {
            const isScaleRoot = str.openPc === rootPc;
            if (isScaleRoot) {
              style = {
                borderColor: "#4ade80",
                backgroundColor: "rgba(74, 222, 128, 0.28)",
                textColor: "#dcfce7",
                borderWidth: 2.5,
                opacity: 1,
              };
            } else if (style) {
              style = { ...style, opacity: 0.18 };
            }
          }

          const isCellGlowing =
            hearingCell !== null &&
            hearingCell.stringIndex === str.stringIndex &&
            hearingCell.fret === 0;
          const isGlowing =
            isCellGlowing ||
            hearingMidi === str.midi ||
            flashedMidi === str.midi;
          const isOpenBarreString =
            dropBarreFret === 0 && str.stringIndex <= 2;
          const isOpenRiffLead = Boolean(
            activeRiffHighlight?.lead &&
              activeRiffHighlight.lead.stringIndex === str.stringIndex &&
              activeRiffHighlight.lead.fret === 0,
          );
          const isOpenRiffHarmony = Boolean(
            activeRiffHighlight?.harmony &&
              activeRiffHighlight.harmony.stringIndex === str.stringIndex &&
              activeRiffHighlight.harmony.fret === 0,
          );
          const openColorTarget =
            info.inScale && colorTargetByPc
              ? colorTargetByPc.get(str.openPc) ?? null
              : null;

          if (openColorTarget && style && style.opacity > 0.35) {
            style = {
              ...style,
              borderColor: "#fb7185",
              backgroundColor: "rgba(251, 113, 133, 0.28)",
              textColor: "#ffe4e6",
              borderWidth: 2.5,
              opacity: 1,
            };
          }

          return (
            <div
              key={`open-${str.visualIdx}-${str.midi}`}
              className="relative z-[1] flex items-center justify-center"
              style={{ height: rowHeightPx }}
            >
              <button
                type="button"
                onClick={() => onPlayFretNote(str.midi)}
                onMouseEnter={() =>
                  setHoveredCell({ stringIndex: str.stringIndex, fret: 0 })
                }
                onMouseLeave={() => setHoveredCell(null)}
                aria-label={`Open string ${str.fullLabel}`}
                title={
                  isOpenBarreString
                    ? `Open string ${str.fullLabel} (1-Finger Drop Barre ${activeChord.symbol}) — click to hear`
                    : openColorTarget
                      ? `Open string ${str.fullLabel} · Color Target: ${openColorTarget.cue}`
                      : isLinkedString
                        ? `Open string ${str.fullLabel} (Linked Mirror String) — click to hear`
                        : `Open string ${str.fullLabel} — click to hear`
                }
                style={
                  isOpenRiffLead
                    ? {
                        borderColor: "#22d3ee",
                        backgroundColor: "rgba(34, 211, 238, 0.34)",
                        borderWidth: 2.5,
                        color: "#ffffff",
                        opacity: 1,
                      }
                    : isOpenRiffHarmony
                      ? {
                          borderColor: "#e879f9",
                          backgroundColor: "rgba(232, 121, 249, 0.34)",
                          borderWidth: 2.5,
                          color: "#ffffff",
                          opacity: 1,
                        }
                      : isGlowing
                        ? {
                            borderColor: "#ffffff",
                            backgroundColor: "rgba(255, 255, 255, 0.24)",
                            borderWidth: 2.5,
                            color: "#ffffff",
                            opacity: 1,
                          }
                        : isOpenBarreString
                          ? {
                              borderColor: "#f59e0b",
                              backgroundColor: "rgba(245, 158, 11, 0.28)",
                              borderWidth: 2.5,
                              color: "#fef3c7",
                              opacity: 1,
                            }
                          : style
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
                  info.inScale ||
                  isGlowing ||
                  isOpenBarreString ||
                  isOpenRiffLead ||
                  isOpenRiffHarmony ||
                  (focusOverlay === "octaves" && str.openPc === rootPc)
                    ? info.isSquare || isOpenBarreString
                      ? "rounded-[6px] border-solid"
                      : "rounded-full border-solid"
                    : "rounded-full text-zinc-500 hover:text-zinc-300"
                } ${
                  isOpenRiffLead
                    ? "ring-2 ring-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.85)] scale-110"
                    : isOpenRiffHarmony
                      ? "ring-2 ring-fuchsia-300 shadow-[0_0_16px_rgba(232,121,249,0.85)] scale-110"
                      : isGlowing
                        ? "ring-2 ring-white shadow-[0_0_16px_rgba(255,255,255,0.9)] scale-110"
                        : isOpenBarreString
                          ? "ring-2 ring-amber-400/80 shadow-[0_0_14px_rgba(245,158,11,0.55)]"
                          : mirrorGlow
                            ? "ring-2 ring-amber-400 shadow-[0_0_14px_rgba(251,191,36,0.75)] scale-110"
                            : openColorTarget
                              ? "ring-2 ring-rose-400/70 shadow-[0_0_12px_rgba(251,113,133,0.45)]"
                              : isLinkedString
                                ? "ring-1 ring-amber-400/50"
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
                  const isInlayHighlight =
                    focusOverlay === "inlays" && isInlayFret;
                  return (
                    <div
                      key={`col-${fret}`}
                      className={`relative h-full border-r border-zinc-800/80 ${
                        isInlayHighlight
                          ? "bg-emerald-500/[0.08]"
                          : isInlayFret
                            ? "bg-zinc-900/45"
                            : "bg-transparent"
                      }`}
                    >
                      {/* Center pearl neck inlays */}
                      {display.showNeckInlays &&
                        SINGLE_INLAY_FRETS.has(fret) && (
                          <span
                            className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full shadow-sm ${
                              isInlayHighlight
                                ? "bg-emerald-300 ring-2 ring-emerald-400/40"
                                : "bg-zinc-200/80"
                            }`}
                            style={{ top: singleInlayTopPx }}
                          />
                        )}
                      {display.showNeckInlays &&
                        DOUBLE_INLAY_FRETS.has(fret) && (
                          <>
                            <span
                              className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full shadow-sm ${
                                isInlayHighlight
                                  ? "bg-emerald-300 ring-2 ring-emerald-400/40"
                                  : "bg-zinc-200/80"
                              }`}
                              style={{ top: doubleInlayTop1Px }}
                            />
                            <span
                              className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full shadow-sm ${
                                isInlayHighlight
                                  ? "bg-emerald-300 ring-2 ring-emerald-400/40"
                                  : "bg-zinc-200/80"
                              }`}
                              style={{ top: doubleInlayTop2Px }}
                            />
                          </>
                        )}
                    </div>
                  );
                })}
              </div>

              {/* One-Finger Drop A Power Chord Barre Frame (Strings 7–6–5) */}
              {dropBarreFret !== null &&
                dropBarreFret >= 1 &&
                dropBarreFret <= totalFrets &&
                (() => {
                  const colIdx = display.leftHanded
                    ? totalFrets - dropBarreFret
                    : dropBarreFret - 1;
                  const upperVisualIdx = tuning.stringCount - 3; // String 5 (index 2)
                  return (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute z-[1] rounded-xl border-2 border-amber-400/85 bg-amber-400/15 shadow-[0_0_20px_rgba(245,158,11,0.28)]"
                      style={{
                        left: `calc(${(colIdx / totalFrets) * 100}% + 4px)`,
                        width: `calc(${(1 / totalFrets) * 100}% - 8px)`,
                        top: upperVisualIdx * rowHeightPx + 3,
                        height: rowHeightPx * 3 - 6,
                      }}
                    >
                      <span className="absolute -top-5 left-1/2 -translate-x-1/2 rounded-full border border-amber-400/70 bg-zinc-950/95 px-2 py-0.5 font-mono text-[9px] font-bold text-amber-200 whitespace-nowrap shadow">
                        1-Finger Barre · {activeChord.symbol} (Fr {dropBarreFret})
                      </span>
                    </div>
                  );
                })()}

              {/* 2-String Island Isolation highlight frame */}
              {focusOverlay === "island" && (() => {
                const startGridFret = Math.max(1, safeIslandStart);
                const endGridFret = Math.min(totalFrets, safeIslandStart + 4);
                const spanCols = Math.max(1, endGridFret - startGridFret + 1);
                const leftColIdx = display.leftHanded
                  ? totalFrets - endGridFret
                  : startGridFret - 1;
                const upperVisualIdx =
                  tuning.stringCount - 1 - (safeIslandLower + 1);
                return (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute z-[1] rounded-xl border-2 border-teal-400/70 bg-teal-400/[0.07] shadow-[0_0_24px_rgba(45,212,191,0.14)]"
                    style={{
                      left: `${(leftColIdx / totalFrets) * 100}%`,
                      width: `${(spanCols / totalFrets) * 100}%`,
                      top: upperVisualIdx * rowHeightPx + 2,
                      height: rowHeightPx * 2 - 4,
                    }}
                  />
                );
              })()}

              {/* Chunked Position B-String Bump divider */}
              {focusOverlay === "chunks" &&
                chunkedPosition &&
                chunkedPosition.bBumpLowerStringIndices.map((lowerIdx) => {
                  // Boundary between lowerIdx (G string) and lowerIdx + 1 (B string)
                  const upperVisualIdx = tuning.stringCount - 1 - (lowerIdx + 1);
                  const yPx = (upperVisualIdx + 1) * rowHeightPx;
                  const anchorFretForBadge = Math.max(
                    1,
                    Math.min(totalFrets - 2, safeChunkAnchor + 1),
                  );
                  const anchorColIdx = display.leftHanded
                    ? totalFrets - anchorFretForBadge
                    : anchorFretForBadge - 1;
                  const badgeLeftPct = Math.max(
                    2,
                    Math.min(82, (anchorColIdx / totalFrets) * 100),
                  );
                  return (
                    <div
                      key={`b-bump-${lowerIdx}`}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 z-[3]"
                      style={{ top: yPx }}
                    >
                      <div className="w-full border-t border-dashed border-rose-400/75" />
                      <span
                        className="absolute -translate-y-1/2 rounded-full border border-rose-400/60 bg-zinc-950/95 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-rose-200 whitespace-nowrap shadow"
                        style={{ left: `${badgeLeftPct}%` }}
                      >
                        B-String Bump (+1 fret)
                      </span>
                    </div>
                  );
                })}

              {/* Root & Octave Pathfinder SVG geometric shortcuts */}
              {focusOverlay === "octaves" && octaveData && (
                <svg
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-[1] h-full w-full overflow-visible"
                >
                  {octaveData.segments.map((seg, idx) => {
                    // Skip nut-to-nut (0 -> 0) since nut column shows mirror link directly
                    if (seg.fromFret === 0 && seg.toFret === 0) {
                      return null;
                    }
                    const fretToXPct = (fret: number) => {
                      if (fret === 0) {
                        return display.leftHanded ? 100 : 0;
                      }
                      const colIdx = display.leftHanded
                        ? totalFrets - fret
                        : fret - 1;
                      return ((colIdx + 0.5) / totalFrets) * 100;
                    };
                    const strToYPx = (sIdx: number) =>
                      (tuning.stringCount - 1 - sIdx + 0.5) * rowHeightPx;

                    const x1Pct = fretToXPct(seg.fromFret);
                    const y1 = strToYPx(seg.fromStringIdx);
                    const x2Pct = fretToXPct(seg.toFret);
                    const y2 = strToYPx(seg.toStringIdx);
                    const midXPct = (x1Pct + x2Pct) / 2;
                    const midY = (y1 + y2) / 2;

                    const stroke =
                      seg.kind === "drop-mirror"
                        ? "#fbbf24"
                        : seg.kind === "b-bump"
                          ? "#38bdf8"
                          : "#34d399";

                    return (
                      <g key={`oct-${idx}`} opacity={0.82}>
                        <line
                          x1={`${x1Pct}%`}
                          y1={y1}
                          x2={`${x2Pct}%`}
                          y2={y2}
                          stroke={stroke}
                          strokeWidth={seg.kind === "drop-mirror" ? 2.2 : 1.7}
                          strokeDasharray={
                            seg.kind === "drop-mirror" ? "4 3" : "5 3"
                          }
                        />
                        <text
                          x={`${midXPct}%`}
                          y={midY - 3}
                          textAnchor="middle"
                          fill={stroke}
                          fontSize="9"
                          fontWeight="700"
                          fontFamily="ui-monospace, SFMono-Regular, monospace"
                        >
                          {seg.shortLabel}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              )}

              {/* Horizontal string lines */}
              <div className="pointer-events-none absolute inset-0 flex flex-col">
                {displayStrings.map((str) => {
                  const isLinkedStr =
                    isMirrorActive &&
                    dropMirror !== null &&
                    (str.stringIndex === dropMirror.lowerStringIdx ||
                      str.stringIndex === dropMirror.upperStringIdx);
                  const isDimmedByIsland =
                    focusOverlay === "island" &&
                    str.stringIndex !== safeIslandLower &&
                    str.stringIndex !== safeIslandLower + 1;
                  return (
                    <div
                      key={`line-${str.visualIdx}`}
                      className="flex items-center"
                      style={{ height: rowHeightPx }}
                    >
                      <div
                        className={`w-full transition-colors ${
                          isLinkedStr ? "bg-amber-400/55" : "bg-zinc-700/75"
                        }`}
                        style={{
                          height: `${str.thicknessPx}px`,
                          opacity: isDimmedByIsland ? 0.25 : 1,
                        }}
                      />
                    </div>
                  );
                })}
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

                      const isCellGlowing =
                        hearingCell !== null &&
                        hearingCell.stringIndex === str.stringIndex &&
                        hearingCell.fret === fret;
                      const isExactGlowing =
                        isCellGlowing ||
                        hearingMidi === midi ||
                        flashedMidi === midi;
                      const isHearingPcGlow =
                        hearingCell === null &&
                        hearingMidi !== null &&
                        midiToPitchClass(hearingMidi) === notePc &&
                        fret >= positionBoxStart - 1 &&
                        fret <= positionBoxStart + 6;
                      const mirrorGlow = isMirroredTwin(str.stringIndex, fret);
                      const isGlowing = isExactGlowing || isHearingPcGlow;
                      const isRiffLead = Boolean(
                        activeRiffHighlight?.lead &&
                          activeRiffHighlight.lead.stringIndex ===
                            str.stringIndex &&
                          activeRiffHighlight.lead.fret === fret,
                      );
                      const isRiffHarmony = Boolean(
                        activeRiffHighlight?.harmony &&
                          activeRiffHighlight.harmony.stringIndex ===
                            str.stringIndex &&
                          activeRiffHighlight.harmony.fret === fret,
                      );
                      const isInDropBarreCell =
                        dropBarreFret !== null &&
                        dropBarreFret === fret &&
                        str.stringIndex <= 2;

                      // Inlay Dot Overlay or live chromatic Riff / Barre highlight on out-of-scale frets
                      if (!info.inScale) {
                        const showInlaySkip =
                          focusOverlay === "inlays" &&
                          STANDARD_INLAY_FRETS.has(fret);
                        const showChromaticNode =
                          isRiffLead || isRiffHarmony || isInDropBarreCell;
                        return (
                          <button
                            key={`cell-${str.visualIdx}-${fret}`}
                            type="button"
                            onClick={() => onPlayFretNote(midi)}
                            onMouseEnter={() =>
                              setHoveredCell({
                                stringIndex: str.stringIndex,
                                fret,
                              })
                            }
                            onMouseLeave={() => setHoveredCell(null)}
                            aria-label={`${midiToNoteWithOctave(midi, preferFlats)}, fret ${fret}`}
                            className="group flex h-full w-full items-center justify-center focus:outline-none touch-manipulation"
                          >
                            {showChromaticNode ? (
                              <span
                                style={{
                                  width: markerSizePx,
                                  height: markerSizePx,
                                  borderColor: isRiffLead
                                    ? "#22d3ee"
                                    : isRiffHarmony
                                      ? "#e879f9"
                                      : "#f59e0b",
                                  backgroundColor: isRiffLead
                                    ? "rgba(34, 211, 238, 0.34)"
                                    : isRiffHarmony
                                      ? "rgba(232, 121, 249, 0.34)"
                                      : "rgba(245, 158, 11, 0.25)",
                                  borderWidth: 2.5,
                                  color: "#ffffff",
                                }}
                                className={`inline-flex items-center justify-center border-solid text-[11px] font-bold leading-none transition-transform duration-150 ${
                                  isInDropBarreCell
                                    ? "rounded-[7px]"
                                    : "rounded-full"
                                } ${
                                  isRiffLead
                                    ? "ring-2 ring-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.85)] scale-110"
                                    : isRiffHarmony
                                      ? "ring-2 ring-fuchsia-300 shadow-[0_0_16px_rgba(232,121,249,0.85)] scale-110"
                                      : "ring-1 ring-amber-400/70"
                                }`}
                              >
                                {fret}
                              </span>
                            ) : showInlaySkip ? (
                              <span
                                title={`Skip fret ${fret} (${midiToNoteName(midi, preferFlats)} — outside scale)`}
                                className={`inline-flex h-5 w-5 items-center justify-center rounded-full border border-zinc-800/90 bg-zinc-950/90 text-[10px] font-bold text-zinc-600 transition-all ${
                                  isExactGlowing
                                    ? "border-white text-white scale-125"
                                    : "group-hover:border-zinc-600 group-hover:text-zinc-400"
                                }`}
                              >
                                ×
                              </span>
                            ) : (
                              <span
                                className={`h-2.5 w-2.5 rounded-full transition-all ${
                                  isExactGlowing
                                    ? "bg-white ring-2 ring-white shadow-[0_0_14px_rgba(255,255,255,0.9)] scale-150"
                                    : mirrorGlow
                                      ? "bg-amber-400 ring-2 ring-amber-400/70 scale-125"
                                      : "bg-transparent group-hover:bg-zinc-600/50"
                                }`}
                              />
                            )}
                          </button>
                        );
                      }

                      let markerStyle = getMarkerStyle(
                        info,
                        fretboardView,
                        palette,
                        display.colourByDegree,
                        display.moneyNotes,
                      );

                      let overrideLabelText: string | null = null;
                      let shapeClass = info.isSquare
                        ? "rounded-[7px]"
                        : "rounded-full";

                      // Apply active Anti-Overload Focus Overlay transformations
                      if (focusOverlay === "island") {
                        const inIslandString =
                          str.stringIndex === safeIslandLower ||
                          str.stringIndex === safeIslandLower + 1;
                        const inIslandFret =
                          fret >= safeIslandStart &&
                          fret <= safeIslandStart + 4;
                        if (!inIslandString || !inIslandFret) {
                          markerStyle = {
                            ...markerStyle,
                            opacity: 0.14,
                          };
                        } else if (notePc === rootPc) {
                          markerStyle = {
                            ...markerStyle,
                            borderColor: "#2dd4bf",
                            backgroundColor: "rgba(45, 212, 191, 0.25)",
                            textColor: "#ccfbf1",
                            borderWidth: 2.5,
                            opacity: 1,
                          };
                        }
                      } else if (focusOverlay === "chunks" && chunkedPosition) {
                        const row = chunkedPosition.byString.get(
                          str.stringIndex,
                        );
                        const inChunk = Boolean(row && row.frets.includes(fret));
                        if (row && inChunk) {
                          const isScaleRoot = notePc === rootPc;
                          markerStyle = {
                            borderColor: row.style.color,
                            backgroundColor: isScaleRoot
                              ? row.style.color
                              : row.style.fill,
                            textColor: isScaleRoot ? "#09090b" : row.style.text,
                            borderWidth: isScaleRoot ? 2.5 : 2.2,
                            opacity: 1,
                          };
                          shapeClass = isScaleRoot
                            ? "rounded-[7px]"
                            : "rounded-full";
                          if (labelMode === "off") {
                            overrideLabelText = String(fret);
                          }
                        } else {
                          markerStyle = {
                            ...markerStyle,
                            opacity: 0.16,
                          };
                        }
                      } else if (focusOverlay === "inlays") {
                        const onInlay = STANDARD_INLAY_FRETS.has(fret);
                        if (onInlay) {
                          const isScaleRoot = notePc === rootPc;
                          markerStyle = {
                            borderColor: isScaleRoot ? "#fbbf24" : "#34d399",
                            backgroundColor: isScaleRoot
                              ? "rgba(251, 191, 36, 0.26)"
                              : "rgba(52, 211, 153, 0.22)",
                            textColor: isScaleRoot ? "#fef3c7" : "#d1fae5",
                            borderWidth: 2.4,
                            opacity: 1,
                          };
                          if (labelMode === "off") {
                            overrideLabelText = info.noteName;
                          }
                        } else {
                          markerStyle = {
                            ...markerStyle,
                            opacity: 0.16,
                          };
                        }
                      } else if (focusOverlay === "octaves") {
                        const isScaleRoot = notePc === rootPc;
                        if (isScaleRoot) {
                          markerStyle = {
                            borderColor: "#4ade80",
                            backgroundColor: "rgba(74, 222, 128, 0.28)",
                            textColor: "#dcfce7",
                            borderWidth: 2.6,
                            opacity: 1,
                          };
                          shapeClass = "rounded-[7px]";
                          if (labelMode === "off") {
                            overrideLabelText = String(fret);
                          }
                        } else {
                          markerStyle = {
                            ...markerStyle,
                            opacity: 0.2,
                          };
                        }
                      }

                      // Apply Color-Note Targeter emphasis (when not dimmed out by an isolation overlay)
                      const colorTarget =
                        colorTargetByPc && markerStyle.opacity > 0.35
                          ? colorTargetByPc.get(notePc) ?? null
                          : null;
                      if (colorTarget) {
                        markerStyle = {
                          ...markerStyle,
                          borderColor: "#fb7185",
                          backgroundColor: "rgba(251, 113, 133, 0.28)",
                          textColor: "#ffe4e6",
                          borderWidth: 2.5,
                          opacity: 1,
                        };
                        if (labelMode === "off" && overrideLabelText === null) {
                          overrideLabelText = colorTarget.shortBadge;
                        }
                      }

                      if (isInDropBarreCell) {
                        markerStyle = {
                          ...markerStyle,
                          borderColor: "#f59e0b",
                          backgroundColor: "rgba(245, 158, 11, 0.3)",
                          textColor: "#fef3c7",
                          borderWidth: 2.6,
                          opacity: 1,
                        };
                        shapeClass = "rounded-[7px]";
                      }

                      const labelText =
                        isRiffLead || isRiffHarmony
                          ? String(fret)
                          : overrideLabelText !== null
                            ? overrideLabelText
                            : labelMode === "degrees"
                              ? info.degreeLabel
                              : labelMode === "names"
                                ? info.noteName
                                : labelMode === "frets"
                                  ? String(fret)
                                  : "";

                      return (
                        <button
                          key={`cell-${str.visualIdx}-${fret}`}
                          type="button"
                          onClick={() => onPlayFretNote(midi)}
                          onMouseEnter={() =>
                            setHoveredCell({
                              stringIndex: str.stringIndex,
                              fret,
                            })
                          }
                          onMouseLeave={() => setHoveredCell(null)}
                          aria-label={`${midiToNoteWithOctave(midi, preferFlats)}, degree ${info.degreeLabel}, fret ${fret}`}
                          title={
                            colorTarget
                              ? `${midiToNoteWithOctave(midi, preferFlats)} · ${info.degreeLabel} · fret ${fret} · Color Target: ${colorTarget.cue}`
                              : `${midiToNoteWithOctave(midi, preferFlats)} · ${info.degreeLabel} · fret ${fret}`
                          }
                          className="group flex h-full w-full items-center justify-center focus:outline-none touch-manipulation"
                        >
                          <span
                            style={{
                              width: markerSizePx,
                              height: markerSizePx,
                              borderColor: isRiffLead
                                ? "#22d3ee"
                                : isRiffHarmony
                                  ? "#e879f9"
                                  : isGlowing
                                    ? "#ffffff"
                                    : mirrorGlow
                                      ? "#fbbf24"
                                      : markerStyle.borderColor,
                              backgroundColor: isRiffLead
                                ? "rgba(34, 211, 238, 0.34)"
                                : isRiffHarmony
                                  ? "rgba(232, 121, 249, 0.34)"
                                  : isGlowing
                                    ? "rgba(255,255,255,0.22)"
                                    : mirrorGlow
                                      ? "rgba(251, 191, 36, 0.28)"
                                      : markerStyle.backgroundColor,
                              borderWidth:
                                isRiffLead ||
                                isRiffHarmony ||
                                isGlowing ||
                                mirrorGlow
                                  ? 2.5
                                  : markerStyle.borderWidth,
                              color:
                                isRiffLead || isRiffHarmony || isGlowing
                                  ? "#ffffff"
                                  : mirrorGlow
                                    ? "#fef3c7"
                                    : markerStyle.textColor,
                              opacity:
                                isRiffLead ||
                                isRiffHarmony ||
                                isGlowing ||
                                mirrorGlow
                                  ? 1
                                  : markerStyle.opacity,
                            }}
                            className={`inline-flex items-center justify-center border-solid text-[11px] font-bold leading-none transition-transform duration-150 group-hover:scale-110 group-active:scale-95 ${shapeClass} ${
                              isRiffLead
                                ? "ring-2 ring-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.85)] scale-110"
                                : isRiffHarmony
                                  ? "ring-2 ring-fuchsia-300 shadow-[0_0_16px_rgba(232,121,249,0.85)] scale-110"
                                  : isGlowing
                                    ? "ring-2 ring-white/80 shadow-[0_0_16px_rgba(255,255,255,0.85)] scale-110"
                                    : mirrorGlow
                                      ? "ring-2 ring-amber-400/80 shadow-[0_0_14px_rgba(251,191,36,0.75)] scale-110"
                                      : colorTarget
                                        ? "ring-2 ring-rose-400/70 shadow-[0_0_12px_rgba(251,113,133,0.45)]"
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
