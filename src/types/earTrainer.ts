import type { PitchClass } from "./scalePlayer";
import type { NoteTrainerPersistedState } from "./noteTrainer";

export const EAR_TRAINER_STORAGE_KEY = "fretflow_ear_trainer_v1" as const;

/** Semitone offset from tonic: 0 = 1, 1 = ♭2, ..., 11 = 7 */
export type ScaleDegreeSemitone =
  | 0
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11;

export type EarTrainerMode =
  | "degrees"
  | "melodies"
  | "voice"
  | "pocket"
  | "freeplay"
  | "metal-sandbox";

export type EarTrainerSubTab = "home" | "stats" | "guide" | "settings";

export type EarTrainerInstrument =
  | "warm"
  | "piano"
  | "guitar"
  | "high-gain"
  | "flute"
  | "strings"
  | "choir";

export type EarTrainerTuning = "equal" | "just";

export type DroneMode = "root-fifth" | "root-only" | "distorted-a";

export type KeySelectionMode = "fixed" | "random";

export type OctaveSpan = 1 | 2;

export interface ScaleDegreeMeta {
  semitone: ScaleDegreeSemitone;
  label: string;
  spokenName: string;
  /** Clock position 0..11 around the Sonofield Circle (Circle of Fifths, 0 = 12 o'clock) */
  circleIndex: number;
  /** Primary vibrant hex color matching the Sonofield harmonic rainbow */
  color: string;
  /** Soft glow RGBA string */
  glow: string;
  /** Short emotional / feeling-state adjectives */
  feelings: readonly string[];
  /** One-sentence qualitative feeling description */
  summary: string;
  /** Harmonic stability group */
  group: "pillar" | "bright" | "dark" | "tension";
  /** Pure 5-limit Just Intonation frequency ratio relative to tonic */
  justRatio: number;
  /** Keyboard shortcut key when active on desktop */
  shortcutHint: string;
}

export interface EarTrainerPreset {
  id: string;
  name: string;
  subtitle: string;
  degrees: readonly ScaleDegreeSemitone[];
  /** Path level number (1..12) for built-in curriculum levels; undefined for custom */
  levelNumber?: number;
  defaultMelodyLength?: number;
  isCustom?: boolean;
}

export interface EarTrainerSettings {
  instrument: EarTrainerInstrument;
  tuning: EarTrainerTuning;
  droneMode: DroneMode;
  droneEnabled: boolean;
  droneVolume: number; // 0..1
  noteVolume: number; // 0..1
  keyMode: KeySelectionMode;
  fixedRootPc: PitchClass;
  octaveSpan: OctaveSpan;
  questionCount: number; // 0 = endless, else 10 | 15 | 20 | 30
  melodyLength: number; // 2 | 3 | 4 | 5
  melodyTempoBpm: number; // 65..150
  autoAdvanceOnCorrect: boolean;
  showFeelingHints: boolean;
  playCadenceOnKeyChange: boolean;
  voiceToleranceCents: number; // 20..50
  pocketThinkSeconds: number; // 2..6
  pocketMelodyLength: number; // 1..5 (1 = single degrees)
  pocketSpeakAnswers: boolean;
  pocketAutoRotateKeyEvery: number; // 0 = never, else 5 | 10
  showGuitarFretPeek: boolean;
}

export interface DegreeStatRecord {
  attempts: number;
  correct: number;
  /** Recent rolling window of outcomes (up to 20) for current mastery feel */
  recent: (0 | 1)[];
}

export interface ModeStatBucket {
  sessionsCompleted: number;
  totalAttempts: number;
  totalCorrect: number;
  byDegree: Record<ScaleDegreeSemitone, DegreeStatRecord>;
}

/** 0 = none, 1 = bronze/spark, 2 = strong, 3 = mastered */
export type MasteryFlames = 0 | 1 | 2 | 3;

export interface TrainingSessionRecord {
  id: string;
  mode: Exclude<EarTrainerMode, "freeplay" | "metal-sandbox">;
  presetId: string;
  presetName: string;
  accuracy: number; // 0..100
  correct: number;
  total: number;
  durationSeconds: number;
  flamesEarned: MasteryFlames;
  createdAt: string;
}

export interface CommutePersistedState {
  missionsCompleted: number;
  vizSprintsCompleted: number;
  bestRhythmLockStreak: number;
  bestRhythmTightPct: number;
  totalFingerTapReps: number;
  bestFingerTapBpm: number;
}

export type CircleOfFifthsPoolFilter = "sharps" | "flats" | "all";
export type CircleOfFifthsKeyQuality = "major" | "minor" | "both";
export type CircleOfFifthsDirection = "key-to-sig" | "sig-to-key" | "mixed";

export interface CircleOfFifthsSettings {
  pool: CircleOfFifthsPoolFilter;
  quality: CircleOfFifthsKeyQuality;
  direction: CircleOfFifthsDirection;
  thinkSeconds: number; // 2..6
  speakAccidentals: boolean;
  playChordCue: boolean;
  includeSevenAccidentals: boolean;
}

export interface CircleOfFifthsPersistedState {
  settings: CircleOfFifthsSettings;
  promptsHeard: number;
}

export type MetalPocketBucketId = "power" | "tension" | "melody" | "connectors";
export type MetalPocketBacking = "chug" | "drone" | "root-note";
export type MetalPocketVoiceMode = "kokoro" | "full-tts" | "off";

export interface MetalPocketSettings {
  buckets: MetalPocketBucketId[];
  backing: MetalPocketBacking;
  thinkSeconds: number; // 2..6
  voiceMode: MetalPocketVoiceMode;
  speakNoteName: boolean;
  replayAndResolve: boolean;
}

export interface MetalPocketPersistedState {
  settings: MetalPocketSettings;
  promptsHeard: number;
}

export interface EarTrainerPersistedState {
  schemaVersion: 1;
  settings: EarTrainerSettings;
  activePresetByMode: Record<EarTrainerMode, string>;
  customPresets: EarTrainerPreset[];
  /** Keyed by `${mode}:${presetId}` -> best flames (0..3) */
  levelMastery: Record<string, MasteryFlames>;
  statsByMode: Record<
    Exclude<EarTrainerMode, "freeplay" | "pocket" | "metal-sandbox">,
    ModeStatBucket
  >;
  pocketPromptsHeard: number;
  recentSessions: TrainingSessionRecord[];
  /** Fretboard Note Trainer persisted state & per-string/per-note mastery */
  noteTrainer?: NoteTrainerPersistedState;
  /** Away-from-guitar Commute Companion persisted progress */
  commute?: CommutePersistedState;
  /** Hands-free Circle of Fifths Pocket Trainer settings & progress */
  circleOfFifths?: CircleOfFifthsPersistedState;
  /** Hands-free Open-A Metal Sandbox Pocket Mode settings & progress */
  metalPocket?: MetalPocketPersistedState;
}
