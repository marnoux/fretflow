import type {
  BeatSoundMode,
  ChordSoundPreset,
  ChordVoicing,
  DegreeReferenceMode,
  FretCount,
  FretboardFocusOverlay,
  FretboardLabelMode,
  FretboardPalette,
  FretboardSoundPreset,
  FretboardViewMode,
  IslandStringSpan,
  MixerState,
  PitchClass,
  PlayTimeSignature,
  ScaleDegree,
  ScalePlayerPersistedState,
  StringCount,
  TargetDegree,
} from "../types/scalePlayer";
import {
  PERSPECTIVE_TILT_DEFAULT,
  PERSPECTIVE_TILT_MAX,
  PERSPECTIVE_TILT_MIN,
} from "../types/scalePlayer";
import { PLAY_TIME_SIGNATURES, SCALE_BY_ID } from "./musicTheory";
import { createDefaultTuningConfig } from "./tunings";
import {
  createDefaultRiffLabState,
  sanitizeRiffLabState,
} from "./riffSequencerEngine";

export const SCALE_PLAYER_STORAGE_KEY = "fretflow_scale_player_v1" as const;
export const SCALE_PLAYER_SCHEMA_VERSION = 3 as const;

export const DEFAULT_MIXER_STATE: MixerState = {
  chordsDb: 0,
  fretboardDb: 0,
  beatDb: 0,
  masterDb: 0,
  chordsMuted: false,
  fretboardMuted: false,
  beatMuted: false,
  masterMuted: false,
  chordSound: "default",
  fretboardSound: "piano",
  reverbMix: 40,
  reverbDecay: 1.6,
  noteMixer: {
    drone: 80,
    root: 100,
    third: 85,
    fifth: 85,
    seventh: 80,
  },
};

export function createDefaultScalePlayerState(): ScalePlayerPersistedState {
  return {
    schemaVersion: SCALE_PLAYER_SCHEMA_VERSION,
    rootPc: 9, // A (pairs directly with 7-string Drop A!)
    scaleId: "aeolian", // A Natural Minor default for Drop A Metal
    jamScaleId: null,
    fretboardView: "all",
    labelMode: "off",
    targetDegree: "1",
    neckLocked: false,
    voicing: "triad",
    bassMode: "static",
    bpm: 135,
    timeSignature: "4/4",
    beatSound: "click",
    barsPerChord: 1,
    activeProgressionId: "minor-axis",
    customProgressions: [],
    tuning: createDefaultTuningConfig(),
    mixer: {
      ...DEFAULT_MIXER_STATE,
      noteMixer: { ...DEFAULT_MIXER_STATE.noteMixer },
    },
    display: {
      leftHanded: false,
      showFretPositionDots: true,
      showNeckInlays: true,
      fretCount: 24,
      palette: "original",
      colourByDegree: true,
      moneyNotes: true,
      showTips: true,
      mirrorFifthString: false,
      focusOverlay: "none",
      islandLowerStringIdx: 0,
      islandStringSpan: 2,
      islandStartFret: 5,
      chunkAnchorFret: 5,
      showColorTargets: false,
      boardView: "flat",
      perspectiveTilt: PERSPECTIVE_TILT_DEFAULT,
      showBallIn2D: false,
      degreeReference: "scale",
      visibleDegrees: null,
    },
    riffLab: createDefaultRiffLabState(),
    hasDismissedStartTip: false,
  };
}

function clamp(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, v));
}

