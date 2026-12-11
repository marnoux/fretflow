export type PitchClass = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

export type ScaleCategoryId =
  | "major"
  | "melodic-minor"
  | "harmonic-minor"
  | "harmonic-major"
  | "double-harmonic"
  | "middle-eastern"
  | "japanese"
  | "exotic"
  | "blues"
  | "major-pentatonic"
  | "minor-pentatonic"
  | "symmetrical";

export type FeelCategoryId =
  | "bright-happy"
  | "sad-moody"
  | "bluesy-gritty"
  | "dark-heavy"
  | "jazz-colors"
  | "exotic-cinematic";

export interface ScaleDefinition {
  id: string;
  name: string;
  shortName: string;
  mood: string;
  description: string;
  category: ScaleCategoryId;
  intervals: readonly number[]; // Semitones from root (0..11)
  degreeLabels?: readonly string[]; // Optional custom degree labels
  featured?: boolean;
  progressionFamily: "major" | "minor" | "phrygian" | "dominant" | "exotic";
}

export type ChordVoicing = "drone" | "power" | "triad" | "seventh";
export type CustomChordType = "bass" | "power" | "triad" | "seventh";
export type BassMode = "none" | "static" | "follow";

export type FretboardViewMode = "chord" | "pentatonic" | "safe" | "all";
export type FretboardLabelMode = "off" | "degrees" | "names" | "frets";
export type DegreeReferenceMode = "scale" | "chord";
export type TargetDegree = "1" | "3" | "5" | "7";
export type ScaleDegree = "1" | "2" | "3" | "4" | "5" | "6" | "7";

export type PlayTimeSignature =
  | "4/4"
  | "3/4"
  | "2/4"
  | "5/4"
  | "7/4"
  | "6/8"
  | "5/8"
  | "7/8"
  | "9/8"
  | "11/8"
  | "12/8"
  | "13/8"
  | "15/8"
  | "21/8";

export type BeatSoundMode =
  | "click"
  | "groove-4-4"
  | "groove-6-8"
  | "groove-7-4"
  | "metal-double-kick"
  | "metal-breakdown"
  | "metal-gallop"
  | "metal-thrash";

export type ChordSoundPreset = "default" | "pad" | "piano" | "guitar" | "high-gain";
export type FretboardSoundPreset = "piano" | "guitar" | "high-gain";
export type FretboardPalette = "classic" | "original" | "ember";
export type FretCount = 12 | 24;

/** Flat 2D diagram, or the 3D "player's view" of the neck */
export type FretboardBoardView = "flat" | "perspective";

export const PERSPECTIVE_TILT_MIN = 22;
export const PERSPECTIVE_TILT_MAX = 80;
export const PERSPECTIVE_TILT_DEFAULT = 46;

/** One-tap viewing angles for the 3D board, named after how the guitar is held */
export const PERSPECTIVE_TILT_PRESETS: readonly {
  id: string;
  label: string;
  tiltDeg: number;
  hint: string;
}[] = [
  {
    id: "standing",
    label: "Standing",
    tiltDeg: 32,
    hint: "Guitar on a strap: a shallow look down along the neck",
  },
  {
    id: "seated",
    label: "Seated",
    tiltDeg: PERSPECTIVE_TILT_DEFAULT,
    hint: "Guitar on your lap, looking down at the neck",
  },
  {
    id: "overhead",
    label: "Overhead",
    tiltDeg: 70,
    hint: "Almost straight down, closest to the 2D chart",
  },
];

export type FretboardFocusOverlay =
  | "none"
  | "island"
  | "chunks"
  | "inlays"
  | "octaves";

export type IslandStringSpan = 1 | 2 | 3;

export type StringCount = 4 | 5 | 6 | 7 | 8 | 9;

export interface TuningPreset {
  id: string;
  name: string;
  shortName: string;
  stringCount: StringCount;
  /** MIDI note numbers ordered from LOWEST string (thickest) to HIGHEST string (thinnest) */
  midiNotes: readonly number[];
  description?: string;
}

