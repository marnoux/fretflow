import type {
  ChordQuality,
  ChordVoicing,
  CustomChordType,
  CustomProgression,
  CustomProgressionStep,
  DegreeReferenceMode,
  DiatonicChord,
  FeelCategoryId,
  PitchClass,
  PlayTimeSignature,
  ProgressionPreset,
  ScaleCategoryId,
  ScaleDefinition,
  ScaleDegree,
  TargetDegree,
} from "../types/scalePlayer";
import { FLAT_NAMES, SHARP_NAMES } from "./tunings";

export interface RootOption {
  pc: PitchClass;
  label: string;
  shortLabel: string;
  preferFlats: boolean;
}

export const ROOT_OPTIONS: readonly RootOption[] = [
  { pc: 0, label: "C", shortLabel: "C", preferFlats: false },
  { pc: 1, label: "C♯/D♭", shortLabel: "C♯", preferFlats: false },
  { pc: 2, label: "D", shortLabel: "D", preferFlats: false },
  { pc: 3, label: "D♯/E♭", shortLabel: "E♭", preferFlats: true },
  { pc: 4, label: "E", shortLabel: "E", preferFlats: false },
  { pc: 5, label: "F", shortLabel: "F", preferFlats: true },
  { pc: 6, label: "F♯/G♭", shortLabel: "F♯", preferFlats: false },
  { pc: 7, label: "G", shortLabel: "G", preferFlats: false },
  { pc: 8, label: "G♯/A♭", shortLabel: "A♭", preferFlats: true },
  { pc: 9, label: "A", shortLabel: "A", preferFlats: false },
  { pc: 10, label: "A♯/B♭", shortLabel: "B♭", preferFlats: true },
  { pc: 11, label: "B", shortLabel: "B", preferFlats: false },
] as const;

export const PLAY_TIME_SIGNATURES: readonly PlayTimeSignature[] = [
  "4/4",
  "3/4",
  "2/4",
  "5/4",
  "7/4",
  "6/8",
  "5/8",
  "7/8",
  "9/8",
  "11/8",
  "12/8",
  "13/8",
  "15/8",
  "21/8",
] as const;

export interface TimeSignatureSpec {
  id: PlayTimeSignature;
  numerator: number;
  denominator: 4 | 8;
  /** Number of musical beats/pulses per bar used for steps & bar duration */
  beatsPerBar: number;
  /** Accent indices (0-based beat index) for strong/secondary beat emphasis */
  accentBeats: readonly number[];
  /** Step duration multiplier relative to a quarter note (1 for /4, 0.5 for /8) */
  beatQuarterMultiplier: number;
}

export const TIME_SIGNATURE_SPECS: Record<PlayTimeSignature, TimeSignatureSpec> =
  {
    "4/4": {
      id: "4/4",
      numerator: 4,
      denominator: 4,
      beatsPerBar: 4,
      accentBeats: [0, 2],
      beatQuarterMultiplier: 1,
    },
    "3/4": {
      id: "3/4",
      numerator: 3,
      denominator: 4,
      beatsPerBar: 3,
      accentBeats: [0],
      beatQuarterMultiplier: 1,
    },
    "2/4": {
      id: "2/4",
      numerator: 2,
      denominator: 4,
      beatsPerBar: 2,
      accentBeats: [0],
      beatQuarterMultiplier: 1,
    },
    "5/4": {
      id: "5/4",
      numerator: 5,
      denominator: 4,
      beatsPerBar: 5,
      accentBeats: [0, 3],
      beatQuarterMultiplier: 1,
    },
    "7/4": {
      id: "7/4",
      numerator: 7,
      denominator: 4,
      beatsPerBar: 7,
      accentBeats: [0, 4],
      beatQuarterMultiplier: 1,
    },
    "6/8": {
      id: "6/8",
      numerator: 6,
      denominator: 8,
      beatsPerBar: 6,
      accentBeats: [0, 3],
      beatQuarterMultiplier: 0.5,
    },
    "5/8": {
      id: "5/8",
      numerator: 5,
      denominator: 8,
      beatsPerBar: 5,
      accentBeats: [0, 3],
      beatQuarterMultiplier: 0.5,
    },
    "7/8": {
      id: "7/8",
      numerator: 7,
      denominator: 8,
      beatsPerBar: 7,
      accentBeats: [0, 2, 4],
      beatQuarterMultiplier: 0.5,
    },
    "9/8": {
      id: "9/8",
      numerator: 9,
      denominator: 8,
      beatsPerBar: 9,
      accentBeats: [0, 3, 6],
      beatQuarterMultiplier: 0.5,
    },
    "11/8": {
      id: "11/8",
      numerator: 11,
      denominator: 8,
      beatsPerBar: 11,
      accentBeats: [0, 3, 6, 9],
      beatQuarterMultiplier: 0.5,
    },
    "12/8": {
      id: "12/8",
      numerator: 12,
      denominator: 8,
      beatsPerBar: 12,
      accentBeats: [0, 3, 6, 9],
      beatQuarterMultiplier: 0.5,
    },
    "13/8": {
      id: "13/8",
      numerator: 13,
      denominator: 8,
      beatsPerBar: 13,
      accentBeats: [0, 3, 6, 9, 11],
      beatQuarterMultiplier: 0.5,
    },
    "15/8": {
      id: "15/8",
      numerator: 15,
      denominator: 8,
      beatsPerBar: 15,
      accentBeats: [0, 3, 6, 9, 12],
      beatQuarterMultiplier: 0.5,
    },
    "21/8": {
      id: "21/8",
      numerator: 21,
      denominator: 8,
      beatsPerBar: 21,
      accentBeats: [0, 3, 6, 9, 12, 15, 18],
      beatQuarterMultiplier: 0.5,
    },
  };

export interface ScaleCategoryMeta {
  id: ScaleCategoryId;
  title: string;
  subtitle: string;
}

export const SCALE_CATEGORIES: readonly ScaleCategoryMeta[] = [
  { id: "major", title: "Major", subtitle: "7 modes, bright to dark" },
  {
    id: "melodic-minor",
    title: "Melodic Minor",
    subtitle: "jazz tension",
  },
  { id: "harmonic-minor", title: "Harmonic Minor", subtitle: "dramatic" },
  { id: "harmonic-major", title: "Harmonic Major", subtitle: "cinematic" },
  {
    id: "double-harmonic",
    title: "Double Harmonic",
    subtitle: "exotic, intense",
  },
  {
    id: "middle-eastern",
    title: "Middle Eastern",
    subtitle: "Spanish / Arabic",
  },
  { id: "japanese", title: "Japanese", subtitle: "sparse, evocative" },
  { id: "exotic", title: "Exotic", subtitle: "use your ears" },
  { id: "blues", title: "Blues", subtitle: "six gritty notes" },
  {
    id: "major-pentatonic",
    title: "Major Pentatonic",
    subtitle: "five safe notes",
  },
  {
    id: "minor-pentatonic",
    title: "Minor Pentatonic",
    subtitle: "rock / blues",
  },
  {
    id: "symmetrical",
    title: "Symmetrical",
    subtitle: "whole tone / diminished",
  },
] as const;

export interface FeelCategoryMeta {
  id: FeelCategoryId;
  title: string;
  scaleIds: readonly string[];
}

export const FEEL_CATEGORIES: readonly FeelCategoryMeta[] = [
  {
    id: "bright-happy",
    title: "Bright & happy",
    scaleIds: ["ionian", "lydian", "major-pentatonic"],
  },
  {
    id: "sad-moody",
    title: "Sad & moody",
    scaleIds: ["aeolian", "dorian", "harmonic-minor"],
  },
  {
    id: "bluesy-gritty",
    title: "Bluesy & gritty",
    scaleIds: ["minor-pentatonic", "blues", "mixolydian"],
  },
  {
    id: "dark-heavy",
    title: "Dark & heavy",
    scaleIds: ["phrygian-dominant", "phrygian", "hungarian-minor"],
  },
  {
    id: "jazz-colors",
    title: "Jazz colors",
    scaleIds: ["lydian-dominant", "altered", "melodic-minor"],
  },
  {
    id: "exotic-cinematic",
    title: "Exotic & cinematic",
    scaleIds: ["double-harmonic", "whole-tone", "hirajoshi"],
  },
] as const;

/**
 * Complete catalog of all 53 scales, 100% unlocked offline.
 */
