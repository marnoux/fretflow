/**
 * Renderer-agnostic fretboard model for the Play tab.
 *
 * Resolves, for every (string, fret) cell, how it should look at rest: colours,
 * opacity, shape, label, tooltip, plus focus-overlay geometry. Both the flat 2D
 * board and the 3D "player's view" board render from this one model so their
 * note styling can never drift apart.
 *
 * Transient highlights (audio playback glow, riff steps, hover mirror) are resolved
 * separately by {@link getCellHighlight}, because they change many times per second.
 */
import type {
  ChordVoicing,
  DegreeReferenceMode,
  DiatonicChord,
  FretboardDisplaySettings,
  FretboardLabelMode,
  FretboardPalette,
  FretboardViewMode,
  PitchClass,
  ScaleDefinition,
  ScaleDegree,
  TargetDegree,
  TuningConfig,
} from "../types/scalePlayer";
import {
  classifyFretNote,
  computePositionBoxStart,
  formatRootName,
  getScalePitchClasses,
  shouldUseFlats,
  type FretNoteClassification,
} from "./musicTheory";
import {
  STANDARD_INLAY_FRETS,
  computeChunkedPosition,
  computeOctavePaths,
  getDropBarreFretForPitchClass,
  getDropMirrorPair,
  getMaxChunkAnchorFret,
  getScaleColorTargets,
  hasDropPowerBarreTuning,
  type ChunkedPositionResult,
  type DropMirrorPair,
  type OctavePathSegment,
  type ScaleColorTarget,
} from "./dropAMetalTheory";
import type { ActiveRiffHighlight } from "./riffSequencerEngine";
import {
  midiToNoteName,
  midiToNoteWithOctave,
  midiToPitchClass,
} from "./tunings";

// ------------------------------------------------------------------ Styles

export interface MarkerStyle {
  borderColor: string;
  backgroundColor: string;
  textColor: string;
  borderWidth: number;
  opacity: number;
}

