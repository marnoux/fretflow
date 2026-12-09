import type {
  PitchClass,
  ScaleDefinition,
  TuningConfig,
} from "../types/scalePlayer";
import { getScalePitchClasses, shouldUseFlats, formatPitchClass } from "./musicTheory";
import { midiToPitchClass } from "./tunings";

export const STANDARD_INLAY_FRETS = new Set([3, 5, 7, 9, 12, 15, 17, 19, 21, 24]);
export const FIRST_OCTAVE_INLAY_FRETS = [3, 5, 7, 9, 12] as const;

export interface DropACoreScaleMeta {
  scaleId: string;
  formula: string;
  vibe: string;
  genres: string;
  /** Characteristic tension semitones from root (used for color-note targeting) */
  colorIntervals: readonly {
    semitone: number;
    resolvesTo: number;
    cue: string;
  }[];
}

/**
 * Curated 5-scale Drop A Metal Core library (plus Blues b5 companion).
 */
export const DROP_A_CORE_SCALES: readonly DropACoreScaleMeta[] = [
  {
    scaleId: "aeolian",
    formula: "1 - 2 - ♭3 - 4 - 5 - ♭6 - ♭7",
    vibe: "Epic, melancholic, soaring",
    genres: "Melodeath · Metalcore",
    colorIntervals: [
      { semitone: 8, resolvesTo: 7, cue: "♭6 pulls heavy down to 5" },
      { semitone: 3, resolvesTo: 2, cue: "♭3 defines dark minor core" },
    ],
  },
  {
    scaleId: "phrygian",
    formula: "1 - ♭2 - ♭3 - 4 - 5 - ♭6 - ♭7",
    vibe: "Dark, claustrophobic, crushing",
    genres: "Djent · Deathcore · Thrash",
    colorIntervals: [
      { semitone: 1, resolvesTo: 0, cue: "♭2 half-step crush into 1" },
      { semitone: 8, resolvesTo: 7, cue: "♭6 dread pull to 5" },
    ],
  },
  {
    scaleId: "harmonic-minor",
    formula: "1 - 2 - ♭3 - 4 - 5 - ♭6 - 7",
    vibe: "Gothic, dramatic, neoclassical",
    genres: "Neoclassical · Symphonic · Melodeath",
    colorIntervals: [
      { semitone: 11, resolvesTo: 0, cue: "Major 7 bends/pulls up into 1" },
      { semitone: 8, resolvesTo: 7, cue: "Augmented 2nd leap ♭6 ↔ 7" },
    ],
  },
  {
    scaleId: "phrygian-dominant",
    formula: "1 - ♭2 - 3 - 4 - 5 - ♭6 - ♭7",
    vibe: "Exotic, evil, Egyptian/Spanish",
    genres: "Tech-Death · Progressive Metal",
    colorIntervals: [
      { semitone: 1, resolvesTo: 0, cue: "♭2 razor pull to 1" },
      { semitone: 4, resolvesTo: 5, cue: "Major 3 exotic leap over ♭2" },
    ],
  },
  {
    scaleId: "minor-pentatonic",
    formula: "1 - ♭3 - 4 - 5 - ♭7",
    vibe: "Grooving, heavy, punchy legato",
    genres: "Groove Metal · Breakdowns · Shred",
    colorIntervals: [
      { semitone: 3, resolvesTo: 0, cue: "♭3 minor anchor" },
      { semitone: 10, resolvesTo: 0, cue: "♭7 groove lead-in" },
    ],
  },
  {
    scaleId: "blues",
    formula: "1 - ♭3 - 4 - ♭5 - 5 - ♭7",
    vibe: "Gritty, nasty tritone bite",
    genres: "Sludge · Stoner · Breakdowns",
    colorIntervals: [
      { semitone: 6, resolvesTo: 5, cue: "♭5 tritone snarl" },
    ],
  },
] as const;

export const DROP_A_CORE_BY_ID: ReadonlyMap<string, DropACoreScaleMeta> = new Map(
  DROP_A_CORE_SCALES.map((item) => [item.scaleId, item]),
);

/**
 * Formats single-string fret numbers (0..12) for a scale when played on an open string
 * matching the scale root (e.g., 7th or 5th string A in Drop A).
 */
export function getSingleStringFretMap(scale: ScaleDefinition): string {
  const frets = [...scale.intervals, 12];
  return frets.join(", ");
}