export const SCALES: readonly ScaleDefinition[] = [
  // 1. Major (7)
  {
    id: "ionian",
    name: "Major (Ionian)",
    shortName: "Ionian",
    mood: "Happy",
    description: "Bright, happy major",
    category: "major",
    intervals: [0, 2, 4, 5, 7, 9, 11],
    featured: true,
    progressionFamily: "major",
  },
  {
    id: "dorian",
    name: "Dorian",
    shortName: "Dorian",
    mood: "Moody",
    description: "Minor with a lift",
    category: "major",
    intervals: [0, 2, 3, 5, 7, 9, 10],
    featured: true,
    progressionFamily: "minor",
  },
  {
    id: "phrygian",
    name: "Phrygian",
    shortName: "Phrygian",
    mood: "Dark",
    description: "Dark, Spanish edge",
    category: "major",
    intervals: [0, 1, 3, 5, 7, 8, 10],
    featured: true,
    progressionFamily: "phrygian",
  },
  {
    id: "lydian",
    name: "Lydian",
    shortName: "Lydian",
    mood: "Dreamy",
    description: "Dreamy, floating",
    category: "major",
    intervals: [0, 2, 4, 6, 7, 9, 11],
    featured: true,
    progressionFamily: "major",
  },
  {
    id: "mixolydian",
    name: "Mixolydian",
    shortName: "Mixolydian",
    mood: "Bluesy",
    description: "Dominant, bluesy",
    category: "major",
    intervals: [0, 2, 4, 5, 7, 9, 10],
    featured: true,
    progressionFamily: "dominant",
  },
  {
    id: "aeolian",
    name: "Minor (Aeolian)",
    shortName: "Aeolian",
    mood: "Sad",
    description: "Natural minor, sad",
    category: "major",
    intervals: [0, 2, 3, 5, 7, 8, 10],
    featured: true,
    progressionFamily: "minor",
  },
  {
    id: "locrian",
    name: "Locrian",
    shortName: "Locrian",
    mood: "Tense",
    description: "Unstable, tense",
    category: "major",
    intervals: [0, 1, 3, 5, 6, 8, 10],
    progressionFamily: "phrygian",
  },

  // 2. Melodic Minor (7)
  {
    id: "melodic-minor",
    name: "Melodic Minor",
    shortName: "Melodic Minor",
    mood: "Jazz",
    description: "Smooth jazz minor",
    category: "melodic-minor",
    intervals: [0, 2, 3, 5, 7, 9, 11],
    featured: true,
    progressionFamily: "minor",
  },
  {
    id: "dorian-b2",
    name: "Dorian ♭2",
    shortName: "Dorian ♭2",
    mood: "Jazz",
    description: "Phrygian with natural 6",
    category: "melodic-minor",
    intervals: [0, 1, 3, 5, 7, 9, 10],
    progressionFamily: "phrygian",
  },
  {
    id: "lydian-augmented",
    name: "Lydian Augmented",
    shortName: "Lydian Augmented",
    mood: "Jazz",
    description: "Bright augmented shimmer",
    category: "melodic-minor",
    intervals: [0, 2, 4, 6, 8, 9, 11],
    progressionFamily: "major",
  },
  {
    id: "lydian-dominant",
    name: "Lydian Dominant",
    shortName: "Lydian Dominant",
    mood: "Jazz",
    description: "Bright + bluesy",
    category: "melodic-minor",
    intervals: [0, 2, 4, 6, 7, 9, 10],
    featured: true,
    progressionFamily: "dominant",
  },
  {
    id: "mixolydian-b6",
    name: "Mixolydian ♭6",
    shortName: "Mixolydian ♭6",
    mood: "Bittersweet",
    description: "Major with dark resolve",
    category: "melodic-minor",
    intervals: [0, 2, 4, 5, 7, 8, 10],
    progressionFamily: "dominant",
  },
  {
    id: "locrian-sharp2",
    name: "Locrian #2",
    shortName: "Locrian #2",
    mood: "Jazz",
    description: "Half-diminished jazz",
    category: "melodic-minor",
    intervals: [0, 2, 3, 5, 6, 8, 10],
    progressionFamily: "minor",
  },
  {
    id: "altered",
    name: "Altered",
    shortName: "Altered",
    mood: "Jazz",
    description: "Max tension, jazz",
    category: "melodic-minor",
    intervals: [0, 1, 3, 4, 6, 8, 10],
    featured: true,
    progressionFamily: "dominant",
  },

  // 3. Harmonic Minor (7)
  {
    id: "harmonic-minor",
    name: "Harmonic Minor",
    shortName: "Harmonic Minor",
    mood: "Dramatic",
    description: "Dramatic, classical",
    category: "harmonic-minor",
    intervals: [0, 2, 3, 5, 7, 8, 11],
    featured: true,
    progressionFamily: "minor",
  },
  {
    id: "locrian-sharp6",
    name: "Locrian #6",
    shortName: "Locrian #6",
    mood: "Dark",
    description: "Diminished with bright 6",
    category: "harmonic-minor",
    intervals: [0, 1, 3, 5, 6, 9, 10],
    progressionFamily: "phrygian",
  },
  {
    id: "ionian-sharp5",
    name: "Ionian #5",
    shortName: "Ionian #5",
    mood: "Dramatic",
    description: "Major with augmented 5",
    category: "harmonic-minor",
    intervals: [0, 2, 4, 5, 8, 9, 11],
    progressionFamily: "major",
  },
  {
    id: "dorian-sharp4",
    name: "Dorian #4",
    shortName: "Dorian #4",
    mood: "Exotic",
    description: "Ukrainian Dorian",
    category: "harmonic-minor",
    intervals: [0, 2, 3, 6, 7, 9, 10],
    progressionFamily: "minor",
  },
  {
    id: "phrygian-dominant",
    name: "Phrygian Dominant",
    shortName: "Phrygian Dominant",
    mood: "Heavy",
    description: "Spanish / metal staple",
    category: "harmonic-minor",
    intervals: [0, 1, 4, 5, 7, 8, 10],
    featured: true,
    progressionFamily: "phrygian",
  },
  {
    id: "lydian-sharp2",
    name: "Lydian #2",
    shortName: "Lydian #2",
    mood: "Exotic",
    description: "Lydian with augmented 2",
    category: "harmonic-minor",
    intervals: [0, 3, 4, 6, 7, 9, 11],
    progressionFamily: "major",
  },
  {
    id: "ultralocrian",
    name: "Ultralocrian",
    shortName: "Ultralocrian",
    mood: "Tense",
    description: "Super-locrian diminished",
    category: "harmonic-minor",
    intervals: [0, 1, 3, 4, 6, 8, 9],
    progressionFamily: "phrygian",
  },

  // 4. Harmonic Major (7)
  {
    id: "harmonic-major",
    name: "Harmonic Major",
    shortName: "Harmonic Major",
    mood: "Cinematic",
    description: "Bittersweet major",
    category: "harmonic-major",
    intervals: [0, 2, 4, 5, 7, 8, 11],
    progressionFamily: "major",
  },
  {
    id: "dorian-b5",
    name: "Dorian ♭5",
    shortName: "Dorian ♭5",
    mood: "Cinematic",
    description: "Minor ♭5 with warm 6",
    category: "harmonic-major",
    intervals: [0, 2, 3, 5, 6, 9, 10],
    progressionFamily: "minor",
  },
  {
    id: "phrygian-b4",
    name: "Phrygian ♭4",
    shortName: "Phrygian ♭4",
    mood: "Dark",
    description: "Dark, tense Phrygian",
    category: "harmonic-major",
    intervals: [0, 1, 3, 4, 7, 8, 10],
    progressionFamily: "phrygian",
  },
  {
    id: "lydian-b3",
    name: "Lydian ♭3",
    shortName: "Lydian ♭3",
    mood: "Cinematic",
    description: "Minor Lydian shimmer",
    category: "harmonic-major",
    intervals: [0, 2, 3, 6, 7, 9, 11],
    progressionFamily: "minor",
  },
  {
    id: "mixolydian-b2",
    name: "Mixolydian ♭2",
    shortName: "Mixolydian ♭2",
    mood: "Exotic",
    description: "Dominant with ♭2 edge",
    category: "harmonic-major",
    intervals: [0, 1, 4, 5, 7, 9, 10],
    progressionFamily: "phrygian",
  },
  {
    id: "lydian-aug-sharp2",
    name: "Lydian Augmented #2",
    shortName: "Lydian Aug #2",
    mood: "Cinematic",
    description: "Lush augmented tension",
    category: "harmonic-major",
    intervals: [0, 3, 4, 6, 8, 9, 11],
    progressionFamily: "major",
  },
  {
    id: "locrian-bb7",
    name: "Locrian ♭♭7",
    shortName: "Locrian ♭♭7",
    mood: "Tense",
    description: "Diminished 7th color",
    category: "harmonic-major",
    intervals: [0, 1, 3, 5, 6, 8, 9],
    progressionFamily: "phrygian",
  },

  // 5. Double Harmonic (7)
  {
    id: "double-harmonic",
    name: "Double Harmonic",
    shortName: "Double Harmonic",
    mood: "Exotic",
    description: "Arabic, intense",
    category: "double-harmonic",
    intervals: [0, 1, 4, 5, 7, 8, 11],
    featured: true,
    progressionFamily: "phrygian",
  },
  {
    id: "lydian-sharp2-sharp6",
    name: "Lydian #2 #6",
    shortName: "Lydian #2 #6",
    mood: "Exotic",
    description: "Intense bright exotic",
    category: "double-harmonic",
    intervals: [0, 3, 4, 6, 7, 10, 11],
    progressionFamily: "exotic",
  },
  {
    id: "ultraphrygian",
    name: "Ultraphrygian",
    shortName: "Ultraphrygian",
    mood: "Dark",
    description: "Dark symmetrical edge",
    category: "double-harmonic",
    intervals: [0, 1, 3, 4, 7, 8, 9],
    progressionFamily: "phrygian",
  },
  {
    id: "hungarian-minor",
    name: "Hungarian Minor",
    shortName: "Hungarian Minor",
    mood: "Heavy",
    description: "Gypsy drama",
    category: "double-harmonic",
    intervals: [0, 2, 3, 6, 7, 8, 11],
    featured: true,
    progressionFamily: "minor",
  },
  {
    id: "oriental",
    name: "Oriental",
    shortName: "Oriental",
    mood: "Exotic",
    description: "Tritone Phrygian color",
    category: "double-harmonic",
    intervals: [0, 1, 4, 5, 6, 9, 10],
    progressionFamily: "phrygian",
  },
  {
    id: "ionian-sharp2-sharp5",
    name: "Ionian #2 #5",
    shortName: "Ionian #2 #5",
    mood: "Exotic",
    description: "Wide augmented leaps",
    category: "double-harmonic",
    intervals: [0, 3, 4, 5, 8, 9, 11],
    progressionFamily: "exotic",
  },
  {
    id: "locrian-bb3-bb7",
    name: "Locrian ♭♭3 ♭♭7",
    shortName: "Locrian ♭♭3 ♭♭7",
    mood: "Tense",
    description: "Chromatic dark cluster",
    category: "double-harmonic",
    intervals: [0, 1, 2, 5, 6, 8, 9],
    progressionFamily: "exotic",
  },

  // 6. Middle Eastern (3)
  {
    id: "egyptian",
    name: "Egyptian",
    shortName: "Egyptian",
    mood: "Exotic",
    description: "Suspended pentatonic",
    category: "middle-eastern",
    intervals: [0, 2, 5, 7, 10],
    progressionFamily: "exotic",
  },
  {
    id: "pelog",
    name: "Pelog",
    shortName: "Pelog",
    mood: "Exotic",
    description: "Balinese 5-note mode",
    category: "middle-eastern",
    intervals: [0, 1, 3, 7, 8],
    progressionFamily: "phrygian",
  },
  {
    id: "bayati",
    name: "Bayati",
    shortName: "Bayati",
    mood: "Exotic",
    description: "Arabic maqam feel",
    category: "middle-eastern",
    intervals: [0, 1, 3, 5, 7, 8, 10],
    progressionFamily: "phrygian",
  },

  // 7. Japanese (6)
  {
    id: "man-gong",
    name: "Man Gong",
    shortName: "Man Gong",
    mood: "Exotic",
    description: "Sparse minor pentatonic",
    category: "japanese",
    intervals: [0, 3, 5, 8, 10],
    progressionFamily: "minor",
  },
  {
    id: "hirajoshi",
    name: "Hirajoshi",
    shortName: "Hirajoshi",
    mood: "Exotic",
    description: "Japanese",
    category: "japanese",
    intervals: [0, 2, 3, 7, 8],
    featured: true,
    progressionFamily: "minor",
  },
  {
    id: "kumoi",
    name: "Kumoi",
    shortName: "Kumoi",
    mood: "Exotic",
    description: "Bright Japanese pentatonic",
    category: "japanese",
    intervals: [0, 2, 3, 7, 9],
    progressionFamily: "minor",
  },
  {
    id: "in-sen",
    name: "In Sen",
    shortName: "In Sen",
    mood: "Exotic",
    description: "Dark koto pentatonic",
    category: "japanese",
    intervals: [0, 1, 5, 7, 10],
    progressionFamily: "phrygian",
  },
  {
    id: "iwato",
    name: "Iwato",
    shortName: "Iwato",
    mood: "Dark",
    description: "Haunting tritone pentatonic",
    category: "japanese",
    intervals: [0, 1, 5, 6, 10],
    progressionFamily: "phrygian",
  },
  {
    id: "hon-kumoi-joshi",
    name: "Hon-Kumoi-Joshi",
    shortName: "Hon-Kumoi-Joshi",
    mood: "Exotic",
    description: "Traditional koto tuning",
    category: "japanese",
    intervals: [0, 1, 5, 7, 8],
    progressionFamily: "phrygian",
  },

  // 8. Exotic (1)
  {
    id: "enigmatic",
    name: "Enigmatic",
    shortName: "Enigmatic",
    mood: "Exotic",
    description: "Verdi's enigmatic scale",
    category: "exotic",
    intervals: [0, 1, 4, 6, 8, 10, 11],
    progressionFamily: "exotic",
  },

  // 9. Blues (1)
  {
    id: "blues",
    name: "Blues",
    shortName: "Blues",
    mood: "Bluesy",
    description: "Gritty, vocal",
    category: "blues",
    intervals: [0, 3, 5, 6, 7, 10],
    featured: true,
    progressionFamily: "dominant",
  },

  // 10. Major Pentatonic (1)
  {
    id: "major-pentatonic",
    name: "Major Pentatonic",
    shortName: "Major Pentatonic",
    mood: "Happy",
    description: "Open, folk",
    category: "major-pentatonic",
    intervals: [0, 2, 4, 7, 9],
    featured: true,
    progressionFamily: "major",
  },

  // 11. Minor Pentatonic (1)
  {
    id: "minor-pentatonic",
    name: "Minor Pentatonic",
    shortName: "Minor Pentatonic",
    mood: "Bluesy",
    description: "Rock / blues",
    category: "minor-pentatonic",
    intervals: [0, 3, 5, 7, 10],
    featured: true,
    progressionFamily: "minor",
  },

  // 12. Symmetrical (5)
  {
    id: "whole-tone",
    name: "Whole Tone",
    shortName: "Whole Tone",
    mood: "Dreamy",
    description: "Weightless",
    category: "symmetrical",
    intervals: [0, 2, 4, 6, 8, 10],
    featured: true,
    progressionFamily: "exotic",
  },
  {
    id: "half-whole-dim",
    name: "Half-Whole Diminished",
    shortName: "Half-Whole Dim",
    mood: "Tense",
    description: "Dominant diminished",
    category: "symmetrical",
    intervals: [0, 1, 3, 4, 6, 7, 9, 10],
    progressionFamily: "dominant",
  },
  {
    id: "whole-half-dim",
    name: "Whole-Half Diminished",
    shortName: "Whole-Half Dim",
    mood: "Tense",
    description: "Symmetrical diminished",
    category: "symmetrical",
    intervals: [0, 2, 3, 5, 6, 8, 9, 11],
    progressionFamily: "minor",
  },
  {
    id: "augmented",
    name: "Augmented",
    shortName: "Augmented",
    mood: "Cinematic",
    description: "Hexatonic augmented",
    category: "symmetrical",
    intervals: [0, 3, 4, 7, 8, 11],
    progressionFamily: "exotic",
  },
  {
    id: "prometheus",
    name: "Prometheus",
    shortName: "Prometheus",
    mood: "Dreamy",
    description: "Scriabin mystic chord",
    category: "symmetrical",
    intervals: [0, 2, 4, 6, 9, 10],
    progressionFamily: "dominant",
  },
] as const;