export interface TuningConfig {
  stringCount: StringCount;
  presetId: string; // preset id or "custom"
  /** MIDI notes ordered LOWEST to HIGHEST string */
  midiNotes: number[];
  customSaved?: {
    stringCount: StringCount;
    midiNotes: number[];
    label: string;
  } | null;
}

export type ChordQuality =
  | "bass"
  | "power"
  | "maj"
  | "min"
  | "dim"
  | "aug"
  | "sus2"
  | "sus4"
  | "maj7"
  | "min7"
  | "dom7"
  | "min7b5"
  | "dim7"
  | "minMaj7"
  | "maj7sharp5"
  | "dom7b5"
  | "dom7sharp5";

export interface DiatonicChord {
  degreeIndex: number; // 0..N-1
  roman: string; // e.g. "I", "ii", "vii°"
  rootPc: PitchClass;
  rootName: string; // e.g. "A", "C♯"
  symbol: string; // e.g. "A", "Bm", "G♯°", "Amaj7", "G♯ø7"
  suffix: string; // e.g. "", "m", "°", "maj7", "m7", "7", "ø7"
  quality: ChordQuality;
  /** Pitch classes included in the active voicing */
  pitchClasses: PitchClass[];
  /** Always contains [1, 3, 5, 7] pitch classes for fretboard target/shape classification */
  fullArpeggioPcs: {
    root: PitchClass;
    third: PitchClass | null;
    fifth: PitchClass | null;
    seventh: PitchClass | null;
  };
  noteNames: string[]; // Formatted chord tones e.g. ["A", "C♯", "E"]
  /** MIDI notes voiced nicely around octave 3-4 for chord playback */
  voicedMidi: number[];
  /** Bass MIDI note around octave 2 */
  bassMidi: number;
}

export interface ProgressionPreset {
  id: string;
  name: string;
  /** Scale degree indices (0-based, e.g. 0 = I, 4 = V) */
  degrees: number[];
  romanLabel: string; // e.g. "I–V"
  family:
    | "major"
    | "minor"
    | "phrygian"
    | "dominant"
    | "exotic"
    | "any"
    | "drop-a-barre";
  /** Optional semitone/fret offsets from root for 1-finger Drop A power chord barre progressions */
  barreFrets?: readonly number[];
  /** Optional short metal mood/vibe tag */
  moodTag?: string;
  /** Optional recommended scale id for Drop A barre presets */
  recommendedScaleId?: string;
}

export type RiffStepKind = "chug" | "note" | "rest";
export type RiffStringRole = "low" | "mid";
export type RiffSubdivision = "8th" | "16th";
export type RiffHarmonyDirection = "above" | "below";

export interface RiffStep {
  kind: RiffStepKind;
  /** Fret 0..12 on the pedal/melody root string (7th low A or 5th mid A in Drop A) */
  fret: number;
  /** "low" = lowest drop string (7th str A1), "mid" = octave-up mirror string (5th str A2) */
  stringRole: RiffStringRole;
  /** Palm-muted chug vs open ringing note */
  palmMute: boolean;
}

export interface RiffPattern {
  id: string;
  name: string;
  subdivision: RiffSubdivision;
  steps: RiffStep[];
}

export interface RiffLabState {
  subdivision: RiffSubdivision;
  harmonizerEnabled: boolean;
  harmonyDirection: RiffHarmonyDirection;
  withDrums: boolean;
  steps: RiffStep[];
  savedRiffs: RiffPattern[];
}

