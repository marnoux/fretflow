import type { PitchClass } from "../types/scalePlayer";
import type {
  CircleOfFifthsDirection,
  CircleOfFifthsKeyQuality,
  CircleOfFifthsPersistedState,
  CircleOfFifthsPoolFilter,
  CircleOfFifthsSettings,
  CommutePersistedState,
  DegreeStatRecord,
  DroneMode,
  EarTrainerInstrument,
  EarTrainerMode,
  EarTrainerPersistedState,
  EarTrainerPreset,
  EarTrainerSettings,
  EarTrainerTuning,
  KeySelectionMode,
  MasteryFlames,
  MetalPocketBacking,
  MetalPocketBucketId,
  MetalPocketPersistedState,
  MetalPocketSettings,
  MetalPocketVoiceMode,
  ModeStatBucket,
  OctaveSpan,
  ScaleDegreeSemitone,
  TrainingSessionRecord,
} from "../types/earTrainer";
import { CHROMATIC_DEGREES } from "./earTrainerTheory";
import {
  createDefaultNoteTrainerState,
  sanitizeNoteTrainerState,
} from "./noteTrainerDefaults";

export const DEFAULT_EAR_TRAINER_SETTINGS: EarTrainerSettings = {
  instrument: "warm",
  tuning: "equal",
  droneMode: "root-fifth",
  droneEnabled: true,
  droneVolume: 0.55,
  noteVolume: 0.85,
  keyMode: "fixed",
  fixedRootPc: 9, // A (pairs directly with Drop A training)
  octaveSpan: 1,
  questionCount: 15,
  melodyLength: 3,
  melodyTempoBpm: 96,
  autoAdvanceOnCorrect: false,
  showFeelingHints: true,
  playCadenceOnKeyChange: true,
  voiceToleranceCents: 35,
  pocketThinkSeconds: 3,
  pocketMelodyLength: 1,
  pocketSpeakAnswers: true,
  pocketAutoRotateKeyEvery: 5,
  showGuitarFretPeek: false,
};

export function createEmptyByDegree(): Record<
  ScaleDegreeSemitone,
  DegreeStatRecord
> {
  const out = {} as Record<ScaleDegreeSemitone, DegreeStatRecord>;
  for (const s of CHROMATIC_DEGREES) {
    out[s] = { attempts: 0, correct: 0, recent: [] };
  }
  return out;
}

export function createEmptyModeBucket(): ModeStatBucket {
  return {
    sessionsCompleted: 0,
    totalAttempts: 0,
    totalCorrect: 0,
    byDegree: createEmptyByDegree(),
  };
}

export function createDefaultCommuteState(): CommutePersistedState {
  return {
    missionsCompleted: 0,
    vizSprintsCompleted: 0,
    bestRhythmLockStreak: 0,
    bestRhythmTightPct: 0,
    totalFingerTapReps: 0,
    bestFingerTapBpm: 0,
  };
}

export function sanitizeCommuteState(raw: unknown): CommutePersistedState {
  const base = createDefaultCommuteState();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  return {
    missionsCompleted: Math.round(clamp(obj.missionsCompleted, 0, 100000, 0)),
    vizSprintsCompleted: Math.round(clamp(obj.vizSprintsCompleted, 0, 100000, 0)),
    bestRhythmLockStreak: Math.round(clamp(obj.bestRhythmLockStreak, 0, 10000, 0)),
    bestRhythmTightPct: Math.round(clamp(obj.bestRhythmTightPct, 0, 100, 0)),
    totalFingerTapReps: Math.round(clamp(obj.totalFingerTapReps, 0, 1000000, 0)),
    bestFingerTapBpm: Math.round(clamp(obj.bestFingerTapBpm, 0, 320, 0)),
  };
}

export const DEFAULT_CIRCLE_OF_FIFTHS_SETTINGS: CircleOfFifthsSettings = {
  pool: "all",
  quality: "major",
  direction: "key-to-sig",
  thinkSeconds: 3,
  speakAccidentals: false,
  playChordCue: true,
  includeSevenAccidentals: true,
};

export function createDefaultCircleOfFifthsState(): CircleOfFifthsPersistedState {
  return {
    settings: { ...DEFAULT_CIRCLE_OF_FIFTHS_SETTINGS },
    promptsHeard: 0,
  };
}