export const SCALE_BY_ID: ReadonlyMap<string, ScaleDefinition> = new Map(
  SCALES.map((s) => [s.id, s]),
);

export function getScaleById(id: string): ScaleDefinition {
  return SCALE_BY_ID.get(id) ?? SCALES[0];
}

export function shouldUseFlats(rootPc: PitchClass, scale: ScaleDefinition): boolean {
  // Flat roots prefer flats
  if (rootPc === 3 || rootPc === 5 || rootPc === 8 || rootPc === 10) {
    return true;
  }
  // C minor / dark modes on C or D or G prefer flats
  if (
    (rootPc === 0 || rootPc === 2 || rootPc === 7) &&
    (scale.intervals.includes(3) || scale.intervals.includes(1)) &&
    !scale.intervals.includes(4)
  ) {
    return true;
  }
  // A Phrygian / A Locrian (root A with ♭2 and no C♯/G♯) spell ♭2 cleanly as B♭
  if (
    rootPc === 9 &&
    scale.intervals.includes(1) &&
    !scale.intervals.includes(4) &&
    !scale.intervals.includes(11)
  ) {
    return true;
  }
  return false;
}

export function formatPitchClass(pc: PitchClass, preferFlats: boolean): string {
  return preferFlats ? FLAT_NAMES[pc] : SHARP_NAMES[pc];
}