export interface CustomProgressionStep {
  id: string;
  /** Total beats this step occupies */
  durationBeats: number;
  /** If true, silence/rest */
  isSilence?: boolean;
  /** "in-scale" resolves relative to active root (or borrowed mode); "any" is absolute chord */
  source: "in-scale" | "any";
  /** For in-scale chords: mode/scale id (optional, defaults to current scale) */
  borrowedScaleId?: string;
  /** For in-scale chords: 0-based scale degree */
  degreeIndex?: number;
  /** For in-scale chords: chord voicing type override */
  chordType?: CustomChordType;
  /** For "any" chords: absolute root pitch class */
  anyRootPc?: PitchClass;
  /** For "any" chords: quality */
  anyQuality?: ChordQuality;
}

export interface CustomProgression {
  id: string;
  name: string;
  timeSignature: PlayTimeSignature;
  loopBars: number;
  steps: CustomProgressionStep[];
  createdAt: string;
  updatedAt: string;
}

export interface MixerState {
  /** Gain in dB (-36 to +6, default 0) */
  chordsDb: number;
  fretboardDb: number;
  beatDb: number;
  masterDb: number;
  chordsMuted: boolean;
  fretboardMuted: boolean;
  beatMuted: boolean;
  masterMuted: boolean;
  chordSound: ChordSoundPreset;
  fretboardSound: FretboardSoundPreset;
  reverbMix: number; // 0..100 (default 40)
  reverbDecay: number; // 0.3..4.0 seconds (default 1.6)
  noteMixer: {
    drone: number; // 0..100
    root: number; // 0..100
    third: number; // 0..100
    fifth: number; // 0..100
    seventh: number; // 0..100
  };
}

export interface FretboardDisplaySettings {
  leftHanded: boolean;
  showFretPositionDots: boolean;
  showNeckInlays: boolean;
  fretCount: FretCount;
  palette: FretboardPalette;
  colourByDegree: boolean;
  moneyNotes: boolean;
  showTips: boolean;
  /** Visually links & mirrors patterns between 7th (low A) and 5th (A) strings in drop tunings */
  mirrorFifthString: boolean;
  /** Anti-overload ADHD focus overlay mode */
  focusOverlay: FretboardFocusOverlay;
  /** Low-to-high index of lower string in Island mode (e.g. 0 = 7th+6th[+5th]) */
  islandLowerStringIdx: number;
  /** Number of adjacent strings highlighted in Island mode (1 = full string, 2 or 3 = 5-fret window) */
  islandStringSpan: IslandStringSpan;
  /** Starting fret of the 5-fret window in Island mode */
  islandStartFret: number;
  /** Anchor fret for Chunked 3NPS Position Grouping (e.g. 5 = 5th position) */
  chunkAnchorFret: number;
  /** Highlight scale-specific color tension targets (e.g. ♭2 → 1, 7 → 1) on the fretboard */
  showColorTargets: boolean;
  /** Flat 2D board or 3D player's-view board */
  boardView: FretboardBoardView;
  /** 3D camera elevation above the fretboard, degrees */
  perspectiveTilt: number;
  /** Show the bouncing note ball on the flat 2D board too */
  showBallIn2D: boolean;
  /** Reference root for degree labels, 1–7 colours, and legend ("scale" = key root, "chord" = active chord root) */
  degreeReference: DegreeReferenceMode;
  /** Custom subset of scale degrees to display (null = follow fretboardView preset) */
  visibleDegrees: ScaleDegree[] | null;
}

export interface ScalePlayerPersistedState {
  schemaVersion: number;
  rootPc: PitchClass;
  scaleId: string;
  jamScaleId: string | null;
  fretboardView: FretboardViewMode;
  labelMode: FretboardLabelMode;
  targetDegree: TargetDegree;
  neckLocked: boolean;
  voicing: ChordVoicing;
  bassMode: BassMode;
  bpm: number;
  timeSignature: PlayTimeSignature;
  beatSound: BeatSoundMode;
  barsPerChord: number;
  activeProgressionId: string; // preset id, custom progression id, or "auto"
  customProgressions: CustomProgression[];
  tuning: TuningConfig;
  mixer: MixerState;
  display: FretboardDisplaySettings;
  riffLab: RiffLabState;
  hasDismissedStartTip: boolean;
}