const VALID_COF_POOLS = new Set<CircleOfFifthsPoolFilter>([
  "sharps",
  "flats",
  "all",
]);
const VALID_COF_QUALITIES = new Set<CircleOfFifthsKeyQuality>([
  "major",
  "minor",
  "both",
]);
const VALID_COF_DIRECTIONS = new Set<CircleOfFifthsDirection>([
  "key-to-sig",
  "sig-to-key",
  "mixed",
]);

export function sanitizeCircleOfFifthsState(
  raw: unknown,
): CircleOfFifthsPersistedState {
  const base = createDefaultCircleOfFifthsState();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  const s =
    obj.settings && typeof obj.settings === "object"
      ? (obj.settings as Record<string, unknown>)
      : {};

  return {
    settings: {
      pool: VALID_COF_POOLS.has(s.pool as CircleOfFifthsPoolFilter)
        ? (s.pool as CircleOfFifthsPoolFilter)
        : base.settings.pool,
      quality: VALID_COF_QUALITIES.has(s.quality as CircleOfFifthsKeyQuality)
        ? (s.quality as CircleOfFifthsKeyQuality)
        : base.settings.quality,
      direction: VALID_COF_DIRECTIONS.has(
        s.direction as CircleOfFifthsDirection,
      )
        ? (s.direction as CircleOfFifthsDirection)
        : base.settings.direction,
      thinkSeconds: Math.round(
        clamp(s.thinkSeconds, 2, 6, base.settings.thinkSeconds),
      ),
      speakAccidentals:
        typeof s.speakAccidentals === "boolean"
          ? s.speakAccidentals
          : base.settings.speakAccidentals,
      playChordCue:
        typeof s.playChordCue === "boolean"
          ? s.playChordCue
          : base.settings.playChordCue,
      includeSevenAccidentals:
        typeof s.includeSevenAccidentals === "boolean"
          ? s.includeSevenAccidentals
          : base.settings.includeSevenAccidentals,
    },
    promptsHeard: Math.round(clamp(obj.promptsHeard, 0, 1000000, 0)),
  };
}

export const ALL_METAL_POCKET_BUCKETS: readonly MetalPocketBucketId[] = [
  "power",
  "tension",
  "melody",
  "connectors",
] as const;

export const DEFAULT_METAL_POCKET_SETTINGS: MetalPocketSettings = {
  buckets: ["power", "tension", "melody", "connectors"],
  backing: "chug",
  thinkSeconds: 3,
  voiceMode: "kokoro",
  speakNoteName: false,
  replayAndResolve: true,
};

export function createDefaultMetalPocketState(): MetalPocketPersistedState {
  return {
    settings: {
      ...DEFAULT_METAL_POCKET_SETTINGS,
      buckets: [...DEFAULT_METAL_POCKET_SETTINGS.buckets],
    },
    promptsHeard: 0,
  };
}

const VALID_METAL_BUCKETS = new Set<MetalPocketBucketId>(
  ALL_METAL_POCKET_BUCKETS,
);
const VALID_METAL_BACKINGS = new Set<MetalPocketBacking>([
  "chug",
  "drone",
  "root-note",
]);
const VALID_METAL_VOICE_MODES = new Set<MetalPocketVoiceMode>([
  "kokoro",
  "full-tts",
  "off",
]);

