import type {
  FretCount,
  PitchClass,
  TuningConfig,
} from "../types/scalePlayer";
import type { MasteryFlames } from "../types/earTrainer";
import type {
  FretRangePreset,
  NoteMasteryRecord,
  NotePromptItem,
  NoteTrainerPersistedState,
} from "../types/noteTrainer";
import {
  FLAT_NAMES,
  SHARP_NAMES,
  midiToNoteName,
  midiToNoteWithOctave,
  midiToPitchClass,
} from "./tunings";
import { createEmptyNoteMasteryRecord } from "./noteTrainerDefaults";

export interface NoteSequenceEntry {
  id: string;
  pitchClass: PitchClass;
  label: string;
  preferFlats: boolean;
}

export interface FretRangeSpec {
  id: FretRangePreset;
  label: string;
  shortLabel: string;
  minFret: number;
  maxFret: number;
  displayFretCount: FretCount;
}

export const FRET_RANGE_SPECS: readonly FretRangeSpec[] = [
  {
    id: "1-12",
    label: "Frets 1–12 (One octave per string)",
    shortLabel: "1–12",
    minFret: 1,
    maxFret: 12,
    displayFretCount: 12,
  },
  {
    id: "0-12",
    label: "Frets 0–12 (With open strings)",
    shortLabel: "0–12",
    minFret: 0,
    maxFret: 12,
    displayFretCount: 12,
  },
  {
    id: "1-5",
    label: "Frets 1–5 (First position)",
    shortLabel: "1–5",
    minFret: 1,
    maxFret: 5,
    displayFretCount: 12,
  },
  {
    id: "5-12",
    label: "Frets 5–12 (Mid neck)",
    shortLabel: "5–12",
    minFret: 5,
    maxFret: 12,
    displayFretCount: 12,
  },
  {
    id: "12-24",
    label: "Frets 12–24 (Upper octave)",
    shortLabel: "12–24",
    minFret: 12,
    maxFret: 24,
    displayFretCount: 24,
  },
  {
    id: "0-24",
    label: "Frets 0–24 (Full neck)",
    shortLabel: "0–24",
    minFret: 0,
    maxFret: 24,
    displayFretCount: 24,
  },
];

export function getFretRangeSpec(preset: FretRangePreset): FretRangeSpec {
  return (
    FRET_RANGE_SPECS.find((spec) => spec.id === preset) ?? FRET_RANGE_SPECS[0]
  );
}

/**
 * Chromatic sequence starting on A (matching Quinn Fetrow's Note Machine order: A..G).
 */
const NATURAL_ENTRIES: readonly NoteSequenceEntry[] = [
  { id: "A", pitchClass: 9, label: "A", preferFlats: false },
  { id: "B", pitchClass: 11, label: "B", preferFlats: false },
  { id: "C", pitchClass: 0, label: "C", preferFlats: false },
  { id: "D", pitchClass: 2, label: "D", preferFlats: false },
  { id: "E", pitchClass: 4, label: "E", preferFlats: false },
  { id: "F", pitchClass: 5, label: "F", preferFlats: false },
  { id: "G", pitchClass: 7, label: "G", preferFlats: false },
];

const SHARP_ENTRIES: Readonly<Record<string, NoteSequenceEntry>> = {
  A: { id: "A#", pitchClass: 10, label: "A♯", preferFlats: false },
  C: { id: "C#", pitchClass: 1, label: "C♯", preferFlats: false },
  D: { id: "D#", pitchClass: 3, label: "D♯", preferFlats: false },
  F: { id: "F#", pitchClass: 6, label: "F♯", preferFlats: false },
  G: { id: "G#", pitchClass: 8, label: "G♯", preferFlats: false },
};