const VALID_VIEWS = new Set<FretboardViewMode>([
  "chord",
  "pentatonic",
  "safe",
  "all",
]);
const VALID_SCALE_DEGREES = new Set<ScaleDegree>([
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
]);
const VALID_LABELS = new Set<FretboardLabelMode>([
  "off",
  "degrees",
  "names",
  "frets",
]);
const VALID_TARGETS = new Set<TargetDegree>(["1", "3", "5", "7"]);
const VALID_VOICINGS = new Set<ChordVoicing>([
  "drone",
  "power",
  "triad",
  "seventh",
]);
const VALID_BASS = new Set(["none", "static", "follow"]);
const VALID_BEAT_SOUNDS = new Set<BeatSoundMode>([
  "click",
  "groove-4-4",
  "groove-6-8",
  "groove-7-4",
  "metal-double-kick",
  "metal-breakdown",
  "metal-gallop",
  "metal-thrash",
]);
const VALID_CHORD_SOUNDS = new Set<ChordSoundPreset>([
  "default",
  "pad",
  "piano",
  "guitar",
  "high-gain",
]);
const VALID_FRET_SOUNDS = new Set<FretboardSoundPreset>([
  "piano",
  "guitar",
  "high-gain",
]);
const VALID_FOCUS_OVERLAYS = new Set<FretboardFocusOverlay>([
  "none",
  "island",
  "chunks",
  "inlays",
  "octaves",
]);
const VALID_PALETTES = new Set<FretboardPalette>([
  "classic",
  "original",
  "ember",
]);
const VALID_TIME_SIGS = new Set<string>(PLAY_TIME_SIGNATURES);
const VALID_STRING_COUNTS = new Set<number>([4, 5, 6, 7, 8, 9]);
const VALID_FRET_COUNTS = new Set<FretCount>([12, 24]);