export function formatRootName(
  rootPc: PitchClass,
  scale?: ScaleDefinition,
): string {
  const preferFlats = scale
    ? shouldUseFlats(rootPc, scale)
    : ROOT_OPTIONS[rootPc].preferFlats;
  return formatPitchClass(rootPc, preferFlats);
}

export function getScalePitchClasses(
  rootPc: PitchClass,
  scale: ScaleDefinition,
): PitchClass[] {
  return scale.intervals.map((i) => ((rootPc + i) % 12) as PitchClass);
}

const INTERVAL_DEGREE_LABELS: readonly string[] = [
  "1",
  "♭2",
  "2",
  "♭3",
  "3",
  "4",
  "♭5",
  "5",
  "♭6",
  "6",
  "♭7",
  "7",
];

/**
 * Degree label of a pitch class relative to a reference root (either the active
 * scale root or the active chord root).
 *
 * `referenceIntervals` must be expressed as semitones relative to `referenceRootPc`
 * (e.g. rotated from the scale when `referenceRootPc` is a non-tonic chord root).
 */
export function getRelativeDegreeLabel(
  notePc: PitchClass,
  referenceRootPc: PitchClass,
  referenceIntervals?: readonly number[],
): string {
  const diff = (notePc - referenceRootPc + 12) % 12;
  if (!referenceIntervals || referenceIntervals.length === 0) {
    return INTERVAL_DEGREE_LABELS[diff];
  }

  const has = (semi: number) => referenceIntervals.includes(semi);
  const hasMinorThird = has(3) && (!has(4) || has(1) || has(2));
  const isSharp5Scale =
    !has(7) && has(4) && (!has(6) || (!has(5) && !hasMinorThird));

  // Augmented 2nd (e.g. Lydian #2, Lydian Aug #2, Ionian #2 #5, Augmented)
  if (diff === 3 && has(4) && !has(1) && !has(2)) {
    return "♯2";
  }

  // Diminished 4th (e.g. Phrygian ♭4, Ultraphrygian, Ultralocrian)
  if (
    diff === 4 &&
    hasMinorThird &&
    !has(5) &&
    ((has(7) && !has(6)) || (has(9) && !has(10) && !has(11)))
  ) {
    return "♭4";
  }

  // Augmented 4th vs Diminished 5th:
  // ♯4 when there is no perfect 4th (5) and either a perfect 5th (7) is present
  // (Lydian, Lydian Dom, Dorian #4, Hungarian Minor, Half-Whole Dim, IV chord)
  // or a major-3rd Lydian-type scale without a minor 3rd (Lydian Aug, Whole Tone, Enigmatic, Prometheus).
  if (diff === 6 && !has(5) && (has(7) || (has(4) && !hasMinorThird))) {
    return "♯4";
  }

  // Augmented 5th vs Minor 6th:
  // ♯5 when there is a major 3rd (4) and no perfect 5th (7), and either no tritone (6)
  // (Ionian #5, Ionian #2 #5) or the tritone is ♯4 without 4 or minor 3rd
  // (Lydian Aug, Lydian Aug #2, Whole Tone, Enigmatic).
  if (diff === 8 && isSharp5Scale) {
    return "♯5";
  }

  // Diminished 7th (e.g. Locrian ♭♭7, Ultralocrian, Ultraphrygian, Locrian ♭♭3 ♭♭7)
  if (diff === 9 && has(8) && !has(10) && !has(11)) {
    return "°7";
  }

  // Augmented 6th (e.g. Lydian #2 #6, Enigmatic)
  if (diff === 10 && has(11) && !has(9) && (!has(8) || isSharp5Scale)) {
    return "♯6";
  }

  return INTERVAL_DEGREE_LABELS[diff];
}

const ROMAN_UPPER = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"] as const;
const ROMAN_LOWER = [
  "i",
  "ii",
  "iii",
  "iv",
  "v",
  "vi",
  "vii",
  "viii",
] as const;

export const CHORD_QUALITY_INTERVALS: Record<ChordQuality, readonly number[]> = {
  bass: [0],
  power: [0, 7],
  maj: [0, 4, 7],
  min: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  maj7: [0, 4, 7, 11],
  min7: [0, 3, 7, 10],
  dom7: [0, 4, 7, 10],
  min7b5: [0, 3, 6, 10],
  dim7: [0, 3, 6, 9],
  minMaj7: [0, 3, 7, 11],
  maj7sharp5: [0, 4, 8, 11],
  dom7b5: [0, 4, 6, 10],
  dom7sharp5: [0, 4, 8, 10],
};

export const CHORD_QUALITY_SUFFIX: Record<ChordQuality, string> = {
  bass: "",
  power: "5",
  maj: "",
  min: "m",
  dim: "°",
  aug: "+",
  sus2: "sus2",
  sus4: "sus4",
  maj7: "maj7",
  min7: "m7",
  dom7: "7",
  min7b5: "ø7",
  dim7: "°7",
  minMaj7: "mMaj7",
  maj7sharp5: "maj7♯5",
  dom7b5: "7♭5",
  dom7sharp5: "7♯5",
};

export const ANY_CHORD_QUALITIES: readonly {
  quality: ChordQuality;
  label: string;
}[] = [
  { quality: "maj", label: "Major" },
  { quality: "min", label: "Minor" },
  { quality: "dim", label: "Dim (°)" },
  { quality: "aug", label: "Aug (+)" },
  { quality: "power", label: "Power (5)" },
  { quality: "sus2", label: "Sus2" },
  { quality: "sus4", label: "Sus4" },
  { quality: "maj7", label: "Maj7" },
  { quality: "min7", label: "m7" },
  { quality: "dom7", label: "7" },
  { quality: "min7b5", label: "ø7 (m7♭5)" },
  { quality: "dim7", label: "°7" },
  { quality: "bass", label: "Bass" },
] as const;

