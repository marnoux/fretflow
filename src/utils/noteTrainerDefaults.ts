import type { PitchClass } from "../types/scalePlayer";
import type {
  BeatsPerItem,
  FretRangePreset,
  NoteMasteryRecord,
  NoteTrainerMode,
  NoteTrainerPersistedState,
  NoteTrainerSessionRecord,
  NoteTrainerSettings,
} from "../types/noteTrainer";

const ALL_PITCH_CLASSES: readonly PitchClass[] = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
];

const VALID_MODES = new Set<NoteTrainerMode>(["guided", "blind", "mic"]);
const VALID_FRET_RANGES = new Set<FretRangePreset>([
  "1-12",
  "0-12",
  "1-5",
  "5-12",
  "12-24",
  "0-24",
]);
const VALID_BEATS = new Set<BeatsPerItem>([2, 4, 8]);

export const DEFAULT_NOTE_TRAINER_SETTINGS: NoteTrainerSettings = {
  mode: "guided",
  bpm: 90,
  beatsPerItem: 4,
  includeSharps: false,
  includeFlats: false,
  shuffleNotes: false,
  randomizerMode: false,
  loopCurrentNote: false,
  loopSequence: true,
  fretRange: "1-12",
  clickEnabled: true,
  referenceToneEnabled: true,
  blindTimedReveal: false,
  micExactOctave: true,
  micToleranceCents: 35,
  micShowDetectedOnNeck: true,
  micShowTargetHint: false,
  disabledStringIndices: [],
};

export function createEmptyNoteMasteryRecord(): NoteMasteryRecord {
  return {
    attempts: 0,
    correct: 0,
    recent: [],
    avgResponseMs: null,
  };
}

export function createEmptyByPitchClass(): Record<
  PitchClass,
  NoteMasteryRecord
> {
  const out = {} as Record<PitchClass, NoteMasteryRecord>;
  for (const pc of ALL_PITCH_CLASSES) {
    out[pc] = createEmptyNoteMasteryRecord();
  }
  return out;
}

export function createDefaultNoteTrainerState(): NoteTrainerPersistedState {
  return {
    settings: { ...DEFAULT_NOTE_TRAINER_SETTINGS },
    byPitchClass: createEmptyByPitchClass(),
    byStringMidi: {},
    byCell: {},
    sessionsCompleted: 0,
    totalHits: 0,
    totalAttempts: 0,
    bestStreak: 0,
    bestNoteHuntHits: 0,
    bestNoteHuntSweeps: 0,
    recentSessions: [],
  };
}

function clamp(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, value));
}

function sanitizeMasteryRecord(raw: unknown): NoteMasteryRecord {
  if (!raw || typeof raw !== "object") {
    return createEmptyNoteMasteryRecord();
  }
  const obj = raw as Record<string, unknown>;
  const attempts = Math.round(clamp(obj.attempts, 0, 1000000, 0));
  const correct = Math.round(clamp(obj.correct, 0, attempts, 0));
  const recent: (0 | 1)[] = Array.isArray(obj.recent)
    ? obj.recent
        .filter((v): v is 0 | 1 => v === 0 || v === 1)
        .slice(-12)
    : [];
  const avgResponseMs =
    typeof obj.avgResponseMs === "number" &&
    Number.isFinite(obj.avgResponseMs) &&
    obj.avgResponseMs >= 50 &&
    obj.avgResponseMs <= 60000
      ? Math.round(obj.avgResponseMs)
      : null;

  return { attempts, correct, recent, avgResponseMs };
}