const FLAT_ENTRIES: Readonly<Record<string, NoteSequenceEntry>> = {
  A: { id: "Ab", pitchClass: 8, label: "A♭", preferFlats: true },
  B: { id: "Bb", pitchClass: 10, label: "B♭", preferFlats: true },
  D: { id: "Db", pitchClass: 1, label: "D♭", preferFlats: true },
  E: { id: "Eb", pitchClass: 3, label: "E♭", preferFlats: true },
  G: { id: "Gb", pitchClass: 6, label: "G♭", preferFlats: true },
};

/**
 * Builds the ordered list of target notes based on sharp/flat toggles.
 * When both sharps and flats are active, both enharmonic spellings appear so the
 * player practices reading e.g. both F♯ and G♭.
 */
export function buildOrderedNoteSequence(
  includeSharps: boolean,
  includeFlats: boolean,
): NoteSequenceEntry[] {
  const result: NoteSequenceEntry[] = [];
  for (const nat of NATURAL_ENTRIES) {
    if (includeFlats && FLAT_ENTRIES[nat.id]) {
      result.push(FLAT_ENTRIES[nat.id]);
    }
    result.push(nat);
    if (includeSharps && SHARP_ENTRIES[nat.id]) {
      result.push(SHARP_ENTRIES[nat.id]);
    }
  }
  return result;
}

export function shuffleEntries<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Finds all frets in [minFret..maxFret] on a string (given its open MIDI)
 * that match `pitchClass`.
 */
export function findFretsForPitchClassOnString(
  openMidi: number,
  pitchClass: PitchClass,
  minFret: number,
  maxFret: number,
): number[] {
  const frets: number[] = [];
  for (let fret = minFret; fret <= maxFret; fret += 1) {
    if (midiToPitchClass(openMidi + fret) === pitchClass) {
      frets.push(fret);
    }
  }
  return frets;
}

/**
 * Returns enabled low-to-high string indices for the active tuning (always >= 1 string).
 */
export function getEnabledStringIndices(
  tuning: TuningConfig,
  disabledStringIndices: readonly number[],
): number[] {
  const total = tuning.midiNotes.length;
  const disabledSet = new Set(disabledStringIndices);
  const enabled: number[] = [];
  for (let i = 0; i < total; i += 1) {
    if (!disabledSet.has(i)) {
      enabled.push(i);
    }
  }
  if (enabled.length === 0) {
    // Safety fallback: never return an empty string pool
    return Array.from({ length: total }, (_, idx) => idx);
  }
  return enabled;
}

/**
 * Human-readable guitar string number:
 * 1 = highest/thinnest string, N = lowest/thickest string.
 */
export function getGuitarStringNumber(
  stringIndexLowToHigh: number,
  totalStrings: number,
): number {
  return totalStrings - stringIndexLowToHigh;
}

/**
 * Builds a single NotePromptItem for a given (noteEntry, stringIndex),
 * or returns null if that pitch class doesn't appear on that string in the fret range.
 */
export function buildNotePrompt(params: {
  note: NoteSequenceEntry;
  stringIndex: number;
  tuning: TuningConfig;
  fretRange: FretRangePreset;
}): NotePromptItem | null {
  const { note, stringIndex, tuning, fretRange } = params;
  const openMidi = tuning.midiNotes[stringIndex];
  if (openMidi === undefined) {
    return null;
  }
  const spec = getFretRangeSpec(fretRange);
  const validFrets = findFretsForPitchClassOnString(
    openMidi,
    note.pitchClass,
    spec.minFret,
    spec.maxFret,
  );
  if (validFrets.length === 0) {
    return null;
  }
  const primaryFret = validFrets[0];
  return {
    pitchClass: note.pitchClass,
    noteLabel: note.label,
    preferFlats: note.preferFlats,
    stringIndex,
    stringOpenMidi: openMidi,
    stringLabel: midiToNoteName(openMidi, false),
    validFrets,
    primaryFret,
    primaryMidi: openMidi + primaryFret,
  };
}

/**
 * Returns all valid NotePromptItems for a given note across the enabled strings,
 * ordered low-to-high string (thickest -> thinnest, matching Note Machine traversal).
 */