export interface DropMirrorPair {
  /** Low-to-high index of the dropped bottom string (0 = 7th string in 7-str Drop A) */
  lowerStringIdx: number;
  /** Low-to-high index of the octave-linked upper string (2 = 5th string in 7-str Drop A) */
  upperStringIdx: number;
  /** Guitar string numbers (1 = thinnest, N = thickest) */
  lowerGuitarNumber: number;
  upperGuitarNumber: number;
  noteName: string;
}

/**
 * Detects whether the active tuning has a drop-octave mirror pair
 * (e.g., 7-string Drop A links 7th string A1 [idx 0] and 5th string A2 [idx 2];
 * 6-string Drop D links 6th string D2 [idx 0] and 4th string D3 [idx 2]).
 */
export function getDropMirrorPair(tuning: TuningConfig): DropMirrorPair | null {
  const { midiNotes, stringCount } = tuning;
  if (midiNotes.length < 3) {
    return null;
  }

  // Primary drop pattern: bottom string is exact octave below string index 2 (7th <-> 5th on 7-str)
  if (midiNotes[0] + 12 === midiNotes[2]) {
    const pc = midiToPitchClass(midiNotes[0]);
    return {
      lowerStringIdx: 0,
      upperStringIdx: 2,
      lowerGuitarNumber: stringCount,
      upperGuitarNumber: stringCount - 2,
      noteName: formatPitchClass(pc, false),
    };
  }

  // Fallback: check any pair where bottom string matches another string +12 semitones
  for (let i = 1; i < midiNotes.length; i += 1) {
    if (midiNotes[0] + 12 === midiNotes[i]) {
      const pc = midiToPitchClass(midiNotes[0]);
      return {
        lowerStringIdx: 0,
        upperStringIdx: i,
        lowerGuitarNumber: stringCount,
        upperGuitarNumber: stringCount - i,
        noteName: formatPitchClass(pc, false),
      };
    }
  }

  return null;
}

export interface FingerShapeGroupStyle {
  signature: string;
  fingerLabel: string;
  shortName: string;
  color: string;
  fill: string;
  text: string;
  badgeClass: string;
}

const SHAPE_STYLE_PALETTE: Record<string, Omit<FingerShapeGroupStyle, "signature">> = {
  "0-2-3": {
    fingerLabel: "1-3-4",
    shortName: "W–H",
    color: "#2dd4bf", // teal-400
    fill: "rgba(45, 212, 191, 0.22)",
    text: "#99f6e4",
    badgeClass: "border-teal-400/50 bg-teal-400/15 text-teal-200",
  },
  "0-2-4": {
    fingerLabel: "1-2-4 wide",
    shortName: "W–W",
    color: "#fbbf24", // amber-400
    fill: "rgba(251, 191, 36, 0.22)",
    text: "#fde68a",
    badgeClass: "border-amber-400/50 bg-amber-400/15 text-amber-200",
  },
  "0-1-3": {
    fingerLabel: "1-2-4",
    shortName: "H–W",
    color: "#a78bfa", // violet-400
    fill: "rgba(167, 139, 250, 0.24)",
    text: "#ddd6fe",
    badgeClass: "border-violet-400/50 bg-violet-400/15 text-violet-200",
  },
  "0-1-4": {
    fingerLabel: "1-2-4 stretch",
    shortName: "H–3",
    color: "#fb7185", // rose-400
    fill: "rgba(251, 113, 133, 0.24)",
    text: "#fecdd3",
    badgeClass: "border-rose-400/50 bg-rose-400/15 text-rose-200",
  },
  "0-3-4": {
    fingerLabel: "1-3-4 stretch",
    shortName: "3–H",
    color: "#f97316", // orange-500
    fill: "rgba(249, 115, 22, 0.24)",
    text: "#fed7aa",
    badgeClass: "border-orange-400/50 bg-orange-400/15 text-orange-200",
  },
  "0-3": {
    fingerLabel: "1-4",
    shortName: "m3",
    color: "#2dd4bf",
    fill: "rgba(45, 212, 191, 0.22)",
    text: "#99f6e4",
    badgeClass: "border-teal-400/50 bg-teal-400/15 text-teal-200",
  },
  "0-2": {
    fingerLabel: "1-3",
    shortName: "M2",
    color: "#fbbf24",
    fill: "rgba(251, 191, 36, 0.22)",
    text: "#fde68a",
    badgeClass: "border-amber-400/50 bg-amber-400/15 text-amber-200",
  },
};