function classifyChordFromIntervals(
  thirdInt: number,
  fifthInt: number,
  seventhInt: number | null,
  voicing: ChordVoicing | CustomChordType,
): { quality: ChordQuality; suffix: string; isMajorCase: boolean; romanSuffix: string } {
  if (voicing === "drone" || voicing === "bass") {
    return { quality: "bass", suffix: "", isMajorCase: true, romanSuffix: "" };
  }
  if (voicing === "power") {
    return {
      quality: "power",
      suffix: "5",
      isMajorCase: true,
      romanSuffix: "5",
    };
  }

  const isMinor = thirdInt === 3;
  const isMajor = thirdInt === 4;
  const isDim5 = fifthInt === 6;
  const isAug5 = fifthInt === 8;

  if (voicing === "seventh" && seventhInt !== null) {
    if (isMajor && fifthInt === 7 && seventhInt === 11) {
      return { quality: "maj7", suffix: "maj7", isMajorCase: true, romanSuffix: "" };
    }
    if (isMajor && fifthInt === 7 && seventhInt === 10) {
      return { quality: "dom7", suffix: "7", isMajorCase: true, romanSuffix: "" };
    }
    if (isMinor && fifthInt === 7 && seventhInt === 10) {
      return { quality: "min7", suffix: "m7", isMajorCase: false, romanSuffix: "" };
    }
    if (isMinor && isDim5 && seventhInt === 10) {
      return { quality: "min7b5", suffix: "ø7", isMajorCase: false, romanSuffix: "°" };
    }
    if (isMinor && isDim5 && seventhInt === 9) {
      return { quality: "dim7", suffix: "°7", isMajorCase: false, romanSuffix: "°" };
    }
    if (isMinor && fifthInt === 7 && seventhInt === 11) {
      return {
        quality: "minMaj7",
        suffix: "mMaj7",
        isMajorCase: false,
        romanSuffix: "",
      };
    }
    if (isMajor && isAug5 && seventhInt === 11) {
      return {
        quality: "maj7sharp5",
        suffix: "maj7♯5",
        isMajorCase: true,
        romanSuffix: "+",
      };
    }
    if (isMajor && isDim5 && seventhInt === 10) {
      return {
        quality: "dom7b5",
        suffix: "7♭5",
        isMajorCase: true,
        romanSuffix: "",
      };
    }
    if (isMajor && isAug5 && seventhInt === 10) {
      return {
        quality: "dom7sharp5",
        suffix: "7♯5",
        isMajorCase: true,
        romanSuffix: "+",
      };
    }
    // Fallback for exotic 7th intervals
    if (isMinor) {
      return {
        quality: isDim5 ? "min7b5" : "min7",
        suffix: isDim5 ? "ø7" : "m7",
        isMajorCase: false,
        romanSuffix: isDim5 ? "°" : "",
      };
    }
    return {
      quality: seventhInt === 11 ? "maj7" : "dom7",
      suffix: seventhInt === 11 ? "maj7" : "7",
      isMajorCase: true,
      romanSuffix: isAug5 ? "+" : "",
    };
  }

  // Triad classification
  if (isMinor && isDim5) {
    return { quality: "dim", suffix: "°", isMajorCase: false, romanSuffix: "°" };
  }
  if (isMinor) {
    return { quality: "min", suffix: "m", isMajorCase: false, romanSuffix: "" };
  }
  if (isMajor && isAug5) {
    return { quality: "aug", suffix: "+", isMajorCase: true, romanSuffix: "+" };
  }
  if (thirdInt === 2 && fifthInt === 7) {
    return { quality: "sus2", suffix: "sus2", isMajorCase: true, romanSuffix: "" };
  }
  if (thirdInt === 5 && fifthInt === 7) {
    return { quality: "sus4", suffix: "sus4", isMajorCase: true, romanSuffix: "" };
  }
  return { quality: "maj", suffix: "", isMajorCase: true, romanSuffix: "" };
}

function buildVoicedMidi(rootPc: PitchClass, intervals: readonly number[]): {
  voicedMidi: number[];
  bassMidi: number;
} {
  // Place chord root comfortably in octave 3 (MIDI 48..59)
  const baseRoot = 48 + rootPc;
  const voicedMidi = intervals.map((interval) => baseRoot + interval);
  // Bass note in octave 2 (MIDI 36..47), dropping down slightly for high roots (G..B -> 31..35? Keep 33..44 for punchy clarity!)
  const bassMidi = rootPc >= 9 ? 24 + rootPc : 36 + rootPc; // A1(33)..G#2(44)
  return { voicedMidi, bassMidi };
}

/**
 * Generates diatonic chord pads for any scale and voicing.
 * - For 7-note scales: builds exact stacked-third chords on all 7 degrees (I..vii).
 * - For 5/6/8-note scales: harmonizes each scale degree using consonant tones available
 *   in the scale (or nearest parent diatonic tone) so every pad sounds musical.
 */
export function buildDiatonicChords(
  rootPc: PitchClass,
  scale: ScaleDefinition,
  voicing: ChordVoicing | CustomChordType,
): DiatonicChord[] {
  const preferFlats = shouldUseFlats(rootPc, scale);
  const scalePcs = getScalePitchClasses(rootPc, scale);
  const n = scalePcs.length;

  // For pentatonic/blues/non-heptatonic scales, keep up to 7 degrees (for 8-note dim, take 7)
  const degreeCount = n === 7 ? 7 : Math.min(n, 7);

  const chords: DiatonicChord[] = [];

  for (let i = 0; i < degreeCount; i += 1) {
    const chordRoot = scalePcs[i];
    let thirdInt: number;
    let fifthInt: number;
    let seventhInt: number;

    if (n === 7) {
      const thirdPc = scalePcs[(i + 2) % 7];
      const fifthPc = scalePcs[(i + 4) % 7];
      const seventhPc = scalePcs[(i + 6) % 7];
      thirdInt = (thirdPc - chordRoot + 12) % 12;
      fifthInt = (fifthPc - chordRoot + 12) % 12;
      seventhInt = (seventhPc - chordRoot + 12) % 12;
    } else {
      // Find best-fitting 3rd (3 or 4), 5th (7 or 6 or 8), 7th (10 or 11 or 9) within scale
      const relSet = new Set(scalePcs.map((pc) => (pc - chordRoot + 12) % 12));
      if (relSet.has(4)) thirdInt = 4;
      else if (relSet.has(3)) thirdInt = 3;
      else if (relSet.has(5)) thirdInt = 5;
      else if (relSet.has(2)) thirdInt = 2;
      else thirdInt = scale.progressionFamily === "major" ? 4 : 3;

      if (relSet.has(7)) fifthInt = 7;
      else if (relSet.has(6)) fifthInt = 6;
      else if (relSet.has(8)) fifthInt = 8;
      else fifthInt = 7;

      if (relSet.has(10)) seventhInt = 10;
      else if (relSet.has(11)) seventhInt = 11;
      else if (relSet.has(9)) seventhInt = 9;
      else seventhInt = thirdInt === 4 ? 11 : 10;
    }

    const classified = classifyChordFromIntervals(
      thirdInt,
      fifthInt,
      seventhInt,
      voicing,
    );

    const rootName = formatPitchClass(chordRoot, preferFlats);
    const romanBase = classified.isMajorCase
      ? ROMAN_UPPER[i]
      : ROMAN_LOWER[i];
    const roman =
      voicing === "drone" || voicing === "bass"
        ? romanBase
        : `${romanBase}${classified.romanSuffix}`;

    const fullThird = ((chordRoot + thirdInt) % 12) as PitchClass;
    const fullFifth = ((chordRoot + fifthInt) % 12) as PitchClass;
    const fullSeventh = ((chordRoot + seventhInt) % 12) as PitchClass;

    let activeIntervals: number[];
    if (voicing === "drone" || voicing === "bass") {
      activeIntervals = [0];
    } else if (voicing === "power") {
      // 1-finger Drop barre power chord is always pure Root + Perfect 5th
      activeIntervals = [0, 7];
    } else if (voicing === "seventh") {
      activeIntervals = [0, thirdInt, fifthInt, seventhInt];
    } else {
      activeIntervals = [0, thirdInt, fifthInt];
    }

    const pitchClasses = activeIntervals.map(
      (intv) => ((chordRoot + intv) % 12) as PitchClass,
    );
    const noteNames = pitchClasses.map((pc) =>
      formatPitchClass(pc, preferFlats),
    );
    const { voicedMidi, bassMidi } = buildVoicedMidi(chordRoot, activeIntervals);

    chords.push({
      degreeIndex: i,
      roman,
      rootPc: chordRoot,
      rootName,
      symbol: `${rootName}${classified.suffix}`,
      suffix: classified.suffix,
      quality: classified.quality,
      pitchClasses,
      fullArpeggioPcs: {
        root: chordRoot,
        third: fullThird,
        fifth: fullFifth,
        seventh: fullSeventh,
      },
      noteNames,
      voicedMidi,
      bassMidi,
    });
  }

  return chords;
}

/**
 * Build an arbitrary chord (for Custom Progression Editor "Any chord" tab).
 */
export function buildCustomAnyChord(
  rootPc: PitchClass,
  quality: ChordQuality,
  preferFlats = false,
): DiatonicChord {
  const intervals = CHORD_QUALITY_INTERVALS[quality];
  const suffix = CHORD_QUALITY_SUFFIX[quality];
  const rootName = formatPitchClass(rootPc, preferFlats);
  const pitchClasses = intervals.map(
    (intv) => ((rootPc + intv) % 12) as PitchClass,
  );
  const noteNames = pitchClasses.map((pc) => formatPitchClass(pc, preferFlats));
  const { voicedMidi, bassMidi } = buildVoicedMidi(rootPc, intervals);

  const third =
    intervals.length >= 2 && quality !== "power"
      ? (((rootPc + intervals[1]) % 12) as PitchClass)
      : null;
  const fifth =
    quality === "power"
      ? (((rootPc + 7) % 12) as PitchClass)
      : intervals.length >= 3
        ? (((rootPc + intervals[2]) % 12) as PitchClass)
        : null;
  const seventh =
    intervals.length >= 4
      ? (((rootPc + intervals[3]) % 12) as PitchClass)
      : null;

  return {
    degreeIndex: 0,
    roman: `${rootName}${suffix}`,
    rootPc,
    rootName,
    symbol: `${rootName}${suffix}`,
    suffix,
    quality,
    pitchClasses,
    fullArpeggioPcs: {
      root: rootPc,
      third,
      fifth,
      seventh,
    },
    noteNames,
    voicedMidi,
    bassMidi,
  };
}