export function buildPromptsForNote(params: {
  note: NoteSequenceEntry;
  tuning: TuningConfig;
  enabledStringIndices: readonly number[];
  fretRange: FretRangePreset;
}): NotePromptItem[] {
  const { note, tuning, enabledStringIndices, fretRange } = params;
  const out: NotePromptItem[] = [];
  for (const stringIndex of enabledStringIndices) {
    const prompt = buildNotePrompt({ note, stringIndex, tuning, fretRange });
    if (prompt) {
      out.push(prompt);
    }
  }
  return out;
}

/**
 * Picks a random valid NotePromptItem across the active note pool & enabled strings,
 * avoiding repeating the exact same (pitchClass, stringIndex) twice in a row.
 */
export function pickRandomNotePrompt(params: {
  notes: readonly NoteSequenceEntry[];
  tuning: TuningConfig;
  enabledStringIndices: readonly number[];
  fretRange: FretRangePreset;
  previous?: NotePromptItem | null;
  weakSpotBias?: boolean;
  byCell?: Readonly<Record<string, NoteMasteryRecord>>;
}): NotePromptItem | null {
  const {
    notes,
    tuning,
    enabledStringIndices,
    fretRange,
    previous,
    weakSpotBias = false,
    byCell,
  } = params;

  const candidates: NotePromptItem[] = [];
  for (const note of notes) {
    for (const stringIndex of enabledStringIndices) {
      const prompt = buildNotePrompt({ note, stringIndex, tuning, fretRange });
      if (prompt) {
        candidates.push(prompt);
      }
    }
  }

  if (candidates.length === 0) {
    return null;
  }

  const filtered =
    previous && candidates.length > 1
      ? candidates.filter(
          (c) =>
            !(
              c.pitchClass === previous.pitchClass &&
              c.stringIndex === previous.stringIndex
            ),
        )
      : candidates;

  const pool = filtered.length > 0 ? filtered : candidates;

  if (!weakSpotBias || !byCell) {
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // Weight weak / under-practiced cells higher
  const weights = pool.map((item) => {
    const key = getCellKey(item.stringOpenMidi, item.pitchClass);
    const rec = byCell[key];
    if (!rec || rec.attempts === 0) {
      return 3.5; // Untouched cell gets strong priority
    }
    const acc = getRecordAccuracy(rec);
    if (acc < 0.65) return 5.0;
    if (acc < 0.82) return 2.8;
    if (rec.attempts < 5) return 2.0;
    return 0.7;
  });

  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  let r = Math.random() * totalWeight;
  for (let i = 0; i < pool.length; i += 1) {
    r -= weights[i];
    if (r <= 0) {
      return pool[i];
    }
  }
  return pool[pool.length - 1];
}

export function getCellKey(openMidi: number, pitchClass: PitchClass): string {
  return `${openMidi}:${pitchClass}`;
}

export function getRecordAccuracy(record: NoteMasteryRecord | undefined): number {
  if (!record || record.attempts === 0) {
    return 0;
  }
  if (record.recent.length >= 4) {
    const hits = record.recent.reduce<number>((sum, v) => sum + v, 0);
    return hits / record.recent.length;
  }
  return record.correct / record.attempts;
}

export function computeFlamesForRecord(
  record: NoteMasteryRecord | undefined,
): MasteryFlames {
  if (!record || record.attempts < 4) {
    return 0;
  }
  const acc = getRecordAccuracy(record);
  if (record.attempts >= 12 && acc >= 0.92) {
    return 3;
  }
  if (record.attempts >= 8 && acc >= 0.8) {
    return 2;
  }
  if (acc >= 0.65) {
    return 1;
  }
  return 0;
}

function appendOutcomeToRecord(
  prev: NoteMasteryRecord | undefined,
  isCorrect: boolean,
  responseMs?: number,
): NoteMasteryRecord {
  const base = prev ?? createEmptyNoteMasteryRecord();
  const nextRecent = [...base.recent, (isCorrect ? 1 : 0) as 0 | 1].slice(-12);
  let nextAvg = base.avgResponseMs;
  if (
    isCorrect &&
    typeof responseMs === "number" &&
    Number.isFinite(responseMs) &&
    responseMs >= 80 &&
    responseMs <= 20000
  ) {
    nextAvg =
      base.avgResponseMs === null
        ? Math.round(responseMs)
        : Math.round(base.avgResponseMs * 0.7 + responseMs * 0.3);
  }
  return {
    attempts: base.attempts + 1,
    correct: base.correct + (isCorrect ? 1 : 0),
    recent: nextRecent,
    avgResponseMs: nextAvg,
  };
}

export function applyNoteOutcomeToState(
  prev: NoteTrainerPersistedState,
  payload: {
    openMidi: number;
    pitchClass: PitchClass;
    isCorrect: boolean;
    responseMs?: number;
    currentStreak?: number;
  },
): NoteTrainerPersistedState {
  const { openMidi, pitchClass, isCorrect, responseMs, currentStreak = 0 } =
    payload;
  const stringKey = String(openMidi);
  const cellKey = getCellKey(openMidi, pitchClass);

  return {
    ...prev,
    totalAttempts: prev.totalAttempts + 1,
    totalHits: prev.totalHits + (isCorrect ? 1 : 0),
    bestStreak: Math.max(prev.bestStreak, currentStreak),
    byPitchClass: {
      ...prev.byPitchClass,
      [pitchClass]: appendOutcomeToRecord(
        prev.byPitchClass[pitchClass],
        isCorrect,
        responseMs,
      ),
    },
    byStringMidi: {
      ...prev.byStringMidi,
      [stringKey]: appendOutcomeToRecord(
        prev.byStringMidi[stringKey],
        isCorrect,
        responseMs,
      ),
    },
    byCell: {
      ...prev.byCell,
      [cellKey]: appendOutcomeToRecord(
        prev.byCell[cellKey],
        isCorrect,
        responseMs,
      ),
    },
  };
}

/**
 * Formats a concise directional spatial hint when the user clicks the wrong fret
 * on the target string (e.g., "That was G (fret 10) — try 1 fret lower").
 */
export function buildSpatialMissFeedback(params: {
  clickedStringIndex: number;
  clickedFret: number;
  tuning: TuningConfig;
  target: NotePromptItem;
}): string {
  const { clickedStringIndex, clickedFret, tuning, target } = params;
  const clickedOpenMidi = tuning.midiNotes[clickedStringIndex];
  const clickedMidi = clickedOpenMidi + clickedFret;
  const clickedName = midiToNoteName(clickedMidi, target.preferFlats);
  const totalStrings = tuning.midiNotes.length;

  if (clickedStringIndex !== target.stringIndex) {
    const targetStrNum = getGuitarStringNumber(target.stringIndex, totalStrings);
    return `Wrong string — look on Str ${targetStrNum} (${midiToNoteWithOctave(target.stringOpenMidi, false)})`;
  }

  // Find nearest valid fret on this string
  let nearestFret = target.primaryFret;
  let minDist = Math.abs(clickedFret - nearestFret);
  for (const f of target.validFrets) {
    const d = Math.abs(clickedFret - f);
    if (d < minDist) {
      minDist = d;
      nearestFret = f;
    }
  }

  const diff = nearestFret - clickedFret;
  const direction = diff > 0 ? "higher" : "lower";
  const fretsWord = Math.abs(diff) === 1 ? "fret" : "frets";
  return `That was ${clickedName} (fret ${clickedFret}) — ${Math.abs(diff)} ${fretsWord} ${direction}`;
}

export function getPitchClassDisplayName(
  pc: PitchClass,
  preferFlats = false,
): string {
  return preferFlats ? FLAT_NAMES[pc] : SHARP_NAMES[pc];
}