const FALLBACK_CHUNK_STYLES: readonly Omit<FingerShapeGroupStyle, "signature">[] = [
  {
    fingerLabel: "Shape A",
    shortName: "Custom",
    color: "#38bdf8",
    fill: "rgba(56, 189, 248, 0.22)",
    text: "#bae6fd",
    badgeClass: "border-sky-400/50 bg-sky-400/15 text-sky-200",
  },
  {
    fingerLabel: "Shape B",
    shortName: "Custom",
    color: "#f472b6",
    fill: "rgba(244, 114, 182, 0.22)",
    text: "#fbcfe8",
    badgeClass: "border-pink-400/50 bg-pink-400/15 text-pink-200",
  },
  {
    fingerLabel: "Shape C",
    shortName: "Custom",
    color: "#a3e635",
    fill: "rgba(163, 230, 53, 0.22)",
    text: "#d9f99d",
    badgeClass: "border-lime-400/50 bg-lime-400/15 text-lime-200",
  },
];

export interface ChunkedStringRow {
  /** Low-to-high string index */
  stringIndex: number;
  guitarNumber: number;
  frets: number[];
  signature: string;
  fretLabel: string;
  style: FingerShapeGroupStyle;
  /** True when this string sits above a major-3rd tuning step (B-string bump) */
  isAfterBBump: boolean;
  /** True when this string mirrors the 5th string in a drop tuning */
  isDropMirror: boolean;
}

export interface ChunkedPositionResult {
  anchorFret: number;
  notesPerString: number;
  /** Map keyed by low-to-high stringIndex */
  byString: Map<number, ChunkedStringRow>;
  /** Ordered low-to-high rows */
  rows: ChunkedStringRow[];
  /** Low-to-high index of the lower string right before a B-string major-3rd jump (e.g. G string idx 4 -> B string idx 5) */
  bBumpLowerStringIndices: number[];
  /** Unique shape legend groups in order of appearance */
  legend: {
    signature: string;
    style: FingerShapeGroupStyle;
    guitarNumbers: number[];
    exampleFrets: string;
  }[];
}

function resolveShapeStyle(
  signature: string,
  fallbackMap: Map<string, Omit<FingerShapeGroupStyle, "signature">>,
): FingerShapeGroupStyle {
  const known = SHAPE_STYLE_PALETTE[signature];
  if (known) {
    return { signature, ...known };
  }
  let fb = fallbackMap.get(signature);
  if (!fb) {
    fb =
      FALLBACK_CHUNK_STYLES[fallbackMap.size % FALLBACK_CHUNK_STYLES.length] ??
      FALLBACK_CHUNK_STYLES[0];
    fallbackMap.set(signature, fb);
  }
  return { signature, ...fb };
}

/**
 * Computes a one-spot Chunked Position (3NPS for 7-note scales, 2NPS for 5-note pentatonics)
 * starting near `anchorFret`.
 *
 * On Drop A (7-string A-E-A-D-G-B-E), A Natural Minor at anchorFret=5 produces:
 * - Strings 7, 6, 5: 5-7-8 (1-3-4, teal)
 * - Strings 4, 3: 5-7-9 (1-2-4 wide, amber)
 * - B-string bump (+1 fret shift between G and B!)
 * - String 2: 6-8-10 (1-2-4 wide, amber)
 * - String 1: 7-8-10 (1-2-4, violet)
 */