export function sanitizeNoteTrainerState(
  raw: unknown,
): NoteTrainerPersistedState {
  const defaults = createDefaultNoteTrainerState();
  if (!raw || typeof raw !== "object") {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;
  const s =
    obj.settings && typeof obj.settings === "object"
      ? (obj.settings as Record<string, unknown>)
      : {};

  const disabledStringIndices = Array.isArray(s.disabledStringIndices)
    ? Array.from(
        new Set(
          s.disabledStringIndices.filter(
            (n): n is number =>
              typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 8,
          ),
        ),
      ).sort((a, b) => a - b)
    : [];

  const settings: NoteTrainerSettings = {
    mode: VALID_MODES.has(s.mode as NoteTrainerMode)
      ? (s.mode as NoteTrainerMode)
      : defaults.settings.mode,
    bpm: Math.round(clamp(s.bpm, 20, 300, defaults.settings.bpm)),
    beatsPerItem: VALID_BEATS.has(Number(s.beatsPerItem) as BeatsPerItem)
      ? (Number(s.beatsPerItem) as BeatsPerItem)
      : defaults.settings.beatsPerItem,
    includeSharps:
      typeof s.includeSharps === "boolean"
        ? s.includeSharps
        : defaults.settings.includeSharps,
    includeFlats:
      typeof s.includeFlats === "boolean"
        ? s.includeFlats
        : defaults.settings.includeFlats,
    shuffleNotes:
      typeof s.shuffleNotes === "boolean"
        ? s.shuffleNotes
        : defaults.settings.shuffleNotes,
    randomizerMode:
      typeof s.randomizerMode === "boolean"
        ? s.randomizerMode
        : defaults.settings.randomizerMode,
    loopCurrentNote:
      typeof s.loopCurrentNote === "boolean"
        ? s.loopCurrentNote
        : defaults.settings.loopCurrentNote,
    loopSequence:
      typeof s.loopSequence === "boolean"
        ? s.loopSequence
        : defaults.settings.loopSequence,
    fretRange: VALID_FRET_RANGES.has(s.fretRange as FretRangePreset)
      ? (s.fretRange as FretRangePreset)
      : defaults.settings.fretRange,
    clickEnabled:
      typeof s.clickEnabled === "boolean"
        ? s.clickEnabled
        : defaults.settings.clickEnabled,
    referenceToneEnabled:
      typeof s.referenceToneEnabled === "boolean"
        ? s.referenceToneEnabled
        : defaults.settings.referenceToneEnabled,
    blindTimedReveal:
      typeof s.blindTimedReveal === "boolean"
        ? s.blindTimedReveal
        : defaults.settings.blindTimedReveal,
    micExactOctave:
      typeof s.micExactOctave === "boolean"
        ? s.micExactOctave
        : defaults.settings.micExactOctave,
    micToleranceCents: Math.round(
      clamp(
        s.micToleranceCents,
        20,
        50,
        defaults.settings.micToleranceCents,
      ),
    ),
    micShowDetectedOnNeck:
      typeof s.micShowDetectedOnNeck === "boolean"
        ? s.micShowDetectedOnNeck
        : defaults.settings.micShowDetectedOnNeck,
    micShowTargetHint:
      typeof s.micShowTargetHint === "boolean"
        ? s.micShowTargetHint
        : defaults.settings.micShowTargetHint,
    disabledStringIndices,
  };

  const byPitchClass = createEmptyByPitchClass();
  if (obj.byPitchClass && typeof obj.byPitchClass === "object") {
    const rawPc = obj.byPitchClass as Record<string, unknown>;
    for (const pc of ALL_PITCH_CLASSES) {
      byPitchClass[pc] = sanitizeMasteryRecord(rawPc[String(pc)]);
    }
  }

  const byStringMidi: Record<string, NoteMasteryRecord> = {};
  if (obj.byStringMidi && typeof obj.byStringMidi === "object") {
    for (const [k, v] of Object.entries(
      obj.byStringMidi as Record<string, unknown>,
    )) {
      const midiNum = Number(k);
      if (Number.isInteger(midiNum) && midiNum >= 20 && midiNum <= 84) {
        byStringMidi[String(midiNum)] = sanitizeMasteryRecord(v);
      }
    }
  }

  const byCell: Record<string, NoteMasteryRecord> = {};
  if (obj.byCell && typeof obj.byCell === "object") {
    let cellCount = 0;
    for (const [k, v] of Object.entries(obj.byCell as Record<string, unknown>)) {
      if (cellCount >= 400) break;
      if (/^\d{2}:\d{1,2}$/.test(k)) {
        byCell[k] = sanitizeMasteryRecord(v);
        cellCount += 1;
      }
    }
  }

  const recentSessions: NoteTrainerSessionRecord[] = Array.isArray(
    obj.recentSessions,
  )
    ? obj.recentSessions
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .slice(0, 30)
        .map((item, idx) => ({
          id:
            typeof item.id === "string" && item.id
              ? item.id
              : `nt_sess_${idx}_${Date.now()}`,
          mode: VALID_MODES.has(item.mode as NoteTrainerMode)
            ? (item.mode as NoteTrainerMode)
            : "blind",
          tuningLabel:
            typeof item.tuningLabel === "string" && item.tuningLabel.trim()
              ? item.tuningLabel.trim().slice(0, 60)
              : "Guitar",
          fretRange: VALID_FRET_RANGES.has(item.fretRange as FretRangePreset)
            ? (item.fretRange as FretRangePreset)
            : "1-12",
          bpm:
            typeof item.bpm === "number" && Number.isFinite(item.bpm)
              ? Math.round(clamp(item.bpm, 20, 300, 90))
              : null,
          correct: Math.round(clamp(item.correct, 0, 10000, 0)),
          total: Math.round(clamp(item.total, 1, 10000, 1)),
          accuracy: Math.round(clamp(item.accuracy, 0, 100, 0)),
          durationSeconds: Math.round(
            clamp(item.durationSeconds, 0, 86400, 0),
          ),
          createdAt:
            typeof item.createdAt === "string"
              ? item.createdAt
              : new Date().toISOString(),
        }))
    : [];

  const totalAttempts = Math.round(clamp(obj.totalAttempts, 0, 1000000, 0));
  const totalHits = Math.round(clamp(obj.totalHits, 0, totalAttempts, 0));

  return {
    settings,
    byPitchClass,
    byStringMidi,
    byCell,
    sessionsCompleted: Math.round(clamp(obj.sessionsCompleted, 0, 100000, 0)),
    totalHits,
    totalAttempts,
    bestStreak: Math.round(clamp(obj.bestStreak, 0, 100000, 0)),
    bestNoteHuntHits: Math.round(clamp(obj.bestNoteHuntHits, 0, 10000, 0)),
    bestNoteHuntSweeps: Math.round(clamp(obj.bestNoteHuntSweeps, 0, 1000, 0)),
    recentSessions,
  };
}