export interface PaletteColors {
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

export const FRETBOARD_PALETTES: Record<FretboardPalette, PaletteColors> = {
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

export const DEGREE_COLORS: Record<
  ScaleDegree,
  { border: string; fill: string; text: string }
> = {
  "1": {
    border: "#4ade80",
    fill: "rgba(74, 222, 128, 0.24)",
    text: "#86efac",
  },
  "2": {
    border: "#2dd4bf",
    fill: "rgba(45, 212, 191, 0.22)",
    text: "#99f6e4",
  },
  "3": {
    border: "#facc15",
    fill: "rgba(250, 204, 21, 0.22)",
    text: "#fef08a",
  },
  "4": {
    border: "#fb923c",
    fill: "rgba(251, 146, 60, 0.22)",
    text: "#fdba74",
  },
  "5": {
    border: "#38bdf8",
    fill: "rgba(56, 189, 248, 0.22)",
    text: "#7dd3fc",
  },
  "6": {
    border: "#818cf8",
    fill: "rgba(129, 140, 248, 0.22)",
    text: "#c7d2fe",
  },
  "7": {
    border: "#c084fc",
    fill: "rgba(192, 132, 252, 0.24)",
    text: "#e9d5ff",
  },
};

/** Colours for transient highlight states, shared by the 2D and 3D boards. */
export const HIGHLIGHT_COLORS = {
  riffLead: {
    border: "#22d3ee",
    fill: "rgba(34, 211, 238, 0.34)",
    text: "#ffffff",
  },
  riffHarmony: {
    border: "#e879f9",
    fill: "rgba(232, 121, 249, 0.34)",
    text: "#ffffff",
  },
  glow: { border: "#ffffff", fill: "rgba(255,255,255,0.22)", text: "#ffffff" },
  mirror: {
    border: "#fbbf24",
    fill: "rgba(251, 191, 36, 0.28)",
    text: "#fef3c7",
  },
  barre: {
    border: "#f59e0b",
    fill: "rgba(245, 158, 11, 0.25)",
    text: "#ffffff",
  },
} as const;

export const ALL_SCALE_DEGREES: readonly ScaleDegree[] = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
];

/**
 * Returns the chord-relative pentatonic scale degrees for the active chord:
 * - Minor / diminished chords (♭3): 1, 3 (♭3), 4, 5, 7 (♭7)
 * - Major / dominant / sus chords:  1, 2, 3, 5, 6
 */
export function getPentatonicDegreesForChord(
  activeChord: DiatonicChord,
  scalePitchClasses: ReadonlySet<PitchClass>,
): readonly ScaleDegree[] {
  const { root, third } = activeChord.fullArpeggioPcs;
  if (third !== null) {
    const thirdDiff = (third - root + 12) % 12;
    return thirdDiff === 3
      ? ["1", "3", "4", "5", "7"]
      : ["1", "2", "3", "5", "6"];
  }
  const hasMinorThird = scalePitchClasses.has(((root + 3) % 12) as PitchClass);
  const hasMajorThird = scalePitchClasses.has(((root + 4) % 12) as PitchClass);
  return hasMinorThird && !hasMajorThird
    ? ["1", "3", "4", "5", "7"]
    : ["1", "2", "3", "5", "6"];
}

/**
 * Returns the 5-note pentatonic scale degrees (major 1-2-3-5-6 or minor 1-♭3-4-5-♭7)
 * relative to either the active scale ("scale" mode) or active chord ("chord" mode).
 */
export function getPentatonicDegrees(params: {
  degreeReference: DegreeReferenceMode;
  activeScale: ScaleDefinition;
  activeChord: DiatonicChord;
  scalePitchClasses: ReadonlySet<PitchClass>;
}): readonly ScaleDegree[] {
  const { degreeReference, activeScale, activeChord, scalePitchClasses } = params;
  if (degreeReference === "chord") {
    return getPentatonicDegreesForChord(activeChord, scalePitchClasses);
  }
  if (activeScale.intervals.length <= 5) {
    return ALL_SCALE_DEGREES;
  }
  const hasMinorThird = activeScale.intervals.includes(3);
  const hasMajorThird = activeScale.intervals.includes(4);
  return hasMinorThird && !hasMajorThird
    ? ["1", "3", "4", "5", "7"]
    : ["1", "2", "3", "5", "6"];
}

export interface ScaleDegreeLegendItem {
  degree: ScaleDegree;
  degreeLabel: string;
  noteName: string;
  isChordTone: boolean;
  isTriadTone: boolean;
  isTarget: boolean;
  isAvoid: boolean;
  isVisible: boolean;
  /** Visual colours for the chip when visible (and dot colour when hidden) */
  borderColor: string;
  fillColor: string;
  textColor: string;
  accentColor: string;
}

export interface ScaleDegreeLegendResult {
  items: ScaleDegreeLegendItem[];
  presentDegrees: readonly ScaleDegree[];
  /** Effective custom degree filter if active and overlapping the scale, else null */
  activeCustomDegrees: readonly ScaleDegree[] | null;
  /** True when the current filter matches the active chord's 1-3-5 triad (for highlighting the Triad preset) */
  isTriadPresetActive: boolean;
  /** True when the current filter matches the pentatonic preset */
  isPentatonicPresetActive: boolean;
  /** True when Safe preset is active without custom degree overrides */
  isSafePresetActive: boolean;
  /** True when All preset is active without custom degree overrides */
  isAllPresetActive: boolean;
}

/**
 * Computes the ordered 7-degree legend and active filter state for the current
 * scale, chord, voicing, view mode, degree reference, and custom degree filter.
 * Shared by DegreeFilterBar and buildFretboardModel so UI and board never drift.
 */
export function buildScaleDegreeLegend(params: {
  rootPc: PitchClass;
  activeScale: ScaleDefinition;
  activeChord: DiatonicChord;
  voicing: ChordVoicing;
  targetDegree: TargetDegree;
  fretboardView: FretboardViewMode;
  display: Pick<
    FretboardDisplaySettings,
    | "palette"
    | "colourByDegree"
    | "moneyNotes"
    | "degreeReference"
    | "visibleDegrees"
  >;
}): ScaleDegreeLegendResult {
  const {
    rootPc,
    activeScale,
    activeChord,
    voicing,
    targetDegree,
    fretboardView,
    display,
  } = params;

  const degreeReference = display.degreeReference;
  const referenceRootPc =
    degreeReference === "chord" ? activeChord.rootPc : rootPc;
  const preferFlats = shouldUseFlats(rootPc, activeScale);
  const scalePitchSet = new Set<PitchClass>(
    getScalePitchClasses(rootPc, activeScale),
  );
  const palette = FRETBOARD_PALETTES[display.palette];

  // Include scale pitch classes plus any chord tones in activeChord.pitchClasses
  const candidatePcs = new Set<PitchClass>(scalePitchSet);
  for (const pc of activeChord.pitchClasses) {
    candidatePcs.add(pc);
  }

  // Group classifications by reference-relative scale degree (1..7)
  const byDegree = new Map<ScaleDegree, FretNoteClassification[]>();
  const sortedPcs = [...candidatePcs].sort(
    (a, b) =>
      ((a - referenceRootPc + 12) % 12) - ((b - referenceRootPc + 12) % 12),
  );

  for (const pc of sortedPcs) {
    const info = classifyFretNote({
      notePc: pc,
      fret: 0,
      scaleRootPc: rootPc,
      scalePitchClasses: scalePitchSet,
      scaleIntervals: activeScale.intervals,
      activeChord,
      voicing,
      targetDegree,
      positionBoxStart: 0,
      preferFlats,
      degreeReference,
    });
    if (!info.inScale || !info.scaleDegree) continue;
    const list = byDegree.get(info.scaleDegree);
    if (list) list.push(info);
    else byDegree.set(info.scaleDegree, [info]);
  }

  const presentDegrees = ALL_SCALE_DEGREES.filter((d) => byDegree.has(d));
  const presentSet = new Set<ScaleDegree>(presentDegrees);

  const customFiltered = display.visibleDegrees
    ? display.visibleDegrees.filter((d) => presentSet.has(d))
    : null;
  const activeCustomDegrees =
    customFiltered && customFiltered.length > 0 ? customFiltered : null;
  const customSet = activeCustomDegrees ? new Set(activeCustomDegrees) : null;

  const pentatonicList = getPentatonicDegrees({
    degreeReference,
    activeScale,
    activeChord,
    scalePitchClasses: scalePitchSet,
  });
  const pentatonicSet = new Set<ScaleDegree>(pentatonicList);

  const effectiveStyleMode: "all" | "safe" =
    customSet === null && fretboardView === "safe" ? "safe" : "all";

  const items: ScaleDegreeLegendItem[] = presentDegrees.map((degree) => {
    const group = byDegree.get(degree)!;
    // Prefer chord tone entry when a rare 8-note scale maps two pcs to one degree
    const primary = group.find((g) => g.isMoneyNote) ?? group[0]!;
    const isChordTone = group.some((g) => g.isMoneyNote);
    const isTriadTone = group.some(
      (g) =>
        g.chordDegree === "1" ||
        g.chordDegree === "3" ||
        g.chordDegree === "5",
    );
    const isTarget = group.some((g) => g.role === "target");
    const isAvoid =
      effectiveStyleMode === "safe" &&
      !isChordTone &&
      group.every((g) => g.role === "avoid");

    let isVisible: boolean;
    if (customSet !== null) {
      isVisible = customSet.has(degree);
    } else if (fretboardView === "chord") {
      isVisible = isChordTone;
    } else if (fretboardView === "pentatonic") {
      isVisible = pentatonicSet.has(degree);
    } else {
      isVisible = true;
    }

    const activeStyle = getMarkerStyle(
      primary,
      effectiveStyleMode,
      palette,
      display.colourByDegree,
      display.moneyNotes,
    );
    const accentStyle = getMarkerStyle(
      primary,
      "all",
      palette,
      display.colourByDegree,
      display.moneyNotes,
    );

    const degreeLabel = group.map((g) => g.degreeLabel).join("/");
    const noteName = group.map((g) => g.noteName).join("/");

    return {
      degree,
      degreeLabel,
      noteName,
      isChordTone,
      isTriadTone,
      isTarget,
      isAvoid,
      isVisible,
      borderColor: activeStyle.borderColor,
      fillColor:
        isChordTone && display.moneyNotes
          ? activeStyle.backgroundColor
          : "rgba(24, 24, 27, 0.8)",
      textColor: activeStyle.textColor,
      accentColor: accentStyle.borderColor,
    };
  });

  const visibleDegreesList = items
    .filter((i) => i.isVisible)
    .map((i) => i.degree);
  const triadFromChord = items
    .filter((i) => i.isTriadTone)
    .map((i) => i.degree);
  const triadTarget =
    triadFromChord.length > 0
      ? triadFromChord
      : (["1", "3", "5"] as const).filter((d) => presentSet.has(d));
  const sameAs = (target: readonly ScaleDegree[]) =>
    visibleDegreesList.length === target.length &&
    target.every((d) => visibleDegreesList.includes(d));

  const isTriadPresetActive =
    (customSet === null &&
      fretboardView === "chord" &&
      voicing === "triad") ||
    (customSet !== null && sameAs(triadTarget));
  const isPentatonicPresetActive =
    customSet === null && fretboardView === "pentatonic";
  const isSafePresetActive = customSet === null && fretboardView === "safe";
  const isAllPresetActive = customSet === null && fretboardView === "all";

  return {
    items,
    presentDegrees,
    activeCustomDegrees,
    isTriadPresetActive,
    isPentatonicPresetActive,
    isSafePresetActive,
    isAllPresetActive,
  };
}

function getMarkerStyle(
  info: FretNoteClassification,
  styleMode: "all" | "safe",
  palette: PaletteColors,
  colourByDegree: boolean,
  moneyNotes: boolean,
): MarkerStyle {
  // "All" styling (also used by Chord, Pentatonic, and custom degree filters):
  // full neck at full visibility (no avoid-note or position-box dimming).
  // With colourByDegree on, every chord-relative degree (1–7) gets its own colour:
  // active chord tones render as bold squares, other scale degrees as coloured circles.
  if (styleMode === "all") {
    if (colourByDegree && info.scaleDegree) {
      const deg = DEGREE_COLORS[info.scaleDegree];
      if (info.isMoneyNote) {
        return {
          borderColor: deg.border,
          backgroundColor: moneyNotes ? deg.fill : "#09090b",
          textColor: deg.text,
          borderWidth: info.role === "target" ? 2.5 : 2.2,
          opacity: 1,
        };
      }
      return {
        borderColor: deg.border,
        backgroundColor: "#09090b",
        textColor: deg.text,
        borderWidth: 1.75,
        opacity: 0.95,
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

    return {
      borderColor: palette.safeBorder,
      backgroundColor: "#09090b",
      textColor: palette.safeText,
      borderWidth: 1.6,
      opacity: 0.95,
    };
  }

  // "Safe" mode: show chord tones & target across the full neck, safe passing bright grey, avoid dim
  if (
    colourByDegree &&
    info.scaleDegree &&
    (info.role === "target" || info.role === "chord-tone")
  ) {
    const deg = DEGREE_COLORS[info.scaleDegree];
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

// ------------------------------------------------------------------ Model types

export interface FretboardStringModel {
  /** 0 = top row of the 2D board (highest-pitched string) */
  visualIdx: number;
  /** Low-to-high index matching tuning.midiNotes (0 = thickest string) */
  stringIndex: number;
  /** Guitar string number (1 = thinnest) */
  guitarNumber: number;
  midi: number;
  openPc: PitchClass;
  noteName: string;
  fullLabel: string;
  /** Visual gauge, thin (top) to thick (bottom) */
  thicknessPx: number;
  /** True when this string is part of the active Drop A octave mirror pair */
  isLinkedString: boolean;
  /** True when the 2-String Island overlay dims this string */
  isDimmedByIsland: boolean;
}

export interface FretCellModel {
  stringIndex: number;
  visualIdx: number;
  /** 0 = open string (nut column) */
  fret: number;
  midi: number;
  notePc: PitchClass;
  noteName: string;
  noteWithOctave: string;
  degreeLabel: string;
  inScale: boolean;
  /** Resting marker style; null when the cell has no scale marker */
  style: MarkerStyle | null;
  shape: "round" | "square";
  /** Resting label text ("" = no label) */
  label: string;
  colorTarget: ScaleColorTarget | null;
  /** Part of the 1-finger Drop A power-chord barre (strings 7-6-5) */
  isDropBarreCell: boolean;
  /** Out-of-scale fret shown as an "×" skip marker in the Inlay Dots overlay */
  showInlaySkip: boolean;
  title: string | undefined;
  ariaLabel: string;
}

export interface FretboardModelParams {
  rootPc: PitchClass;
  activeScale: ScaleDefinition;
  activeChord: DiatonicChord;
  tuning: TuningConfig;
  voicing: ChordVoicing;
  fretboardView: FretboardViewMode;
  labelMode: FretboardLabelMode;
  targetDegree: TargetDegree;
  display: FretboardDisplaySettings;
}

export interface FretboardModel {
  preferFlats: boolean;
  totalFrets: number;
  /** Strings in visual order: highest pitch first */
  strings: FretboardStringModel[];
  /** cells[visualIdx][fret], fret 0..totalFrets */
  cells: FretCellModel[][];
  positionBoxStart: number;
  /** Fret the view should centre on (auto-scroll / camera follow target) */
  focusFret: number;
  dropMirror: DropMirrorPair | null;
  isMirrorActive: boolean;
  /** Fret of the active 1-finger Drop A barre (0 = open strings), or null */
  dropBarreFret: number | null;
  focusOverlay: FretboardDisplaySettings["focusOverlay"];
  /** Clamped 1-, 2-, or 3-String Island geometry when the island overlay is active */
  island: {
    lowerStringIdx: number;
    stringSpan: number;
    startFret: number;
    endFret: number;
  } | null;
  /** Clamped chunk anchor and 3NPS result when the chunks overlay is active */
  chunkAnchorFret: number;
  chunkedPosition: ChunkedPositionResult | null;
  octaveSegments: OctavePathSegment[] | null;
  /** Symbol of the active chord (e.g. "A5"), for overlay badges */
  chordSymbol: string;
}

// ------------------------------------------------------------------ Builder

const DIM_OPEN_ISLAND = 0.16;

export function buildFretboardModel(params: FretboardModelParams): FretboardModel {
  const {
    rootPc,
    activeScale,
    activeChord,
    tuning,
    voicing,
    fretboardView,
    labelMode,
    targetDegree,
    display,
  } = params;

  const preferFlats = shouldUseFlats(rootPc, activeScale);
  const scalePitchSet = new Set<PitchClass>(
    getScalePitchClasses(rootPc, activeScale),
  );
  const palette = FRETBOARD_PALETTES[display.palette];
  const totalFrets = display.fretCount;

  const dropMirror = getDropMirrorPair(tuning);
  const isMirrorActive = Boolean(display.mirrorFifthString && dropMirror);

  const isDropBarreActive =
    (voicing === "power" || activeChord.quality === "power") &&
    hasDropPowerBarreTuning(tuning);
  const dropBarreFret = isDropBarreActive
    ? getDropBarreFretForPitchClass(activeChord.rootPc, tuning)
    : null;

  const colorTargetByPc = display.showColorTargets
    ? new Map(
        getScaleColorTargets(rootPc, activeScale).map((t) => [t.pitchClass, t]),
      )
    : null;

  const positionBoxStart = computePositionBoxStart(
    activeChord.rootPc,
    tuning.midiNotes,
    totalFrets,
  );

  const focusOverlay = display.focusOverlay;
  const safeIslandSpan = Math.min(
    tuning.stringCount,
    display.islandStringSpan === 1
      ? 1
      : display.islandStringSpan === 3
        ? 3
        : 2,
  );
  const safeIslandLower = Math.max(
    0,
    Math.min(tuning.stringCount - safeIslandSpan, display.islandLowerStringIdx),
  );
  const safeIslandStart = Math.max(
    0,
    Math.min(Math.max(0, totalFrets - 4), display.islandStartFret),
  );
  const isFullSingleStringIsland = safeIslandSpan === 1;
  const safeChunkAnchor = Math.max(
    0,
    Math.min(getMaxChunkAnchorFret(totalFrets), display.chunkAnchorFret),
  );

  const chunkedPosition =
    focusOverlay === "chunks"
      ? computeChunkedPosition({
          rootPc,
          scale: activeScale,
          tuning,
          anchorFret: safeChunkAnchor,
          maxFrets: totalFrets,
        })
      : null;

  const octaveSegments =
    focusOverlay === "octaves"
      ? computeOctavePaths({ rootPc, tuning, maxFrets: totalFrets }).segments
      : null;

  let focusFret: number;
  if (focusOverlay === "island") {
    focusFret = isFullSingleStringIsland
      ? Math.round(totalFrets / 2)
      : Math.max(1, Math.min(totalFrets, safeIslandStart + 2));
  } else if (focusOverlay === "chunks") {
    focusFret = Math.max(1, Math.min(totalFrets, safeChunkAnchor + 2));
  } else if (dropBarreFret !== null) {
    focusFret = Math.max(
      1,
      Math.min(totalFrets, dropBarreFret === 0 ? 2 : dropBarreFret),
    );
  } else {
    focusFret = Math.max(1, Math.min(totalFrets, positionBoxStart + 2));
  }

  const count = tuning.midiNotes.length;
  const strings: FretboardStringModel[] = [...tuning.midiNotes]
    .reverse()
    .map((midi, visualIdx) => {
      const stringIndex = count - 1 - visualIdx;
      return {
        visualIdx,
        stringIndex,
        guitarNumber: visualIdx + 1,
        midi,
        openPc: midiToPitchClass(midi),
        noteName: midiToNoteName(midi, preferFlats),
        fullLabel: midiToNoteWithOctave(midi, preferFlats),
        thicknessPx:
          1.1 +
          (visualIdx / Math.max(1, count - 1)) *
            (tuning.stringCount >= 7 ? 2.4 : 2.0),
        isLinkedString:
          isMirrorActive &&
          dropMirror !== null &&
          (stringIndex === dropMirror.lowerStringIdx ||
            stringIndex === dropMirror.upperStringIdx),
        isDimmedByIsland:
          focusOverlay === "island" &&
          (stringIndex < safeIslandLower ||
            stringIndex >= safeIslandLower + safeIslandSpan),
      };
    });

  const degreeReference = display.degreeReference;
  const scaleRootName = formatRootName(rootPc, activeScale);
  const showChordRelativeContext =
    degreeReference === "chord" && activeChord.rootPc !== rootPc;

  const classify = (notePc: PitchClass, fret: number) =>
    classifyFretNote({
      notePc,
      fret,
      scaleRootPc: rootPc,
      scalePitchClasses: scalePitchSet,
      scaleIntervals: activeScale.intervals,
      activeChord,
      voicing,
      targetDegree,
      positionBoxStart,
      preferFlats,
      degreeReference,
    });

  // Resolve degree visibility filter (custom visibleDegrees overrides preset)
  const presentScaleDegrees = new Set<ScaleDegree>();
  for (const pc of scalePitchSet) {
    const info = classify(pc, 0);
    if (info.scaleDegree) presentScaleDegrees.add(info.scaleDegree);
  }
  for (const pc of activeChord.pitchClasses) {
    const info = classify(pc, 0);
    if (info.scaleDegree) presentScaleDegrees.add(info.scaleDegree);
  }
  const filteredCustom = display.visibleDegrees
    ? display.visibleDegrees.filter((d) => presentScaleDegrees.has(d))
    : null;
  const customVisibleSet =
    filteredCustom && filteredCustom.length > 0
      ? new Set<ScaleDegree>(filteredCustom)
      : null;
  const pentatonicVisibleSet =
    customVisibleSet === null && fretboardView === "pentatonic"
      ? new Set<ScaleDegree>(
          getPentatonicDegrees({
            degreeReference,
            activeScale,
            activeChord,
            scalePitchClasses: scalePitchSet,
          }),
        )
      : null;
  const effectiveStyleMode: "all" | "safe" =
    customVisibleSet === null && fretboardView === "safe" ? "safe" : "all";

  const isNoteVisible = (info: FretNoteClassification): boolean => {
    if (!info.inScale) return false;
    if (customVisibleSet !== null) {
      return info.scaleDegree !== null && customVisibleSet.has(info.scaleDegree);
    }
    if (fretboardView === "chord") {
      return info.isMoneyNote;
    }
    if (pentatonicVisibleSet !== null) {
      return (
        info.scaleDegree !== null && pentatonicVisibleSet.has(info.scaleDegree)
      );
    }
    return true;
  };

  const buildOpenCell = (str: FretboardStringModel): FretCellModel => {
    const info = classify(str.openPc, 0);
    const visible = isNoteVisible(info);
    let style: MarkerStyle | null = visible
      ? getMarkerStyle(
          info,
          effectiveStyleMode,
          palette,
          display.colourByDegree,
          display.moneyNotes,
        )
      : null;

    if (style && focusOverlay === "island") {
      const inIslandString =
        str.stringIndex >= safeIslandLower &&
        str.stringIndex < safeIslandLower + safeIslandSpan;
      const inIslandFret = isFullSingleStringIsland || safeIslandStart === 0;
      if (!inIslandString || !inIslandFret) {
        style = { ...style, opacity: DIM_OPEN_ISLAND };
      }
    } else if (style && focusOverlay === "chunks" && chunkedPosition) {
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
      } else {
        style = { ...style, opacity: 0.16 };
      }
    } else if (style && focusOverlay === "inlays") {
      style = { ...style, opacity: 0.22 };
    } else if (style && focusOverlay === "octaves") {
      if (str.openPc === rootPc) {
        style = {
          borderColor: "#4ade80",
          backgroundColor: "rgba(74, 222, 128, 0.28)",
          textColor: "#dcfce7",
          borderWidth: 2.5,
          opacity: 1,
        };
      } else {
        style = { ...style, opacity: 0.18 };
      }
    }

    const colorTarget =
      style && visible && colorTargetByPc
        ? colorTargetByPc.get(str.openPc) ?? null
        : null;
    if (colorTarget && style && style.opacity > 0.35) {
      style = {
        ...style,
        borderColor: "#fb7185",
        backgroundColor: "rgba(251, 113, 133, 0.28)",
        textColor: "#ffe4e6",
        borderWidth: 2.5,
        opacity: 1,
      };
    }

    const isDropBarreCell = dropBarreFret === 0 && str.stringIndex <= 2;
    if (isDropBarreCell) {
      style = {
        borderColor: "#f59e0b",
        backgroundColor: "rgba(245, 158, 11, 0.28)",
        textColor: "#fef3c7",
        borderWidth: 2.5,
        opacity: 1,
      };
    }

    return {
      stringIndex: str.stringIndex,
      visualIdx: str.visualIdx,
      fret: 0,
      midi: str.midi,
      notePc: str.openPc,
      noteName: str.noteName,
      noteWithOctave: str.fullLabel,
      degreeLabel: info.degreeLabel,
      inScale: info.inScale,
      style,
      shape: info.isSquare || isDropBarreCell ? "square" : "round",
      label: str.noteName,
      colorTarget,
      isDropBarreCell,
      showInlaySkip: false,
      title: isDropBarreCell
        ? `Open string ${str.fullLabel} (1-Finger Drop Barre ${activeChord.symbol}) — click to hear`
        : colorTarget
          ? `Open string ${str.fullLabel} · Color Target: ${colorTarget.cue}`
          : effectiveStyleMode === "safe" && info.role === "avoid"
            ? `Open string ${str.fullLabel} · ${info.degreeLabel} (avoid over ${activeChord.symbol}) — click to hear`
            : str.isLinkedString
              ? `Open string ${str.fullLabel} (Linked Mirror String) — click to hear`
              : `Open string ${str.fullLabel} — click to hear`,
      ariaLabel: `Open string ${str.fullLabel}`,
    };
  };

  const buildFrettedCell = (
    str: FretboardStringModel,
    fret: number,
  ): FretCellModel => {
    const midi = str.midi + fret;
    const notePc = midiToPitchClass(midi);
    const info = classify(notePc, fret);
    const noteWithOctave = midiToNoteWithOctave(midi, preferFlats);
    const isDropBarreCell =
      dropBarreFret !== null && dropBarreFret === fret && str.stringIndex <= 2;

    const base = {
      stringIndex: str.stringIndex,
      visualIdx: str.visualIdx,
      fret,
      midi,
      notePc,
      noteName: midiToNoteName(midi, preferFlats),
      noteWithOctave,
      degreeLabel: info.degreeLabel,
      isDropBarreCell,
    };

    if (!isNoteVisible(info)) {
      return {
        ...base,
        inScale: info.inScale,
        style: null,
        shape: isDropBarreCell ? "square" : "round",
        label: String(fret),
        colorTarget: null,
        showInlaySkip:
          !info.inScale &&
          focusOverlay === "inlays" &&
          STANDARD_INLAY_FRETS.has(fret),
        title: undefined,
        ariaLabel: `${noteWithOctave}, fret ${fret}`,
      };
    }

    let style = getMarkerStyle(
      info,
      effectiveStyleMode,
      palette,
      display.colourByDegree,
      display.moneyNotes,
    );
    let overrideLabelText: string | null = null;
    let shape: "round" | "square" = info.isSquare ? "square" : "round";

    if (focusOverlay === "island") {
      const inIslandString =
        str.stringIndex >= safeIslandLower &&
        str.stringIndex < safeIslandLower + safeIslandSpan;
      const inIslandFret =
        isFullSingleStringIsland ||
        (fret >= safeIslandStart && fret <= safeIslandStart + 4);
      if (!inIslandString || !inIslandFret) {
        style = { ...style, opacity: 0.14 };
      } else if (notePc === rootPc && !display.colourByDegree) {
        style = {
          ...style,
          borderColor: "#2dd4bf",
          backgroundColor: "rgba(45, 212, 191, 0.25)",
          textColor: "#ccfbf1",
          borderWidth: 2.5,
          opacity: 1,
        };
      }
    } else if (focusOverlay === "chunks" && chunkedPosition) {
      const row = chunkedPosition.byString.get(str.stringIndex);
      const inChunk = Boolean(row && row.frets.includes(fret));
      if (row && inChunk) {
        const isScaleRoot = notePc === rootPc;
        style = {
          borderColor: row.style.color,
          backgroundColor: isScaleRoot ? row.style.color : row.style.fill,
          textColor: isScaleRoot ? "#09090b" : row.style.text,
          borderWidth: isScaleRoot ? 2.5 : 2.2,
          opacity: 1,
        };
        shape = isScaleRoot ? "square" : "round";
        if (labelMode === "off") {
          overrideLabelText = String(fret);
        }
      } else {
        style = { ...style, opacity: 0.16 };
      }
    } else if (focusOverlay === "inlays") {
      if (STANDARD_INLAY_FRETS.has(fret)) {
        const isScaleRoot = notePc === rootPc;
        style = {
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
        style = { ...style, opacity: 0.16 };
      }
    } else if (focusOverlay === "octaves") {
      if (notePc === rootPc) {
        style = {
          borderColor: "#4ade80",
          backgroundColor: "rgba(74, 222, 128, 0.28)",
          textColor: "#dcfce7",
          borderWidth: 2.6,
          opacity: 1,
        };
        shape = "square";
        if (labelMode === "off") {
          overrideLabelText = String(fret);
        }
      } else {
        style = { ...style, opacity: 0.2 };
      }
    }

    // Color-Note Targeter emphasis (when not dimmed out by an isolation overlay)
    const colorTarget =
      colorTargetByPc && style.opacity > 0.35
        ? colorTargetByPc.get(notePc) ?? null
        : null;
    if (colorTarget) {
      style = {
        ...style,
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

    if (isDropBarreCell) {
      style = {
        ...style,
        borderColor: "#f59e0b",
        backgroundColor: "rgba(245, 158, 11, 0.3)",
        textColor: "#fef3c7",
        borderWidth: 2.6,
        opacity: 1,
      };
      shape = "square";
    }

    const label =
      overrideLabelText !== null
        ? overrideLabelText
        : labelMode === "degrees"
          ? info.degreeLabel
          : labelMode === "names"
            ? info.noteName
            : labelMode === "frets"
              ? String(fret)
              : "";

    const degreeContext = showChordRelativeContext
      ? `${info.degreeLabel} over ${activeChord.symbol}`
      : info.degreeLabel;

    return {
      ...base,
      inScale: true,
      style,
      shape,
      label,
      colorTarget,
      showInlaySkip: false,
      title: colorTarget
        ? showChordRelativeContext
          ? `${noteWithOctave} · ${degreeContext} · fret ${fret} · Scale Color Target (${colorTarget.degreeLabel} of ${scaleRootName}): ${colorTarget.cue}`
          : `${noteWithOctave} · ${info.degreeLabel} · fret ${fret} · Color Target: ${colorTarget.cue}`
        : effectiveStyleMode === "safe" && info.role === "avoid"
          ? `${noteWithOctave} · ${info.degreeLabel} (avoid over ${activeChord.symbol}) · fret ${fret}`
          : `${noteWithOctave} · ${degreeContext} · fret ${fret}`,
      ariaLabel: `${noteWithOctave}, degree ${degreeContext}, fret ${fret}`,
    };
  };

  const cells = strings.map((str) => {
    const row: FretCellModel[] = [buildOpenCell(str)];
    for (let fret = 1; fret <= totalFrets; fret += 1) {
      row.push(buildFrettedCell(str, fret));
    }
    return row;
  });

  return {
    preferFlats,
    totalFrets,
    strings,
    cells,
    positionBoxStart,
    focusFret,
    dropMirror,
    isMirrorActive,
    dropBarreFret,
    focusOverlay,
    island:
      focusOverlay === "island"
        ? {
            lowerStringIdx: safeIslandLower,
            stringSpan: safeIslandSpan,
            startFret: isFullSingleStringIsland ? 0 : safeIslandStart,
            endFret: isFullSingleStringIsland
              ? totalFrets
              : Math.min(totalFrets, safeIslandStart + 4),
          }
        : null,
    chunkAnchorFret: safeChunkAnchor,
    chunkedPosition,
    octaveSegments,
    chordSymbol: activeChord.symbol,
  };
}

// ------------------------------------------------------------------ Position run

export interface PositionRunNote {
  stringIndex: number;
  fret: number;
  midi: number;
}

/**
 * Computes the visible scale frets and ascending/descending playback run along
 * a single string (respecting the active Chord / Pent / Safe / All or custom
 * degree filter) for horizontal 1-string scale practice.
 */
export function getSingleStringNotes(params: {
  rootPc: PitchClass;
  activeScale: ScaleDefinition;
  activeChord: DiatonicChord;
  tuning: TuningConfig;
  voicing: ChordVoicing;
  targetDegree: TargetDegree;
  fretboardView: FretboardViewMode;
  display: Pick<
    FretboardDisplaySettings,
    | "fretCount"
    | "palette"
    | "colourByDegree"
    | "moneyNotes"
    | "degreeReference"
    | "visibleDegrees"
  >;
  stringIndex: number;
}): { frets: number[]; playbackNotes: PositionRunNote[] } {
  const {
    rootPc,
    activeScale,
    activeChord,
    tuning,
    voicing,
    targetDegree,
    fretboardView,
    display,
    stringIndex,
  } = params;

  const safeIdx = Math.max(0, Math.min(tuning.stringCount - 1, stringIndex));
  const openMidi = tuning.midiNotes[safeIdx] ?? 40;
  const preferFlats = shouldUseFlats(rootPc, activeScale);
  const scalePitchSet = new Set<PitchClass>(
    getScalePitchClasses(rootPc, activeScale),
  );
  const legend = buildScaleDegreeLegend({
    rootPc,
    activeScale,
    activeChord,
    voicing,
    targetDegree,
    fretboardView,
    display,
  });
  const visibleDegreeSet = new Set<ScaleDegree>(
    legend.items.filter((i) => i.isVisible).map((i) => i.degree),
  );
  const useExactChordTones =
    legend.activeCustomDegrees === null && fretboardView === "chord";

  const up: PositionRunNote[] = [];
  for (let fret = 0; fret <= display.fretCount; fret += 1) {
    const midi = openMidi + fret;
    const notePc = midiToPitchClass(midi);
    const info = classifyFretNote({
      notePc,
      fret,
      scaleRootPc: rootPc,
      scalePitchClasses: scalePitchSet,
      scaleIntervals: activeScale.intervals,
      activeChord,
      voicing,
      targetDegree,
      positionBoxStart: 0,
      preferFlats,
      degreeReference: display.degreeReference,
    });
    if (!info.inScale) continue;
    const visible = useExactChordTones
      ? info.isMoneyNote
      : info.scaleDegree !== null && visibleDegreeSet.has(info.scaleDegree);
    if (visible) {
      up.push({ stringIndex: safeIdx, fret, midi });
    }
  }

  const frets = up.map((n) => n.fret);
  const playbackNotes =
    up.length < 2 ? up : [...up, ...up.slice(0, -1).reverse()];
  return { frets, playbackNotes };
}

/**
 * The notes of the position currently in focus, in the order a player would run
 * them: up from the lowest string, each pitch once, then back down.
 *
 * Uses the highlighted cells of the island / chunk overlays when they are on,
 * otherwise the in-scale notes of the active 5-fret position box.
 */
export function buildPositionRun(model: FretboardModel): PositionRunNote[] {
  const overlay = model.focusOverlay;
  const useHighlighted =
    overlay === "island" || (overlay === "chunks" && model.chunkedPosition !== null);
  const boxLo = model.positionBoxStart;
  const boxHi = model.positionBoxStart + 4;

  const candidates: PositionRunNote[] = [];
  for (const row of model.cells) {
    for (const cell of row) {
      if (!cell.inScale || !cell.style) continue;
      const include = useHighlighted
        ? cell.style.opacity > 0.35
        : cell.fret >= boxLo && cell.fret <= boxHi;
      if (include) {
        candidates.push({ stringIndex: cell.stringIndex, fret: cell.fret, midi: cell.midi });
      }
    }
  }

  // Lowest string first, frets ascending; skip pitches already played (they
  // repeat across neighbouring strings at the edges of the box)
  candidates.sort((a, b) => a.stringIndex - b.stringIndex || a.fret - b.fret);
  const up: PositionRunNote[] = [];
  for (const c of candidates) {
    const last = up[up.length - 1];
    if (!last || c.midi > last.midi) up.push(c);
  }
  if (up.length < 2) return up;
  return [...up, ...up.slice(0, -1).reverse()];
}

// ------------------------------------------------------------------ Transient highlights

export interface FretCellRef {
  stringIndex: number;
  fret: number;
}

export interface FretboardTransientState {
  hearingMidi: number | null;
  hearingCell: (FretCellRef & { midi: number }) | null;
  flashedMidi: number | null;
  activeRiffHighlight: ActiveRiffHighlight | null;
  hoveredCell: FretCellRef | null;
}

export interface CellHighlight {
  isRiffLead: boolean;
  isRiffHarmony: boolean;
  /** Exactly this cell/pitch is sounding */
  isExactGlowing: boolean;
  /** Exact glow, or (fretted cells only) same pitch class near the position box during "Hear the scale" */
  isGlowing: boolean;
  /** The Drop A octave-mirror twin of the hovered / sounding cell */
  mirrorGlow: boolean;
}

function isMirroredTwin(
  model: FretboardModel,
  tuning: TuningConfig,
  transient: FretboardTransientState,
  stringIndex: number,
  fret: number,
): boolean {
  const { dropMirror } = model;
  if (!model.isMirrorActive || !dropMirror) return false;
  const partnerIdx =
    stringIndex === dropMirror.lowerStringIdx
      ? dropMirror.upperStringIdx
      : stringIndex === dropMirror.upperStringIdx
        ? dropMirror.lowerStringIdx
        : -1;
  if (partnerIdx === -1) return false;

  const { hoveredCell, hearingCell, flashedMidi, hearingMidi } = transient;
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
  return flashedMidi === partnerMidi || hearingMidi === partnerMidi;
}

export function getCellHighlight(
  model: FretboardModel,
  tuning: TuningConfig,
  cell: FretCellModel,
  transient: FretboardTransientState,
): CellHighlight {
  const { hearingCell, hearingMidi, flashedMidi, activeRiffHighlight } =
    transient;
  const isCellGlowing =
    hearingCell !== null &&
    hearingCell.stringIndex === cell.stringIndex &&
    hearingCell.fret === cell.fret;
  const isExactGlowing =
    isCellGlowing || hearingMidi === cell.midi || flashedMidi === cell.midi;
  const isHearingPcGlow =
    cell.fret > 0 &&
    hearingCell === null &&
    hearingMidi !== null &&
    midiToPitchClass(hearingMidi) === cell.notePc &&
    cell.fret >= model.positionBoxStart - 1 &&
    cell.fret <= model.positionBoxStart + 6;

  return {
    isRiffLead: Boolean(
      activeRiffHighlight?.lead &&
        activeRiffHighlight.lead.stringIndex === cell.stringIndex &&
        activeRiffHighlight.lead.fret === cell.fret,
    ),
    isRiffHarmony: Boolean(
      activeRiffHighlight?.harmony &&
        activeRiffHighlight.harmony.stringIndex === cell.stringIndex &&
        activeRiffHighlight.harmony.fret === cell.fret,
    ),
    isExactGlowing,
    isGlowing: isExactGlowing || isHearingPcGlow,
    mirrorGlow: isMirroredTwin(
      model,
      tuning,
      transient,
      cell.stringIndex,
      cell.fret,
    ),
  };
}
