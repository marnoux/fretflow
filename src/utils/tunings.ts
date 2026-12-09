import type {
  PitchClass,
  StringCount,
  TuningConfig,
  TuningPreset,
} from "../types/scalePlayer";

export const SHARP_NAMES = [
  "C",
  "C♯",
  "D",
  "D♯",
  "E",
  "F",
  "F♯",
  "G",
  "G♯",
  "A",
  "A♯",
  "B",
] as const;

export const FLAT_NAMES = [
  "C",
  "D♭",
  "D",
  "E♭",
  "E",
  "F",
  "G♭",
  "G",
  "A♭",
  "A",
  "B♭",
  "B",
] as const;

export const ASCII_NOTE_NAMES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
] as const;

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToPitchClass(midi: number): PitchClass {
  return (((midi % 12) + 12) % 12) as PitchClass;
}

export function midiToOctave(midi: number): number {
  return Math.floor(midi / 12) - 1;
}

export function midiToNoteName(midi: number, preferFlats = false): string {
  const pc = midiToPitchClass(midi);
  return preferFlats ? FLAT_NAMES[pc] : SHARP_NAMES[pc];
}

export function midiToNoteWithOctave(
  midi: number,
  preferFlats = false,
): string {
  return `${midiToNoteName(midi, preferFlats)}${midiToOctave(midi)}`;
}

/**
 * Comprehensive tuning presets across 4, 5, 6, 7, 8, and 9 strings.
 * MIDI notes are ordered LOWEST string (thickest) to HIGHEST string (thinnest).
 *
 * MIDI reference:
 * C1=24, C#1=25, D1=26, Eb1=27, E1=28, F1=29, F#1=30, G1=31, G#1=32, A1=33, Bb1=34, B1=35
 * C2=36, C#2=37, D2=38, Eb2=39, E2=40, F2=41, F#2=42, G2=43, G#2=44, A2=45, Bb2=46, B2=47
 * C3=48, C#3=49, D3=50, Eb3=51, E3=52, F3=53, F#3=54, G3=55, G#3=56, A3=57, Bb3=58, B3=59
 * C4=60, C#4=61, D4=62, Eb4=63, E4=64
 */