export function sanitizeMetalPocketState(
  raw: unknown,
): MetalPocketPersistedState {
  const base = createDefaultMetalPocketState();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  const s =
    obj.settings && typeof obj.settings === "object"
      ? (obj.settings as Record<string, unknown>)
      : {};

  let buckets: MetalPocketBucketId[] = base.settings.buckets;
  if (Array.isArray(s.buckets)) {
    const valid = Array.from(
      new Set(
        s.buckets.filter((b): b is MetalPocketBucketId =>
          VALID_METAL_BUCKETS.has(b as MetalPocketBucketId),
        ),
      ),
    );
    if (valid.length > 0) {
      // Preserve canonical bucket order
      buckets = ALL_METAL_POCKET_BUCKETS.filter((b) => valid.includes(b));
    }
  }

  return {
    settings: {
      buckets,
      backing: VALID_METAL_BACKINGS.has(s.backing as MetalPocketBacking)
        ? (s.backing as MetalPocketBacking)
        : base.settings.backing,
      thinkSeconds: Math.round(
        clamp(s.thinkSeconds, 2, 6, base.settings.thinkSeconds),
      ),
      voiceMode: VALID_METAL_VOICE_MODES.has(
        s.voiceMode as MetalPocketVoiceMode,
      )
        ? (s.voiceMode as MetalPocketVoiceMode)
        : base.settings.voiceMode,
      speakNoteName:
        typeof s.speakNoteName === "boolean"
          ? s.speakNoteName
          : base.settings.speakNoteName,
      replayAndResolve:
        typeof s.replayAndResolve === "boolean"
          ? s.replayAndResolve
          : base.settings.replayAndResolve,
    },
    promptsHeard: Math.round(clamp(obj.promptsHeard, 0, 1000000, 0)),
  };
}

export function createDefaultEarTrainerState(): EarTrainerPersistedState {
  return {
    schemaVersion: 1,
    settings: { ...DEFAULT_EAR_TRAINER_SETTINGS },
    activePresetByMode: {
      degrees: "path-3-major-pentatonic",
      melodies: "path-3-major-pentatonic",
      voice: "path-2-major-triad",
      pocket: "path-4-major-scale",
      freeplay: "path-12-chromatic",
      "metal-sandbox": "metal-all-buckets",
    },
    customPresets: [],
    levelMastery: {},
    statsByMode: {
      degrees: createEmptyModeBucket(),
      melodies: createEmptyModeBucket(),
      voice: createEmptyModeBucket(),
    },
    pocketPromptsHeard: 0,
    recentSessions: [],
    noteTrainer: createDefaultNoteTrainerState(),
    commute: createDefaultCommuteState(),
    circleOfFifths: createDefaultCircleOfFifthsState(),
    metalPocket: createDefaultMetalPocketState(),
  };
}