/**
 * Resolves a CustomProgressionStep into a playable DiatonicChord (or null if silence).
 */
export function resolveCustomStepChord(
  step: CustomProgressionStep,
  rootPc: PitchClass,
  currentScale: ScaleDefinition,
  defaultVoicing: ChordVoicing,
): DiatonicChord | null {
  if (step.isSilence) {
    return null;
  }
  const preferFlats = shouldUseFlats(rootPc, currentScale);
  if (step.source === "any") {
    const anyRoot = step.anyRootPc ?? rootPc;
    const anyQuality = step.anyQuality ?? "maj";
    return buildCustomAnyChord(anyRoot, anyQuality, preferFlats);
  }
  const targetScale = step.borrowedScaleId
    ? getScaleById(step.borrowedScaleId)
    : currentScale;
  const voicing: ChordVoicing | CustomChordType =
    step.chordType ?? defaultVoicing;
  const chords = buildDiatonicChords(rootPc, targetScale, voicing);
  const idx = Math.max(0, Math.min(chords.length - 1, step.degreeIndex ?? 0));
  return chords[idx] ?? chords[0] ?? null;
}

/**
 * Builds a 1-finger Drop A power chord (Root + P5 + Octave across strings 7–6–5)
 * for any barre fret offset (including chromatic tritone frets like 6 in Dissonant Breakdown).
 */
export function buildDropAPowerChord(
  rootPc: PitchClass,
  barreFret: number,
  preferFlats = true,
  degreeIndex = -1,
): DiatonicChord {
  const rootName = formatPitchClass(rootPc, preferFlats);
  const fifthPc = ((rootPc + 7) % 12) as PitchClass;
  const fifthName = formatPitchClass(fifthPc, preferFlats);
  const bassMidi = rootPc >= 9 ? 24 + rootPc : 36 + rootPc; // A1(33)..G#2(44)
  return {
    degreeIndex,
    roman: `Fret ${barreFret}`,
    rootPc,
    rootName,
    symbol: `${rootName}5`,
    suffix: "5",
    quality: "power",
    pitchClasses: [rootPc, fifthPc],
    fullArpeggioPcs: {
      root: rootPc,
      third: null,
      fifth: fifthPc,
      seventh: null,
    },
    noteNames: [rootName, fifthName],
    voicedMidi: [bassMidi, bassMidi + 7, bassMidi + 12],
    bassMidi,
  };
}

/**
 * Clickable 1-finger Drop A power chord progressions across strings 7–6–5.
 */
export const DROP_A_BARRE_PROGRESSIONS: readonly ProgressionPreset[] = [
  {
    id: "drop-a-epic-minor",
    name: "Epic Minor Barre",
    degrees: [0, 5, 6, 4],
    barreFrets: [0, 8, 10, 7],
    romanLabel: "0 → 8 → 10 → 7",
    moodTag: "Epic · Melodeath",
    recommendedScaleId: "aeolian",
    family: "drop-a-barre",
  },
  {
    id: "drop-a-crushing-phrygian",
    name: "Crushing Phrygian",
    degrees: [0, 1, 2, 1],
    barreFrets: [0, 1, 3, 1],
    romanLabel: "0 → 1 → 3 → 1",
    moodTag: "Crushing · Djent",
    recommendedScaleId: "phrygian",
    family: "drop-a-barre",
  },
  {
    id: "drop-a-dissonant-breakdown",
    name: "Dissonant Breakdown",
    degrees: [0, 0, 1, 0],
    barreFrets: [0, 6, 1, 0],
    romanLabel: "0 → 6 → 1 → 0",
    moodTag: "Tritone · Breakdown",
    recommendedScaleId: "phrygian",
    family: "drop-a-barre",
  },
] as const;

/**
 * Suggested progressions per scale family.
 * For Major/Ionian, matches all 8 upScale presets verbatim!
 */
export const PROGRESSION_PRESETS: readonly ProgressionPreset[] = [
  ...DROP_A_BARRE_PROGRESSIONS,
  // Major / Ionian / Lydian (exact 8 from upScale)
  {
    id: "one-five",
    name: "One Five",
    degrees: [0, 4],
    romanLabel: "I–V",
    family: "major",
  },
  {
    id: "one-four",
    name: "One Four",
    degrees: [0, 3],
    romanLabel: "I–IV",
    family: "major",
  },
  {
    id: "one-four-five",
    name: "One Four Five",
    degrees: [0, 3, 4],
    romanLabel: "I–IV–V",
    family: "major",
  },
  {
    id: "axis",
    name: "Axis",
    degrees: [0, 4, 5, 3],
    romanLabel: "I–V–vi–IV",
    family: "major",
  },
  {
    id: "doo-wop",
    name: "Doo Wop",
    degrees: [0, 5, 3, 4],
    romanLabel: "I–vi–IV–V",
    family: "major",
  },
  {
    id: "two-five-one",
    name: "Two Five One",
    degrees: [1, 4, 0],
    romanLabel: "ii–V–I",
    family: "major",
  },
  {
    id: "rhythm-turnaround",
    name: "Rhythm Turnaround",
    degrees: [0, 5, 1, 4],
    romanLabel: "I–vi–ii–V",
    family: "major",
  },
  {
    id: "sensitive-turn",
    name: "Sensitive Turn",
    degrees: [5, 3, 0, 4],
    romanLabel: "vi–IV–I–V",
    family: "major",
  },

  // Minor / Aeolian / Dorian / Harmonic Minor
  {
    id: "minor-one-five",
    name: "One Five Minor",
    degrees: [0, 4],
    romanLabel: "i–v",
    family: "minor",
  },
  {
    id: "minor-vamp",
    name: "Minor Vamp",
    degrees: [0, 6],
    romanLabel: "i–VII",
    family: "minor",
  },
  {
    id: "dorian-groove",
    name: "Minor Four",
    degrees: [0, 3],
    romanLabel: "i–iv",
    family: "minor",
  },
  {
    id: "andalusian",
    name: "Andalusian",
    degrees: [0, 6, 5, 4],
    romanLabel: "i–VII–VI–V",
    family: "minor",
  },
  {
    id: "minor-axis",
    name: "Epic Minor",
    degrees: [0, 5, 2, 6],
    romanLabel: "i–VI–III–VII",
    family: "minor",
  },
  {
    id: "sad-loop",
    name: "Moody Descent",
    degrees: [0, 3, 5, 4],
    romanLabel: "i–iv–VI–v",
    family: "minor",
  },
  {
    id: "epic-climb",
    name: "Heroic Climb",
    degrees: [5, 6, 0, 0],
    romanLabel: "VI–VII–i–i",
    family: "minor",
  },
  {
    id: "minor-two-five-one",
    name: "Minor Turnaround",
    degrees: [1, 4, 0],
    romanLabel: "ii°–v–i",
    family: "minor",
  },

  // Phrygian / Heavy / Metal (awesome for 7-string Drop A!)
  {
    id: "metal-chug",
    name: "Phrygian Chug",
    degrees: [0, 1],
    romanLabel: "i–II",
    family: "phrygian",
  },
  {
    id: "phrygian-riff",
    name: "Dark Riff",
    degrees: [0, 1, 6, 0],
    romanLabel: "i–II–vii–i",
    family: "phrygian",
  },
  {
    id: "heavy-descent",
    name: "Heavy Descent",
    degrees: [0, 5, 1, 0],
    romanLabel: "i–VI–II–i",
    family: "phrygian",
  },
  {
    id: "spanish-cadence",
    name: "Spanish Cadence",
    degrees: [0, 1, 2, 1],
    romanLabel: "i–II–III–II",
    family: "phrygian",
  },
  {
    id: "dark-march",
    name: "Dark March",
    degrees: [0, 3, 1, 0],
    romanLabel: "i–iv–II–i",
    family: "phrygian",
  },
  {
    id: "doom-vamp",
    name: "Doom Vamp",
    degrees: [0, 4, 5, 1],
    romanLabel: "i–v–VI–II",
    family: "phrygian",
  },

  // Dominant / Mixolydian / Blues
  {
    id: "rock-vamp",
    name: "Rock Vamp",
    degrees: [0, 6],
    romanLabel: "I–VII",
    family: "dominant",
  },
  {
    id: "sweet-home",
    name: "Southern Rock",
    degrees: [0, 6, 3],
    romanLabel: "I–VII–IV",
    family: "dominant",
  },
  {
    id: "blues-shuffle",
    name: "Blues Turn",
    degrees: [0, 3, 4, 3],
    romanLabel: "I–IV–V–IV",
    family: "dominant",
  },
  {
    id: "classic-rock",
    name: "Classic Rock",
    degrees: [0, 6, 3, 0],
    romanLabel: "I–VII–IV–I",
    family: "dominant",
  },
  {
    id: "funk-vamp",
    name: "Funk Jam",
    degrees: [0, 3],
    romanLabel: "I–IV",
    family: "dominant",
  },
  {
    id: "twelve-bar-mini",
    name: "Mini Blues",
    degrees: [0, 3, 0, 4, 3, 0],
    romanLabel: "I–IV–I–V–IV–I",
    family: "dominant",
  },

  // Exotic / Symmetrical
  {
    id: "exotic-drone",
    name: "Modal Shift",
    degrees: [0, 1],
    romanLabel: "I–II",
    family: "exotic",
  },
  {
    id: "exotic-cycle",
    name: "Exotic Cycle",
    degrees: [0, 2, 3, 1],
    romanLabel: "I–III–IV–II",
    family: "exotic",
  },
  {
    id: "exotic-hover",
    name: "Dream Hover",
    degrees: [0, 3, 0, 4],
    romanLabel: "I–IV–I–V",
    family: "exotic",
  },
] as const;