export const TUNING_PRESETS: readonly TuningPreset[] = [
  // --- 7-STRING PRESETS (Featured: Drop A first!) ---
  {
    id: "7-drop-a",
    name: "Drop A",
    shortName: "7-str Drop A",
    stringCount: 7,
    midiNotes: [33, 40, 45, 50, 55, 59, 64], // A1 E2 A2 D3 G3 B3 E4
    description: "A E A D G B E",
  },
  {
    id: "7-standard-b",
    name: "Standard B",
    shortName: "7-str Std B",
    stringCount: 7,
    midiNotes: [35, 40, 45, 50, 55, 59, 64], // B1 E2 A2 D3 G3 B3 E4
    description: "B E A D G B E",
  },
  {
    id: "7-drop-g-sharp",
    name: "Drop G♯ / A♭",
    shortName: "7-str Drop G♯",
    stringCount: 7,
    midiNotes: [32, 39, 44, 49, 54, 58, 63], // G#1 D#2 G#2 C#3 F#3 A#3 D#4
    description: "G♯ D♯ G♯ C♯ F♯ A♯ D♯",
  },
  {
    id: "7-drop-g",
    name: "Drop G",
    shortName: "7-str Drop G",
    stringCount: 7,
    midiNotes: [31, 38, 43, 48, 53, 57, 62], // G1 D2 G2 C3 F3 A3 D4
    description: "G D G C F A D",
  },
  {
    id: "7-a-standard",
    name: "A Standard",
    shortName: "7-str A Std",
    stringCount: 7,
    midiNotes: [33, 38, 43, 48, 53, 57, 62], // A1 D2 G2 C3 F3 A3 D4
    description: "A D G C F A D",
  },
  {
    id: "7-bb-standard",
    name: "B♭ Standard",
    shortName: "7-str B♭ Std",
    stringCount: 7,
    midiNotes: [34, 39, 44, 49, 54, 58, 63], // Bb1 Eb2 Ab2 Db3 Gb3 Bb3 Eb4
    description: "B♭ E♭ A♭ D♭ G♭ B♭ E♭",
  },
  {
    id: "7-drop-f-sharp",
    name: "Drop F♯",
    shortName: "7-str Drop F♯",
    stringCount: 7,
    midiNotes: [30, 37, 42, 47, 52, 56, 61], // F#1 C#2 F#2 B2 E3 G#3 C#4
    description: "F♯ C♯ F♯ B E G♯ C♯",
  },
  {
    id: "7-all-fourths",
    name: "All Fourths",
    shortName: "7-str 4ths",
    stringCount: 7,
    midiNotes: [35, 40, 45, 50, 55, 60, 65], // B1 E2 A2 D3 G3 C4 F4
    description: "B E A D G C F",
  },

  // --- 6-STRING PRESETS (All 14 from upScale) ---
  {
    id: "6-standard-e",
    name: "Standard E",
    shortName: "6-str Std E",
    stringCount: 6,
    midiNotes: [40, 45, 50, 55, 59, 64], // E2 A2 D3 G3 B3 E4
    description: "E A D G B E",
  },
  {
    id: "6-drop-d",
    name: "Drop D",
    shortName: "6-str Drop D",
    stringCount: 6,
    midiNotes: [38, 45, 50, 55, 59, 64], // D2 A2 D3 G3 B3 E4
    description: "D A D G B E",
  },
  {
    id: "6-eb-standard",
    name: "E♭ Standard",
    shortName: "6-str E♭ Std",
    stringCount: 6,
    midiNotes: [39, 44, 49, 54, 58, 63], // Eb2 Ab2 Db3 Gb3 Bb3 Eb4
    description: "E♭ A♭ D♭ G♭ B♭ E♭",
  },
  {
    id: "6-d-standard",
    name: "D Standard",
    shortName: "6-str D Std",
    stringCount: 6,
    midiNotes: [38, 43, 48, 53, 57, 62], // D2 G2 C3 F3 A3 D4
    description: "D G C F A D",
  },
  {
    id: "6-drop-c",
    name: "Drop C",
    shortName: "6-str Drop C",
    stringCount: 6,
    midiNotes: [36, 43, 48, 53, 57, 62], // C2 G2 C3 F3 A3 D4
    description: "C G C F A D",
  },
  {
    id: "6-c-standard",
    name: "C Standard",
    shortName: "6-str C Std",
    stringCount: 6,
    midiNotes: [36, 41, 46, 51, 55, 60], // C2 F2 Bb2 Eb3 G3 C4
    description: "C F B♭ E♭ G C",
  },
  {
    id: "6-drop-b",
    name: "Drop B",
    shortName: "6-str Drop B",
    stringCount: 6,
    midiNotes: [35, 42, 47, 52, 56, 61], // B1 F#2 B2 E3 G#3 C#4
    description: "B F♯ B E G♯ C♯",
  },
  {
    id: "6-b-standard",
    name: "B Standard",
    shortName: "6-str B Std",
    stringCount: 6,
    midiNotes: [35, 40, 45, 50, 54, 59], // B1 E2 A2 D3 F#3 B3
    description: "B E A D F♯ B",
  },
  {
    id: "6-drop-a",
    name: "Drop A",
    shortName: "6-str Drop A",
    stringCount: 6,
    midiNotes: [33, 40, 45, 50, 54, 59], // A1 E2 A2 D3 F#3 B3
    description: "A E A D F♯ B",
  },
  {
    id: "6-a-standard",
    name: "A Standard",
    shortName: "6-str A Std",
    stringCount: 6,
    midiNotes: [33, 38, 43, 48, 52, 57], // A1 D2 G2 C3 E3 A3
    description: "A D G C E A",
  },
  {
    id: "6-double-drop-d",
    name: "Double Drop D",
    shortName: "6-str Dbl Drop D",
    stringCount: 6,
    midiNotes: [38, 45, 50, 55, 59, 62], // D2 A2 D3 G3 B3 D4
    description: "D A D G B D",
  },
  {
    id: "6-open-c",
    name: "Open C",
    shortName: "6-str Open C",
    stringCount: 6,
    midiNotes: [36, 43, 48, 55, 60, 64], // C2 G2 C3 G3 C4 E4
    description: "C G C G C E",
  },
  {
    id: "6-dadgad",
    name: "DADGAD",
    shortName: "6-str DADGAD",
    stringCount: 6,
    midiNotes: [38, 45, 50, 55, 57, 62], // D2 A2 D3 G3 A3 D4
    description: "D A D G A D",
  },
  {
    id: "6-open-g",
    name: "Open G",
    shortName: "6-str Open G",
    stringCount: 6,
    midiNotes: [38, 43, 50, 55, 59, 62], // D2 G2 D3 G3 B3 D4
    description: "D G D G B D",
  },
  {
    id: "6-all-fourths",
    name: "All Fourths",
    shortName: "6-str 4ths",
    stringCount: 6,
    midiNotes: [40, 45, 50, 55, 60, 65], // E2 A2 D3 G3 C4 F4
    description: "E A D G C F",
  },

  // --- 4-STRING PRESETS (Bass) ---
  {
    id: "4-standard-e",
    name: "Standard E (Bass)",
    shortName: "4-str Std E",
    stringCount: 4,
    midiNotes: [28, 33, 38, 43], // E1 A1 D2 G2
    description: "E A D G",
  },
  {
    id: "4-drop-d",
    name: "Drop D (Bass)",
    shortName: "4-str Drop D",
    stringCount: 4,
    midiNotes: [26, 33, 38, 43], // D1 A1 D2 G2
    description: "D A D G",
  },
  {
    id: "4-d-standard",
    name: "D Standard (Bass)",
    shortName: "4-str D Std",
    stringCount: 4,
    midiNotes: [26, 31, 36, 41], // D1 G1 C2 F2
    description: "D G C F",
  },
  {
    id: "4-drop-c",
    name: "Drop C (Bass)",
    shortName: "4-str Drop C",
    stringCount: 4,
    midiNotes: [24, 31, 36, 41], // C1 G1 C2 F2
    description: "C G C F",
  },

  // --- 5-STRING PRESETS (Bass) ---
  {
    id: "5-standard-b",
    name: "Standard B (5-str Bass)",
    shortName: "5-str Std B",
    stringCount: 5,
    midiNotes: [23, 28, 33, 38, 43], // B0 E1 A1 D2 G2
    description: "B E A D G",
  },
  {
    id: "5-drop-a",
    name: "Drop A (5-str Bass)",
    shortName: "5-str Drop A",
    stringCount: 5,
    midiNotes: [21, 28, 33, 38, 43], // A0 E1 A1 D2 G2
    description: "A E A D G",
  },
  {
    id: "5-high-c",
    name: "Tenor High C (Bass)",
    shortName: "5-str High C",
    stringCount: 5,
    midiNotes: [28, 33, 38, 43, 48], // E1 A1 D2 G2 C3
    description: "E A D G C",
  },

  // --- 8-STRING PRESETS ---
  {
    id: "8-standard-f-sharp",
    name: "Standard F♯",
    shortName: "8-str Std F♯",
    stringCount: 8,
    midiNotes: [30, 35, 40, 45, 50, 55, 59, 64], // F#1 B1 E2 A2 D3 G3 B3 E4
    description: "F♯ B E A D G B E",
  },
  {
    id: "8-drop-e",
    name: "Drop E",
    shortName: "8-str Drop E",
    stringCount: 8,
    midiNotes: [28, 35, 40, 45, 50, 55, 59, 64], // E1 B1 E2 A2 D3 G3 B3 E4
    description: "E B E A D G B E",
  },
  {
    id: "8-e-standard",
    name: "E Standard (8-str)",
    shortName: "8-str E Std",
    stringCount: 8,
    midiNotes: [28, 33, 38, 43, 48, 53, 57, 62], // E1 A1 D2 G2 C3 F3 A3 D4
    description: "E A D G C F A D",
  },
  {
    id: "8-drop-eb",
    name: "Drop E♭",
    shortName: "8-str Drop E♭",
    stringCount: 8,
    midiNotes: [27, 34, 39, 44, 49, 54, 58, 63], // Eb1 Bb1 Eb2 Ab2 Db3 Gb3 Bb3 Eb4
    description: "E♭ B♭ E♭ A♭ D♭ G♭ B♭ E♭",
  },

  // --- 9-STRING PRESETS ---
  {
    id: "9-standard-c-sharp",
    name: "Standard C♯",
    shortName: "9-str Std C♯",
    stringCount: 9,
    midiNotes: [25, 30, 35, 40, 45, 50, 55, 59, 64], // C#1 F#1 B1 E2 A2 D3 G3 B3 E4
    description: "C♯ F♯ B E A D G B E",
  },
  {
    id: "9-drop-b",
    name: "Drop B (9-str)",
    shortName: "9-str Drop B",
    stringCount: 9,
    midiNotes: [23, 30, 35, 40, 45, 50, 55, 59, 64], // B0 F#1 B1 E2 A2 D3 G3 B3 E4
    description: "B F♯ B E A D G B E",
  },
] as const;