export function sanitizeScalePlayerState(
  raw: unknown,
): ScalePlayerPersistedState | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const defaults = createDefaultScalePlayerState();

  const rawTuning =
    obj.tuning && typeof obj.tuning === "object"
      ? (obj.tuning as Record<string, unknown>)
      : null;

  let tuning = defaults.tuning;
  if (
    rawTuning &&
    VALID_STRING_COUNTS.has(Number(rawTuning.stringCount)) &&
    Array.isArray(rawTuning.midiNotes) &&
    rawTuning.midiNotes.length === Number(rawTuning.stringCount) &&
    rawTuning.midiNotes.every((n) => typeof n === "number" && Number.isFinite(n))
  ) {
    const stringCount = Number(rawTuning.stringCount) as StringCount;
    tuning = {
      stringCount,
      presetId:
        typeof rawTuning.presetId === "string" ? rawTuning.presetId : "custom",
      midiNotes: rawTuning.midiNotes.map((n) =>
        Math.max(18, Math.min(84, Math.round(Number(n)))),
      ),
      customSaved:
        rawTuning.customSaved && typeof rawTuning.customSaved === "object"
          ? (rawTuning.customSaved as ScalePlayerPersistedState["tuning"]["customSaved"])
          : null,
    };
  }

  const rawMixer =
    obj.mixer && typeof obj.mixer === "object"
      ? (obj.mixer as Record<string, unknown>)
      : {};
  const rawNoteMixer =
    rawMixer.noteMixer && typeof rawMixer.noteMixer === "object"
      ? (rawMixer.noteMixer as Record<string, unknown>)
      : {};

  const mixer: MixerState = {
    chordsDb: clamp(rawMixer.chordsDb, -36, 6, DEFAULT_MIXER_STATE.chordsDb),
    fretboardDb: clamp(
      rawMixer.fretboardDb,
      -36,
      6,
      DEFAULT_MIXER_STATE.fretboardDb,
    ),
    beatDb: clamp(rawMixer.beatDb, -36, 6, DEFAULT_MIXER_STATE.beatDb),
    masterDb: clamp(rawMixer.masterDb, -36, 6, DEFAULT_MIXER_STATE.masterDb),
    chordsMuted: Boolean(rawMixer.chordsMuted),
    fretboardMuted: Boolean(rawMixer.fretboardMuted),
    beatMuted: Boolean(rawMixer.beatMuted),
    masterMuted: Boolean(rawMixer.masterMuted),
    chordSound: VALID_CHORD_SOUNDS.has(rawMixer.chordSound as ChordSoundPreset)
      ? (rawMixer.chordSound as ChordSoundPreset)
      : DEFAULT_MIXER_STATE.chordSound,
    fretboardSound: VALID_FRET_SOUNDS.has(
      rawMixer.fretboardSound as FretboardSoundPreset,
    )
      ? (rawMixer.fretboardSound as FretboardSoundPreset)
      : DEFAULT_MIXER_STATE.fretboardSound,
    reverbMix: clamp(rawMixer.reverbMix, 0, 100, DEFAULT_MIXER_STATE.reverbMix),
    reverbDecay: clamp(
      rawMixer.reverbDecay,
      0.3,
      4.0,
      DEFAULT_MIXER_STATE.reverbDecay,
    ),
    noteMixer: {
      drone: clamp(
        rawNoteMixer.drone,
        0,
        100,
        DEFAULT_MIXER_STATE.noteMixer.drone,
      ),
      root: clamp(
        rawNoteMixer.root,
        0,
        100,
        DEFAULT_MIXER_STATE.noteMixer.root,
      ),
      third: clamp(
        rawNoteMixer.third,
        0,
        100,
        DEFAULT_MIXER_STATE.noteMixer.third,
      ),
      fifth: clamp(
        rawNoteMixer.fifth,
        0,
        100,
        DEFAULT_MIXER_STATE.noteMixer.fifth,
      ),
      seventh: clamp(
        rawNoteMixer.seventh,
        0,
        100,
        DEFAULT_MIXER_STATE.noteMixer.seventh,
      ),
    },
  };

  const rawDisplay =
    obj.display && typeof obj.display === "object"
      ? (obj.display as Record<string, unknown>)
      : {};

  const rawSchemaVersion =
    typeof obj.schemaVersion === "number" && Number.isFinite(obj.schemaVersion)
      ? Math.floor(obj.schemaVersion)
      : 1;
  const rawBarsPerChord = Math.round(
    clamp(obj.barsPerChord, 1, 16, defaults.barsPerChord),
  );
  // v1 defaulted barsPerChord to 2; migrate existing v1 saves from 2 → 1 bar so
  // chord progressions switch twice as fast while respecting future v2+ choices.
  const barsPerChord =
    rawSchemaVersion < 2 && rawBarsPerChord === 2 ? 1 : rawBarsPerChord;

  // v1–v2 defaulted to Safe mode with colourByDegree & moneyNotes off; migrate
  // pre-v3 saves to full-neck All mode with 7-degree colouring & filled chord squares
  // while respecting any choices saved under v3+.
  const rawFretboardView = VALID_VIEWS.has(obj.fretboardView as FretboardViewMode)
    ? (obj.fretboardView as FretboardViewMode)
    : defaults.fretboardView;
  const fretboardView: FretboardViewMode =
    rawSchemaVersion < 3 && rawFretboardView === "safe"
      ? "all"
      : rawFretboardView;
  const colourByDegree =
    rawSchemaVersion < 3
      ? true
      : rawDisplay.colourByDegree !== undefined
        ? Boolean(rawDisplay.colourByDegree)
        : defaults.display.colourByDegree;
  const moneyNotes =
    rawSchemaVersion < 3
      ? true
      : rawDisplay.moneyNotes !== undefined
        ? Boolean(rawDisplay.moneyNotes)
        : defaults.display.moneyNotes;
  const rawVisibleDegrees = Array.isArray(rawDisplay.visibleDegrees)
    ? Array.from(
        new Set(
          rawDisplay.visibleDegrees.filter((d): d is ScaleDegree =>
            VALID_SCALE_DEGREES.has(d as ScaleDegree),
          ),
        ),
      )
    : null;
  const visibleDegrees =
    rawVisibleDegrees && rawVisibleDegrees.length > 0
      ? rawVisibleDegrees
      : null;
  const degreeReference: DegreeReferenceMode =
    rawDisplay.degreeReference === "chord" ? "chord" : "scale";
  const islandStringSpan: IslandStringSpan =
    rawDisplay.islandStringSpan === 1
      ? 1
      : rawDisplay.islandStringSpan === 3
        ? 3
        : 2;

  return {
    schemaVersion: Math.max(SCALE_PLAYER_SCHEMA_VERSION, rawSchemaVersion),
    rootPc: Math.round(clamp(obj.rootPc, 0, 11, defaults.rootPc)) as PitchClass,
    scaleId:
      typeof obj.scaleId === "string" && SCALE_BY_ID.has(obj.scaleId)
        ? obj.scaleId
        : defaults.scaleId,
    jamScaleId:
      typeof obj.jamScaleId === "string" && SCALE_BY_ID.has(obj.jamScaleId)
        ? obj.jamScaleId
        : null,
    fretboardView,
    labelMode: VALID_LABELS.has(obj.labelMode as FretboardLabelMode)
      ? (obj.labelMode as FretboardLabelMode)
      : defaults.labelMode,
    targetDegree: VALID_TARGETS.has(obj.targetDegree as TargetDegree)
      ? (obj.targetDegree as TargetDegree)
      : defaults.targetDegree,
    neckLocked: Boolean(obj.neckLocked),
    voicing: VALID_VOICINGS.has(obj.voicing as ChordVoicing)
      ? (obj.voicing as ChordVoicing)
      : defaults.voicing,
    bassMode: VALID_BASS.has(String(obj.bassMode))
      ? (obj.bassMode as ScalePlayerPersistedState["bassMode"])
      : defaults.bassMode,
    bpm: Math.round(clamp(obj.bpm, 40, 240, defaults.bpm)),
    timeSignature: VALID_TIME_SIGS.has(String(obj.timeSignature))
      ? (obj.timeSignature as PlayTimeSignature)
      : defaults.timeSignature,
    beatSound: VALID_BEAT_SOUNDS.has(obj.beatSound as BeatSoundMode)
      ? (obj.beatSound as BeatSoundMode)
      : defaults.beatSound,
    barsPerChord,
    activeProgressionId:
      typeof obj.activeProgressionId === "string" && obj.activeProgressionId
        ? obj.activeProgressionId
        : defaults.activeProgressionId,
    customProgressions: Array.isArray(obj.customProgressions)
      ? (obj.customProgressions as ScalePlayerPersistedState["customProgressions"])
      : [],
    tuning,
    mixer,
    display: {
      leftHanded: Boolean(rawDisplay.leftHanded),
      showFretPositionDots:
        rawDisplay.showFretPositionDots !== undefined
          ? Boolean(rawDisplay.showFretPositionDots)
          : defaults.display.showFretPositionDots,
      showNeckInlays:
        rawDisplay.showNeckInlays !== undefined
          ? Boolean(rawDisplay.showNeckInlays)
          : defaults.display.showNeckInlays,
      fretCount: VALID_FRET_COUNTS.has(Number(rawDisplay.fretCount) as FretCount)
        ? (Number(rawDisplay.fretCount) as FretCount)
        : defaults.display.fretCount,
      palette: VALID_PALETTES.has(rawDisplay.palette as FretboardPalette)
        ? (rawDisplay.palette as FretboardPalette)
        : defaults.display.palette,
      colourByDegree,
      moneyNotes,
      showTips:
        rawDisplay.showTips !== undefined
          ? Boolean(rawDisplay.showTips)
          : defaults.display.showTips,
      mirrorFifthString: Boolean(rawDisplay.mirrorFifthString),
      focusOverlay: VALID_FOCUS_OVERLAYS.has(
        rawDisplay.focusOverlay as FretboardFocusOverlay,
      )
        ? (rawDisplay.focusOverlay as FretboardFocusOverlay)
        : defaults.display.focusOverlay,
      islandLowerStringIdx: Math.round(
        clamp(
          rawDisplay.islandLowerStringIdx,
          0,
          Math.max(0, tuning.stringCount - islandStringSpan),
          defaults.display.islandLowerStringIdx,
        ),
      ),
      islandStringSpan,
      islandStartFret: Math.round(
        clamp(
          rawDisplay.islandStartFret,
          0,
          19,
          defaults.display.islandStartFret,
        ),
      ),
      chunkAnchorFret: Math.round(
        clamp(
          rawDisplay.chunkAnchorFret,
          0,
          17,
          defaults.display.chunkAnchorFret,
        ),
      ),
      showColorTargets: Boolean(rawDisplay.showColorTargets),
      boardView:
        rawDisplay.boardView === "perspective" ? "perspective" : "flat",
      perspectiveTilt: Math.round(
        clamp(
          rawDisplay.perspectiveTilt,
          PERSPECTIVE_TILT_MIN,
          PERSPECTIVE_TILT_MAX,
          defaults.display.perspectiveTilt,
        ),
      ),
      showBallIn2D: rawDisplay.showBallIn2D === true,
      degreeReference,
      visibleDegrees,
    },
    riffLab: sanitizeRiffLabState(obj.riffLab),
    hasDismissedStartTip: Boolean(obj.hasDismissedStartTip),
  };
}