const VALID_INSTRUMENTS = new Set<EarTrainerInstrument>([
  "warm",
  "piano",
  "guitar",
  "high-gain",
  "flute",
  "strings",
  "choir",
]);
const VALID_TUNINGS = new Set<EarTrainerTuning>(["equal", "just"]);
const VALID_DRONE_MODES = new Set<DroneMode>([
  "root-fifth",
  "root-only",
  "distorted-a",
]);
const VALID_KEY_MODES = new Set<KeySelectionMode>(["fixed", "random"]);

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  if (typeof n !== "number" || !Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeDegreeList(raw: unknown): ScaleDegreeSemitone[] {
  if (!Array.isArray(raw)) return [0, 4, 7];
  const set = new Set<ScaleDegreeSemitone>();
  for (const item of raw) {
    if (typeof item === "number" && Number.isInteger(item) && item >= 0 && item <= 11) {
      set.add(item as ScaleDegreeSemitone);
    }
  }
  return set.size >= 2 ? Array.from(set).sort((a, b) => a - b) : [0, 4, 7];
}

function sanitizeModeBucket(raw: unknown): ModeStatBucket {
  const base = createEmptyModeBucket();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  base.sessionsCompleted = Math.round(clamp(obj.sessionsCompleted, 0, 100000, 0));
  base.totalAttempts = Math.round(clamp(obj.totalAttempts, 0, 1000000, 0));
  base.totalCorrect = Math.round(clamp(obj.totalCorrect, 0, base.totalAttempts, 0));

  if (obj.byDegree && typeof obj.byDegree === "object") {
    const rawDeg = obj.byDegree as Record<string, unknown>;
    for (const s of CHROMATIC_DEGREES) {
      const rec = rawDeg[String(s)];
      if (rec && typeof rec === "object") {
        const r = rec as Record<string, unknown>;
        const attempts = Math.round(clamp(r.attempts, 0, 1000000, 0));
        const correct = Math.round(clamp(r.correct, 0, attempts, 0));
        const recent: (0 | 1)[] = Array.isArray(r.recent)
          ? r.recent
              .filter((v): v is 0 | 1 => v === 0 || v === 1)
              .slice(-20)
          : [];
        base.byDegree[s] = { attempts, correct, recent };
      }
    }
  }
  return base;
}

export function sanitizeEarTrainerState(
  raw: unknown,
): EarTrainerPersistedState | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1) return null;

  const defaults = createDefaultEarTrainerState();
  const s =
    obj.settings && typeof obj.settings === "object"
      ? (obj.settings as Record<string, unknown>)
      : {};

  const settings: EarTrainerSettings = {
    instrument: VALID_INSTRUMENTS.has(s.instrument as EarTrainerInstrument)
      ? (s.instrument as EarTrainerInstrument)
      : defaults.settings.instrument,
    tuning: VALID_TUNINGS.has(s.tuning as EarTrainerTuning)
      ? (s.tuning as EarTrainerTuning)
      : defaults.settings.tuning,
    droneMode: VALID_DRONE_MODES.has(s.droneMode as DroneMode)
      ? (s.droneMode as DroneMode)
      : defaults.settings.droneMode,
    droneEnabled:
      typeof s.droneEnabled === "boolean"
        ? s.droneEnabled
        : defaults.settings.droneEnabled,
    droneVolume: clamp(s.droneVolume, 0, 1, defaults.settings.droneVolume),
    noteVolume: clamp(s.noteVolume, 0, 1, defaults.settings.noteVolume),
    keyMode: VALID_KEY_MODES.has(s.keyMode as KeySelectionMode)
      ? (s.keyMode as KeySelectionMode)
      : defaults.settings.keyMode,
    fixedRootPc: Math.round(
      clamp(s.fixedRootPc, 0, 11, defaults.settings.fixedRootPc),
    ) as PitchClass,
    octaveSpan: (s.octaveSpan === 2 ? 2 : 1) as OctaveSpan,
    questionCount: [0, 10, 15, 20, 30].includes(Number(s.questionCount))
      ? Number(s.questionCount)
      : defaults.settings.questionCount,
    melodyLength: Math.round(
      clamp(s.melodyLength, 2, 5, defaults.settings.melodyLength),
    ),
    melodyTempoBpm: Math.round(
      clamp(s.melodyTempoBpm, 65, 150, defaults.settings.melodyTempoBpm),
    ),
    autoAdvanceOnCorrect:
      typeof s.autoAdvanceOnCorrect === "boolean"
        ? s.autoAdvanceOnCorrect
        : defaults.settings.autoAdvanceOnCorrect,
    showFeelingHints:
      typeof s.showFeelingHints === "boolean"
        ? s.showFeelingHints
        : defaults.settings.showFeelingHints,
    playCadenceOnKeyChange:
      typeof s.playCadenceOnKeyChange === "boolean"
        ? s.playCadenceOnKeyChange
        : defaults.settings.playCadenceOnKeyChange,
    voiceToleranceCents: Math.round(
      clamp(s.voiceToleranceCents, 20, 50, defaults.settings.voiceToleranceCents),
    ),
    pocketThinkSeconds: Math.round(
      clamp(s.pocketThinkSeconds, 2, 6, defaults.settings.pocketThinkSeconds),
    ),
    pocketMelodyLength: Math.round(
      clamp(s.pocketMelodyLength, 1, 5, defaults.settings.pocketMelodyLength),
    ),
    pocketSpeakAnswers:
      typeof s.pocketSpeakAnswers === "boolean"
        ? s.pocketSpeakAnswers
        : defaults.settings.pocketSpeakAnswers,
    pocketAutoRotateKeyEvery: [0, 5, 10].includes(
      Number(s.pocketAutoRotateKeyEvery),
    )
      ? Number(s.pocketAutoRotateKeyEvery)
      : defaults.settings.pocketAutoRotateKeyEvery,
    showGuitarFretPeek:
      typeof s.showGuitarFretPeek === "boolean"
        ? s.showGuitarFretPeek
        : defaults.settings.showGuitarFretPeek,
  };

  const rawActivePresets =
    obj.activePresetByMode && typeof obj.activePresetByMode === "object"
      ? (obj.activePresetByMode as Record<string, unknown>)
      : {};

  const activePresetByMode: Record<EarTrainerMode, string> = {
    degrees:
      typeof rawActivePresets.degrees === "string"
        ? rawActivePresets.degrees
        : defaults.activePresetByMode.degrees,
    melodies:
      typeof rawActivePresets.melodies === "string"
        ? rawActivePresets.melodies
        : defaults.activePresetByMode.melodies,
    voice:
      typeof rawActivePresets.voice === "string"
        ? rawActivePresets.voice
        : defaults.activePresetByMode.voice,
    pocket:
      typeof rawActivePresets.pocket === "string"
        ? rawActivePresets.pocket
        : defaults.activePresetByMode.pocket,
    freeplay:
      typeof rawActivePresets.freeplay === "string"
        ? rawActivePresets.freeplay
        : defaults.activePresetByMode.freeplay,
    "metal-sandbox":
      typeof rawActivePresets["metal-sandbox"] === "string"
        ? rawActivePresets["metal-sandbox"]
        : defaults.activePresetByMode["metal-sandbox"],
  };

  const customPresets: EarTrainerPreset[] = Array.isArray(obj.customPresets)
    ? obj.customPresets
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .map((item, idx) => ({
          id:
            typeof item.id === "string" && item.id
              ? item.id
              : `custom_${idx}_${Date.now()}`,
          name:
            typeof item.name === "string" && item.name.trim()
              ? item.name.trim()
              : `Custom Preset ${idx + 1}`,
          subtitle:
            typeof item.subtitle === "string" && item.subtitle.trim()
              ? item.subtitle.trim()
              : "Custom scale degrees",
          degrees: sanitizeDegreeList(item.degrees),
          isCustom: true,
        }))
    : [];

  const levelMastery: Record<string, MasteryFlames> = {};
  if (obj.levelMastery && typeof obj.levelMastery === "object") {
    for (const [key, val] of Object.entries(
      obj.levelMastery as Record<string, unknown>,
    )) {
      if (val === 0 || val === 1 || val === 2 || val === 3) {
        levelMastery[key] = val;
      }
    }
  }

  const rawStats =
    obj.statsByMode && typeof obj.statsByMode === "object"
      ? (obj.statsByMode as Record<string, unknown>)
      : {};

  const statsByMode = {
    degrees: sanitizeModeBucket(rawStats.degrees),
    melodies: sanitizeModeBucket(rawStats.melodies),
    voice: sanitizeModeBucket(rawStats.voice),
  };

  const recentSessions: TrainingSessionRecord[] = Array.isArray(
    obj.recentSessions,
  )
    ? obj.recentSessions
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .slice(0, 40)
        .map((item, idx) => ({
          id:
            typeof item.id === "string" && item.id
              ? item.id
              : `sess_${idx}_${Date.now()}`,
          mode:
            item.mode === "degrees" ||
            item.mode === "melodies" ||
            item.mode === "voice" ||
            item.mode === "pocket"
              ? item.mode
              : "degrees",
          presetId:
            typeof item.presetId === "string" ? item.presetId : "path-1-home-fifth",
          presetName:
            typeof item.presetName === "string" ? item.presetName : "Ear Training",
          accuracy: Math.round(clamp(item.accuracy, 0, 100, 0)),
          correct: Math.round(clamp(item.correct, 0, 1000, 0)),
          total: Math.round(clamp(item.total, 1, 1000, 1)),
          durationSeconds: Math.round(clamp(item.durationSeconds, 0, 86400, 0)),
          flamesEarned: ([0, 1, 2, 3].includes(Number(item.flamesEarned))
            ? Number(item.flamesEarned)
            : 0) as MasteryFlames,
          createdAt:
            typeof item.createdAt === "string"
              ? item.createdAt
              : new Date().toISOString(),
        }))
    : [];

  return {
    schemaVersion: 1,
    settings,
    activePresetByMode,
    customPresets,
    levelMastery,
    statsByMode,
    pocketPromptsHeard: Math.round(
      clamp(obj.pocketPromptsHeard, 0, 1000000, 0),
    ),
    recentSessions,
    noteTrainer: sanitizeNoteTrainerState(obj.noteTrainer),
    commute: sanitizeCommuteState(obj.commute),
    circleOfFifths: sanitizeCircleOfFifthsState(obj.circleOfFifths),
    metalPocket: sanitizeMetalPocketState(obj.metalPocket),
  };
}