export const DEFAULT_TUNING_PRESET_ID = "7-drop-a";

export function getPresetsForStringCount(
  stringCount: StringCount,
): TuningPreset[] {
  return TUNING_PRESETS.filter((p) => p.stringCount === stringCount);
}

export function getTuningPresetById(id: string): TuningPreset | undefined {
  return TUNING_PRESETS.find((p) => p.id === id);
}

export function createDefaultTuningConfig(): TuningConfig {
  const preset =
    getTuningPresetById(DEFAULT_TUNING_PRESET_ID) ?? TUNING_PRESETS[0];
  return {
    stringCount: preset.stringCount,
    presetId: preset.id,
    midiNotes: [...preset.midiNotes],
    customSaved: null,
  };
}

export function getTuningLabel(tuning: TuningConfig): string {
  if (tuning.presetId === "custom") {
    const notes = tuning.midiNotes.map((m) => midiToNoteName(m)).join(" ");
    return `${tuning.stringCount}-str Custom (${notes})`;
  }
  const preset = getTuningPresetById(tuning.presetId);
  if (preset) {
    return preset.shortName;
  }
  return `${tuning.stringCount}-str Custom`;
}

/**
 * Adjusts a string's pitch class while staying in the nearest musical octave
 * relative to its current MIDI value.
 */
export function setStringPitchClass(
  currentMidi: number,
  targetPc: PitchClass,
): number {
  const currentPc = midiToPitchClass(currentMidi);
  let diff = targetPc - currentPc;
  if (diff > 6) diff -= 12;
  if (diff < -6) diff += 12;
  return Math.max(18, Math.min(84, currentMidi + diff));
}