export function computeChunkedPosition(params: {
  rootPc: PitchClass;
  scale: ScaleDefinition;
  tuning: TuningConfig;
  anchorFret: number;
  maxFrets: number;
}): ChunkedPositionResult {
  const { rootPc, scale, tuning, anchorFret, maxFrets } = params;
  const { midiNotes, stringCount } = tuning;
  const scalePcs = new Set(getScalePitchClasses(rootPc, scale));
  const notesPerString = scale.intervals.length <= 5 ? 2 : 3;

  // Detect B-string bump boundaries (interval of 4 semitones between adjacent strings)
  const bBumpLowerStringIndices: number[] = [];
  for (let i = 0; i < midiNotes.length - 1; i += 1) {
    if (midiNotes[i + 1] - midiNotes[i] === 4) {
      bBumpLowerStringIndices.push(i);
    }
  }
  const firstBBumpIdx =
    bBumpLowerStringIndices.length > 0 ? bBumpLowerStringIndices[0] : Infinity;

  const dropMirror = getDropMirrorPair(tuning);
  const startChainIdx =
    dropMirror && dropMirror.lowerStringIdx === 0 && midiNotes.length >= 3
      ? 1 // Start ascending 3NPS chain on 6th string (E2) in Drop A, then mirror 5th onto 7th!
      : 0;

  const fretsByString = new Map<number, number[]>();

  // Helper: collect N ascending scale MIDI notes starting >= minMidi
  const collectScaleMidis = (minMidi: number, count: number): number[] => {
    const out: number[] = [];
    let m = minMidi;
    const upperBound = minMidi + 24;
    while (out.length < count && m <= upperBound) {
      if (scalePcs.has(midiToPitchClass(m))) {
        out.push(m);
      }
      m += 1;
    }
    return out;
  };

  let nextMinMidi = midiNotes[startChainIdx] + Math.max(0, anchorFret);

  for (let sIdx = startChainIdx; sIdx < midiNotes.length; sIdx += 1) {
    const openMidi = midiNotes[sIdx];
    const pickedMidis = collectScaleMidis(nextMinMidi, notesPerString);
    const frets = pickedMidis
      .map((m) => m - openMidi)
      .filter((f) => f >= 0 && f <= maxFrets);

    if (frets.length > 0) {
      fretsByString.set(sIdx, frets);
      nextMinMidi = openMidi + frets[frets.length - 1] + 1;
    }
  }

  // Mirror upper drop-linked string frets (e.g., 5th string A2 -> 7th string A1) onto bottom string
  if (dropMirror && dropMirror.lowerStringIdx === 0) {
    const mirrorSourceFrets = fretsByString.get(dropMirror.upperStringIdx);
    if (mirrorSourceFrets && mirrorSourceFrets.length > 0) {
      fretsByString.set(0, [...mirrorSourceFrets]);
    } else {
      const openMidi = midiNotes[0];
      const picked = collectScaleMidis(openMidi + Math.max(0, anchorFret), notesPerString);
      fretsByString.set(
        0,
        picked.map((m) => m - openMidi).filter((f) => f >= 0 && f <= maxFrets),
      );
    }
  }

  const fallbackMap = new Map<string, Omit<FingerShapeGroupStyle, "signature">>();
  const byString = new Map<number, ChunkedStringRow>();
  const rows: ChunkedStringRow[] = [];

  for (let sIdx = 0; sIdx < midiNotes.length; sIdx += 1) {
    const frets = fretsByString.get(sIdx) ?? [];
    if (frets.length === 0) continue;
    const baseFret = frets[0];
    const signature = frets.map((f) => f - baseFret).join("-");
    const style = resolveShapeStyle(signature, fallbackMap);
    const row: ChunkedStringRow = {
      stringIndex: sIdx,
      guitarNumber: stringCount - sIdx,
      frets,
      signature,
      fretLabel: frets.join("-"),
      style,
      isAfterBBump: sIdx > firstBBumpIdx,
      isDropMirror: Boolean(dropMirror && sIdx === dropMirror.lowerStringIdx),
    };
    byString.set(sIdx, row);
    rows.push(row);
  }

  // Build deduplicated legend grouped by shape signature
  const legendMap = new Map<
    string,
    {
      signature: string;
      style: FingerShapeGroupStyle;
      guitarNumbers: number[];
      exampleFrets: string;
    }
  >();
  for (const row of rows) {
    const existing = legendMap.get(row.signature);
    if (existing) {
      existing.guitarNumbers.push(row.guitarNumber);
    } else {
      legendMap.set(row.signature, {
        signature: row.signature,
        style: row.style,
        guitarNumbers: [row.guitarNumber],
        exampleFrets: row.fretLabel,
      });
    }
  }

  return {
    anchorFret,
    notesPerString,
    byString,
    rows,
    bBumpLowerStringIndices,
    legend: Array.from(legendMap.values()),
  };
}

export interface OctavePathSegment {
  fromStringIdx: number;
  fromFret: number;
  toStringIdx: number;
  toFret: number;
  deltaFret: number;
  kind: "drop-mirror" | "standard" | "b-bump" | "other";
  shortLabel: string;
}

