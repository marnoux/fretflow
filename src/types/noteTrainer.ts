import type { PitchClass } from "./scalePlayer";
import type { MasteryFlames } from "./earTrainer";

export type NoteTrainerMode = "guided" | "blind" | "mic";

export type NoteTrainerSubView = "drill" | "hunt" | "mastery";

export type FretRangePreset =
  | "1-12"
  | "0-12"
  | "1-5"
  | "5-12"
  | "12-24"
  | "0-24";

export type BeatsPerItem = 2 | 4 | 8;

export interface NoteTrainerSettings {
  mode: NoteTrainerMode;
  bpm: number; // 20..300
  beatsPerItem: BeatsPerItem;
  includeSharps: boolean;
  includeFlats: boolean;
  shuffleNotes: boolean;
  randomizerMode: boolean;
  loopCurrentNote: boolean;
  loopSequence: boolean;
  fretRange: FretRangePreset;
  /** Audio feedback toggles */
  clickEnabled: boolean;
  referenceToneEnabled: boolean;
  /** Blind Recall & Mic specific */
  blindTimedReveal: boolean;
  micExactOctave: boolean;
  micToleranceCents: number; // 20..50
  micShowDetectedOnNeck: boolean;
  micShowTargetHint: boolean;
  /**
   * Optional string filter persisted as array of disabled string open-MIDI keys
   * or indices; we store enabled visual/low-to-high string indices for the active count.
   * Empty array means "all strings enabled".
   */
  disabledStringIndices: number[];
}

export interface NoteMasteryRecord {
  attempts: number;
  correct: number;
  /** Rolling window of last 12 outcomes (1 = hit, 0 = miss) */
  recent: (0 | 1)[];
  /** Exponentially smoothed response time in ms for correct answers (optional) */
  avgResponseMs: number | null;
}

export interface NoteTrainerSessionRecord {
  id: string;
  mode: NoteTrainerMode;
  tuningLabel: string;
  fretRange: FretRangePreset;
  bpm: number | null;
  correct: number;
  total: number;
  accuracy: number; // 0..100
  durationSeconds: number;
  createdAt: string;
}

export interface NoteTrainerPersistedState {
  settings: NoteTrainerSettings;
  /** Keyed by PitchClass (0..11) */
  byPitchClass: Record<PitchClass, NoteMasteryRecord>;
  /** Keyed by string open MIDI number (e.g., "33" for A1, "40" for E2) */
  byStringMidi: Record<string, NoteMasteryRecord>;
  /** Keyed by `${openMidi}:${pitchClass}` for fretboard mastery heatmap */
  byCell: Record<string, NoteMasteryRecord>;
  sessionsCompleted: number;
  totalHits: number;
  totalAttempts: number;
  bestStreak: number;
  bestNoteHuntHits?: number;
  bestNoteHuntSweeps?: number;
  recentSessions: NoteTrainerSessionRecord[];
}

export interface NotePromptItem {
  /** Target pitch class 0..11 */
  pitchClass: PitchClass;
  /** Display name honoring sharp/flat spelling of the sequence item (e.g., "F♯" or "G♭") */
  noteLabel: string;
  /** Whether this specific prompt uses flat spelling */
  preferFlats: boolean;
  /** Index into tuning.midiNotes (0 = lowest/thickest string, N-1 = highest/thinnest) */
  stringIndex: number;
  /** Open MIDI number of the target string */
  stringOpenMidi: number;
  /** Open string short label, e.g. "A", "E" */
  stringLabel: string;
  /** All valid frets on this string matching pitchClass within the active fret range */
  validFrets: number[];
  /** Primary target fret (used for Guided highlight & exact-octave reference) */
  primaryFret: number;
  /** Exact MIDI note of primaryFret on stringIndex */
  primaryMidi: number;
}

export type NoteTrainerFlameSummary = {
  byPitchClass: Record<PitchClass, MasteryFlames>;
  byStringMidi: Record<string, MasteryFlames>;
  overallFlames: MasteryFlames;
};