export function getSuggestedProgressionsForScale(
  scale: ScaleDefinition,
  chordCount: number,
): ProgressionPreset[] {
  const exact = PROGRESSION_PRESETS.filter(
    (p) => p.family === scale.progressionFamily,
  );
  const list = exact.length > 0 ? exact : PROGRESSION_PRESETS.slice(0, 8);
  // Clamp any degree references cleanly if scale has fewer than 7 chords
  return list.map((prog) => ({
    ...prog,
    degrees: prog.degrees.map((d) => d % Math.max(1, chordCount)),
  }));
}

export function getProgressionPresetById(
  id: string,
): ProgressionPreset | undefined {
  return PROGRESSION_PRESETS.find((p) => p.id === id);
}

/**
 * Formats a progression preset's roman label dynamically using the actual
 * diatonic chords of the current scale.
 */
export function formatProgressionRomans(
  degrees: readonly number[],
  chords: readonly DiatonicChord[],
): string {
  return degrees
    .map((d) => chords[d % Math.max(1, chords.length)]?.roman ?? "I")
    .join("–");
}

/**
 * Finds compatible jam scales to play over the active progression's chords
 * while keeping the chords locked to the main scale.
 */
export function getCompatibleJamScales(
  rootPc: PitchClass,
  mainScale: ScaleDefinition,
  progressionChords: readonly DiatonicChord[],
): ScaleDefinition[] {
  const mainPcs = new Set(getScalePitchClasses(rootPc, mainScale));
  const chordToneSet = new Set<PitchClass>();
  for (const chord of progressionChords) {
    for (const pc of chord.pitchClasses) {
      chordToneSet.add(pc);
    }
  }

  const results: ScaleDefinition[] = [mainScale];
  const seen = new Set<string>([mainScale.id]);

  // First pass: featured / common scales that either contain all chord tones
  // or are clean subsets of the main scale (e.g., Major/Minor Pentatonic, Blues)
  const candidates = SCALES.filter((s) => !seen.has(s.id));

  const scored: { scale: ScaleDefinition; score: number }[] = [];
  for (const candidate of candidates) {
    const candPcs = new Set(getScalePitchClasses(rootPc, candidate));
    const isSubsetOfMain = [...candPcs].every((pc) => mainPcs.has(pc));
    const coversAllChordTones =
      chordToneSet.size > 0 &&
      [...chordToneSet].every((pc) => candPcs.has(pc));
    // Also allow Blues scale over minor/dominant progressions if root & 5th match
    const isBluesCompatible =
      candidate.id === "blues" &&
      (mainScale.intervals.includes(3) ||
        mainScale.progressionFamily === "dominant");

    if (coversAllChordTones || isSubsetOfMain || isBluesCompatible) {
      let score = 0;
      if (candidate.featured) score += 10;
      if (candidate.category === "major") score += 6;
      if (
        candidate.id === "major-pentatonic" ||
        candidate.id === "minor-pentatonic" ||
        candidate.id === "blues"
      ) {
        score += 8;
      }
      if (coversAllChordTones) score += 5;
      if (isSubsetOfMain) score += 4;
      scored.push({ scale: candidate, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  for (const item of scored.slice(0, 8)) {
    if (!seen.has(item.scale.id)) {
      results.push(item.scale);
      seen.add(item.scale.id);
    }
  }

  return results;
}

export type NoteRole =
  | "outside"
  | "target"
  | "chord-tone"
  | "safe"
  | "avoid";

export interface FretNoteClassification {
  inScale: boolean;
  role: NoteRole;
  /** Which chord degree this pitch class matches, if any (1, 3, 5, 7) */
  chordDegree: TargetDegree | null;
  /** Scale degree (1–7) relative to the active reference (scale root or chord root) for colouring & filtering */
  scaleDegree: ScaleDegree | null;
  /** True if rendered as a rounded square (active voicing chord tone), false for circle */
  isSquare: boolean;
  /** True if this is a "money note" (strong chord/guide tone) */
  isMoneyNote: boolean;
  /** True if inside the active ~5-fret position box */
  inPositionBox: boolean;
  noteName: string;
  degreeLabel: string;
}

/**
 * Computes the optimal 5-fret ergonomic position box start fret
 * for a given chord root across the guitar's current tuning and visible fret count.
 */
export function computePositionBoxStart(
  chordRootPc: PitchClass,
  tuningMidiNotes: readonly number[],
  maxFrets = 24,
): number {
  // Prefer anchoring on the primary bass/rhythm string (low E on 6-str, or 6th string E on 7-str Drop A)
  const anchorStringIdx = tuningMidiNotes.length >= 7 ? 1 : 0;
  const openPc = (((tuningMidiNotes[anchorStringIdx] ?? 40) % 12) + 12) % 12;
  let rootFret = (chordRootPc - openPc + 12) % 12;

  if (maxFrets <= 12) {
    // Keep the 5-fret position box completely within the visible 12-fret neck
    return Math.max(0, Math.min(maxFrets - 4, rootFret));
  }

  // Avoid fret 0-2 crowding for box highlight unless low; prefer frets 3..14 sweet spot
  if (rootFret < 3) {
    rootFret += 12;
  }
  return Math.max(1, Math.min(maxFrets - 5, rootFret));
}

/**
 * Maps a pitch class in the active scale to its chord-relative scale degree (1–7),
 * respecting altered chord tones (dim 5th, aug 5th, dim 7th, sus2/sus4) and Lydian #4 / #2.
 */
function resolveChordRelativeScaleDegree(params: {
  notePc: PitchClass;
  root: PitchClass;
  third: PitchClass | null;
  fifth: PitchClass | null;
  chordDegree: TargetDegree | null;
  scalePitchClasses: ReadonlySet<PitchClass>;
}): ScaleDegree {
  const { notePc, root, third, fifth, chordDegree, scalePitchClasses } = params;
  const diff = (notePc - root + 12) % 12;
  const thirdDiff = third !== null ? (third - root + 12) % 12 : null;
  const fifthDiff = fifth !== null ? (fifth - root + 12) % 12 : null;

  if (chordDegree !== null) {
    // Keep sus2 (diff 2) and sus4 (diff 5) mapped to degrees "2" and "4" instead of "3"
    if (chordDegree !== "3" || thirdDiff === 3 || thirdDiff === 4) {
      return chordDegree;
    }
  }

  switch (diff) {
    case 0:
      return "1";
    case 1:
    case 2:
      return "2";
    case 3:
      return thirdDiff === 4 ? "2" : "3";
    case 4:
      return thirdDiff === 3 ? "4" : "3";
    case 5:
      return "4";
    case 6:
      return !scalePitchClasses.has(((root + 5) % 12) as PitchClass) &&
        (fifthDiff === 7 ||
          fifthDiff === 8 ||
          scalePitchClasses.has(((root + 7) % 12) as PitchClass))
        ? "4"
        : "5";
    case 7:
      return "5";
    case 8:
      return fifthDiff === null &&
        !scalePitchClasses.has(((root + 7) % 12) as PitchClass)
        ? "5"
        : "6";
    case 9:
      return "6";
    case 10:
    case 11:
      return "7";
    default:
      return "1";
  }
}

/**
 * Maps a pitch class to its scale-relative degree (1–7) from the active scale root.
 * For 7-note scales, preserves exact 1-to-1 degree positions (1..7); for 5/6/8-note scales
 * or borrowed chromatic chord tones, resolves by interval context against the scale.
 */
function resolveScaleRelativeScaleDegree(params: {
  notePc: PitchClass;
  scaleRootPc: PitchClass;
  scaleIntervals: readonly number[];
}): ScaleDegree {
  const { notePc, scaleRootPc, scaleIntervals } = params;
  const diff = (notePc - scaleRootPc + 12) % 12;

  if (scaleIntervals.length === 7) {
    const idx = scaleIntervals.indexOf(diff);
    if (idx !== -1) {
      return String(idx + 1) as ScaleDegree;
    }
  }

  const has = (semi: number) => scaleIntervals.includes(semi);
  const hasMinorThird = has(3) && (!has(4) || has(1) || has(2));
  const isSharp5Scale =
    !has(7) && has(4) && (!has(6) || (!has(5) && !hasMinorThird));

  switch (diff) {
    case 0:
      return "1";
    case 1:
    case 2:
      return "2";
    case 3:
      return has(4) && !has(1) && !has(2) ? "2" : "3";
    case 4:
      return hasMinorThird &&
        !has(5) &&
        ((has(7) && !has(6)) || (has(9) && !has(10) && !has(11)))
        ? "4"
        : "3";
    case 5:
      return "4";
    case 6:
      return !has(5) && (has(7) || (has(4) && !hasMinorThird)) ? "4" : "5";
    case 7:
      return "5";
    case 8:
      return isSharp5Scale ? "5" : "6";
    case 9:
      return has(8) && !has(10) && !has(11) ? "7" : "6";
    case 10:
      return has(11) && !has(9) && (!has(8) || isSharp5Scale) ? "6" : "7";
    case 11:
      return "7";
    default:
      return "1";
  }
}

/**
 * Classifies a pitch class on a given fret against the active scale, active chord,
 * voicing, target degree, and degree reference mode ("scale" = key root, "chord" = active chord root).
 */
export function classifyFretNote(params: {
  notePc: PitchClass;
  fret: number;
  scaleRootPc: PitchClass;
  scalePitchClasses: ReadonlySet<PitchClass>;
  scaleIntervals: readonly number[];
  activeChord: DiatonicChord;
  voicing: ChordVoicing;
  targetDegree: TargetDegree;
  positionBoxStart: number;
  preferFlats: boolean;
  degreeReference?: DegreeReferenceMode;
}): FretNoteClassification {
  const {
    notePc,
    fret,
    scaleRootPc,
    scalePitchClasses,
    scaleIntervals,
    activeChord,
    voicing,
    targetDegree,
    positionBoxStart,
    preferFlats,
    degreeReference = "scale",
  } = params;

  const noteName = formatPitchClass(notePc, preferFlats);
  const referenceRootPc =
    degreeReference === "chord" ? activeChord.rootPc : scaleRootPc;
  const referenceIntervals =
    referenceRootPc === scaleRootPc
      ? scaleIntervals
      : Array.from(scalePitchClasses, (pc) => (pc - referenceRootPc + 12) % 12);
  const degreeLabel = getRelativeDegreeLabel(
    notePc,
    referenceRootPc,
    referenceIntervals,
  );

  const inScale = scalePitchClasses.has(notePc);
  const isChordToneInActiveVoicing = activeChord.pitchClasses.includes(notePc);

  if (!inScale && !isChordToneInActiveVoicing) {
    return {
      inScale: false,
      role: "outside",
      chordDegree: null,
      scaleDegree: null,
      isSquare: false,
      isMoneyNote: false,
      inPositionBox: false,
      noteName,
      degreeLabel,
    };
  }

  const { root, third, fifth, seventh } = activeChord.fullArpeggioPcs;
  let chordDegree: TargetDegree | null = null;
  if (notePc === root) chordDegree = "1";
  else if (third !== null && notePc === third) chordDegree = "3";
  else if (fifth !== null && notePc === fifth) chordDegree = "5";
  else if (seventh !== null && notePc === seventh) chordDegree = "7";

  const scaleDegree =
    degreeReference === "chord"
      ? resolveChordRelativeScaleDegree({
          notePc,
          root,
          third,
          fifth,
          chordDegree,
          scalePitchClasses,
        })
      : resolveScaleRelativeScaleDegree({
          notePc,
          scaleRootPc,
          scaleIntervals,
        });

  // Effective target degree (7th only selectable when 7th voicing active)
  const effectiveTarget: TargetDegree =
    targetDegree === "7" && voicing !== "seventh" ? "1" : targetDegree;

  const targetPc =
    effectiveTarget === "1"
      ? root
      : effectiveTarget === "3"
        ? (third ?? root)
        : effectiveTarget === "5"
          ? (fifth ?? root)
          : (seventh ?? root);

  const isTarget = notePc === targetPc;

  // Avoid note rule: non-chord scale note sitting 1 semitone above a triad chord tone
  const triadPcs = [root, third, fifth].filter(
    (p): p is PitchClass => p !== null,
  );
  const isAvoid =
    !isChordToneInActiveVoicing &&
    triadPcs.some((ct) => (notePc - ct + 12) % 12 === 1);

  let role: NoteRole;
  if (isTarget) {
    role = "target";
  } else if (isChordToneInActiveVoicing) {
    role = "chord-tone";
  } else if (isAvoid) {
    role = "avoid";
  } else {
    role = "safe";
  }

  // Shape rule: squares for active voicing chord tones (Target + 3/5[/7]), circles for all other scale tones
  const isSquare = isTarget || isChordToneInActiveVoicing;

  const isMoneyNote = isTarget || isChordToneInActiveVoicing;

  // Position box covers 5 frets [boxStart..boxStart+4] plus its octave repeat (+/- 12)
  const inPrimaryBox =
    fret >= positionBoxStart && fret <= positionBoxStart + 4;
  const inOctaveUp =
    fret >= positionBoxStart + 12 && fret <= positionBoxStart + 16;
  const inOctaveDown =
    positionBoxStart >= 12 &&
    fret >= positionBoxStart - 12 &&
    fret <= positionBoxStart - 8;
  const inPositionBox = inPrimaryBox || inOctaveUp || inOctaveDown;

  return {
    inScale: true,
    role,
    chordDegree,
    scaleDegree,
    isSquare,
    isMoneyNote,
    inPositionBox,
    noteName,
    degreeLabel,
  };
}

/**
 * Helper to create a blank or copied CustomProgression from a preset.
 */
export function createCustomProgressionFromPreset(
  preset: ProgressionPreset,
  timeSignature: PlayTimeSignature,
  barsPerChord: number,
  scaleId: string,
  voicing: ChordVoicing,
  rootPc: PitchClass = 9,
): CustomProgression {
  const spec = TIME_SIGNATURE_SPECS[timeSignature];
  const beatsPerChord = Math.max(1, barsPerChord * spec.beatsPerBar);
  const chordType: CustomChordType =
    voicing === "drone"
      ? "bass"
      : voicing === "power"
        ? "power"
        : voicing === "seventh"
          ? "seventh"
          : "triad";
  const now = new Date().toISOString();

  const steps: CustomProgressionStep[] = preset.barreFrets
    ? preset.barreFrets.map((fret, idx) => ({
        id: `step_${Date.now().toString(36)}_${idx}`,
        durationBeats: beatsPerChord,
        source: "any",
        anyRootPc: (((rootPc + fret) % 12) + 12) % 12 as PitchClass,
        anyQuality: "power",
      }))
    : preset.degrees.map((deg, idx) => ({
        id: `step_${Date.now().toString(36)}_${idx}`,
        durationBeats: beatsPerChord,
        source: "in-scale",
        borrowedScaleId: scaleId,
        degreeIndex: deg,
        chordType,
      }));

  return {
    id: `cprog_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: `${preset.name} (Copy)`,
    timeSignature,
    loopBars: Math.max(1, steps.length * barsPerChord),
    steps,
    createdAt: now,
    updatedAt: now,
  };
}

export function createBlankCustomProgression(
  timeSignature: PlayTimeSignature,
): CustomProgression {
  const now = new Date().toISOString();
  return {
    id: `cprog_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: "",
    timeSignature,
    loopBars: 1,
    steps: [],
    createdAt: now,
    updatedAt: now,
  };
}

export const BORROWABLE_MODES: readonly string[] = [
  "ionian",
  "dorian",
  "phrygian",
  "lydian",
  "mixolydian",
  "aeolian",
  "locrian",
] as const;