/**
 * Computes all geometric +2-string octave connectors between scale root anchors across the neck.
 * In Drop A (root A):
 * - 7th (0/12) -> 5th (0/12): +2 str, +0 fr (Drop Mirror)
 * - 6th (5/17) -> 4th (7/19): +2 str, +2 fr (Standard)
 * - 5th (0/12) -> 3rd (2/14): +2 str, +2 fr (Standard)
 * - 4th (7/19) -> 2nd (10/22): +2 str, +3 fr (B-String Bump)
 * - 3rd (2/14) -> 1st (5/17): +2 str, +3 fr (B-String Bump)
 */
export function computeOctavePaths(params: {
  rootPc: PitchClass;
  tuning: TuningConfig;
  maxFrets: number;
}): {
  anchorsByString: Map<number, number[]>;
  segments: OctavePathSegment[];
} {
  const { rootPc, tuning, maxFrets } = params;
  const { midiNotes } = tuning;
  const anchorsByString = new Map<number, number[]>();

  for (let sIdx = 0; sIdx < midiNotes.length; sIdx += 1) {
    const openMidi = midiNotes[sIdx];
    const frets: number[] = [];
    for (let f = 0; f <= maxFrets; f += 1) {
      if (midiToPitchClass(openMidi + f) === rootPc) {
        frets.push(f);
      }
    }
    anchorsByString.set(sIdx, frets);
  }

  const segments: OctavePathSegment[] = [];
  for (let sIdx = 0; sIdx + 2 < midiNotes.length; sIdx += 1) {
    const lowerOpen = midiNotes[sIdx];
    const upperOpen = midiNotes[sIdx + 2];
    const lowerFrets = anchorsByString.get(sIdx) ?? [];

    for (const fromFret of lowerFrets) {
      const targetMidi = lowerOpen + fromFret + 12;
      const toFret = targetMidi - upperOpen;
      if (toFret >= 0 && toFret <= maxFrets) {
        const deltaFret = toFret - fromFret;
        const kind: OctavePathSegment["kind"] =
          deltaFret === 0
            ? "drop-mirror"
            : deltaFret === 2
              ? "standard"
              : deltaFret === 3
                ? "b-bump"
                : "other";
        const shortLabel =
          deltaFret === 0
            ? "+0"
            : deltaFret > 0
              ? `+${deltaFret}`
              : `${deltaFret}`;
        segments.push({
          fromStringIdx: sIdx,
          fromFret,
          toStringIdx: sIdx + 2,
          toFret,
          deltaFret,
          kind,
          shortLabel,
        });
      }
    }
  }

  return { anchorsByString, segments };
}

export interface InlayStringAlignment {
  guitarNumber: number;
  openNoteName: string;
  hitFrets: { fret: number; noteName: string }[];
  skipFrets: { fret: number; noteName: string }[];
}

/**
 * Summarizes how the active scale aligns with the physical inlay dots (frets 3, 5, 7, 9, 12)
 * on the highest string (1st string) and lowest string (7th string) for quick landmark recall.
 */
export function computeInlayAlignmentSummaries(params: {
  rootPc: PitchClass;
  scale: ScaleDefinition;
  tuning: TuningConfig;
}): InlayStringAlignment[] {
  const { rootPc, scale, tuning } = params;
  const preferFlats = shouldUseFlats(rootPc, scale);
  const scaleSet = new Set(getScalePitchClasses(rootPc, scale));
  const indices =
    tuning.midiNotes.length >= 2
      ? [tuning.midiNotes.length - 1, 0] // High E (Str 1) + Low A (Str 7)
      : [0];

  return indices.map((sIdx) => {
    const openMidi = tuning.midiNotes[sIdx];
    const hitFrets: { fret: number; noteName: string }[] = [];
    const skipFrets: { fret: number; noteName: string }[] = [];

    for (const fret of FIRST_OCTAVE_INLAY_FRETS) {
      const pc = midiToPitchClass(openMidi + fret);
      const entry = { fret, noteName: formatPitchClass(pc, preferFlats) };
      if (scaleSet.has(pc)) {
        hitFrets.push(entry);
      } else {
        skipFrets.push(entry);
      }
    }

    return {
      guitarNumber: tuning.stringCount - sIdx,
      openNoteName: formatPitchClass(midiToPitchClass(openMidi), preferFlats),
      hitFrets,
      skipFrets,
    };
  });
}
