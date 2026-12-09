import type { PitchClass } from "../types/scalePlayer";
import type {
  EarTrainerTuning,
  MasteryFlames,
  ScaleDegreeMeta,
  ScaleDegreeSemitone,
} from "../types/earTrainer";
import { FLAT_NAMES, SHARP_NAMES, midiToFrequency } from "./tunings";

/**
 * Clockwise order around the Sonofield Circle (Circle of Fifths, 12 o'clock = 1).
 * Adjacent nodes share tonal kinship; opposite nodes feel maximally contrasting.
 */
export const CIRCLE_OF_FIFTHS_ORDER: readonly ScaleDegreeSemitone[] = [
  0, // 1  (12 o'clock)
  7, // 5  (1 o'clock)
  2, // 2  (2 o'clock)
  9, // 6  (3 o'clock)
  4, // 3  (4 o'clock)
  11, // 7  (5 o'clock)
  6, // ♯4 (6 o'clock)
  1, // ♭2 (7 o'clock)
  8, // ♭6 (8 o'clock)
  3, // ♭3 (9 o'clock)
  10, // ♭7 (10 o'clock)
  5, // 4  (11 o'clock)
] as const;

export const CHROMATIC_DEGREES: readonly ScaleDegreeSemitone[] = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
] as const;

export const SCALE_DEGREES_BY_SEMITONE: Record<
  ScaleDegreeSemitone,
  ScaleDegreeMeta
> = {
  0: {
    semitone: 0,
    label: "1",
    spokenName: "one",
    circleIndex: 0,
    color: "#6366f1", // Indigo / blue-violet
    glow: "rgba(99, 102, 241, 0.55)",
    feelings: ["home", "complete", "resolved", "whole"],
    summary:
      "Home base — completely at rest, grounded, and fused into the tonic drone.",
    group: "pillar",
    justRatio: 1,
    shortcutHint: "1",
  },
  7: {
    semitone: 7,
    label: "5",
    spokenName: "five",
    circleIndex: 1,
    color: "#8b5cf6", // Purple
    glow: "rgba(139, 92, 246, 0.55)",
    feelings: ["open", "pure", "clean", "expansive"],
    summary:
      "Pure, open stability — clear and resonant, the strongest pillar next to home.",
    group: "pillar",
    justRatio: 3 / 2,
    shortcutHint: "5",
  },
  2: {
    semitone: 2,
    label: "2",
    spokenName: "two",
    circleIndex: 2,
    color: "#c026d3", // Magenta
    glow: "rgba(192, 38, 211, 0.55)",
    feelings: ["clean", "crystalline", "sharp", "poised"],
    summary:
      "Crystalline and razor-clean — suspended gently above home with quiet forward motion.",
    group: "bright",
    justRatio: 9 / 8,
    shortcutHint: "2",
  },
  9: {
    semitone: 9,
    label: "6",
    spokenName: "six",
    circleIndex: 3,
    color: "#ec4899", // Pink / Rose
    glow: "rgba(236, 72, 153, 0.55)",
    feelings: ["pleasant", "light", "pastel", "gentle"],
    summary:
      "Delicate, pastel warmth — softer and airier than 3, gently floating above 5.",
    group: "bright",
    justRatio: 5 / 3,
    shortcutHint: "6",
  },
  4: {
    semitone: 4,
    label: "3",
    spokenName: "three",
    circleIndex: 4,
    color: "#f43f5e", // Coral / Red
    glow: "rgba(244, 63, 94, 0.55)",
    feelings: ["warm", "glowing", "sweet", "bright"],
    summary:
      "The heart of major warmth — glowing, juicy, sunlit, and unmistakably sweet.",
    group: "bright",
    justRatio: 5 / 4,
    shortcutHint: "3",
  },
  11: {
    semitone: 11,
    label: "7",
    spokenName: "seven",
    circleIndex: 5,
    color: "#f97316", // Orange
    glow: "rgba(249, 115, 22, 0.55)",
    feelings: ["bittersweet", "nostalgic", "yearning", "tender"],
    summary:
      "Bittersweet yearning — pulls magnetically upward by a half-step into home.",
    group: "bright",
    justRatio: 15 / 8,
    shortcutHint: "7",
  },
  6: {
    semitone: 6,
    label: "♯4",
    spokenName: "sharp four",
    circleIndex: 6,
    color: "#eab308", // Yellow
    glow: "rgba(234, 179, 8, 0.55)",
    feelings: ["spiky", "spacey", "strange", "electric"],
    summary:
      "High-voltage bright tension — weightless, luminous, alien, and eager to lift into 5.",
    group: "tension",
    justRatio: 45 / 32,
    shortcutHint: "E",
  },
  1: {
    semitone: 1,
    label: "♭2",
    spokenName: "flat two",
    circleIndex: 7,
    color: "#84cc16", // Lime / Yellow-green
    glow: "rgba(132, 204, 22, 0.55)",
    feelings: ["spicy", "bitter", "intense", "desperate"],
    summary:
      "Dark, spicy gravity — presses directly down onto 1 with brooding Phrygian heat.",
    group: "tension",
    justRatio: 16 / 15,
    shortcutHint: "Q",
  },
  8: {
    semitone: 8,
    label: "♭6",
    spokenName: "flat six",
    circleIndex: 8,
    color: "#22c55e", // Green
    glow: "rgba(34, 197, 94, 0.55)",
    feelings: ["tragic", "heavy", "bleak", "on-edge"],
    summary:
      "Heavy, aching gravity — the darkest minor color, weighing downward toward 5.",
    group: "dark",
    justRatio: 8 / 5,
    shortcutHint: "R",
  },
  3: {
    semitone: 3,
    label: "♭3",
    spokenName: "flat three",
    circleIndex: 9,
    color: "#10b981", // Mint / Emerald
    glow: "rgba(16, 185, 129, 0.55)",
    feelings: ["serious", "solemn", "dark", "soulful"],
    summary:
      "The voice of minor — solemn, introspective, and emotionally grounded.",
    group: "dark",
    justRatio: 6 / 5,
    shortcutHint: "W",
  },
  10: {
    semitone: 10,
    label: "♭7",
    spokenName: "flat seven",
    circleIndex: 10,
    color: "#06b6d4", // Cyan / Teal
    glow: "rgba(6, 182, 212, 0.55)",
    feelings: ["grounded", "bluesy", "cool", "relaxed"],
    summary:
      "Cool, effortless swagger — the lightest flat degree, bluesy and grounded.",
    group: "dark",
    justRatio: 9 / 5,
    shortcutHint: "T",
  },
  5: {
    semitone: 5,
    label: "4",
    spokenName: "four",
    circleIndex: 11,
    color: "#38bdf8", // Sky blue
    glow: "rgba(56, 189, 248, 0.55)",
    feelings: ["neutral", "contracted", "calm", "soft"],
    summary:
      "Calm, neutral counterweight to 5 — draws inward and settles softly toward 3.",
    group: "pillar",
    justRatio: 4 / 3,
    shortcutHint: "4",
  },
};

export const SCALE_DEGREES_CIRCLE_ORDER: readonly ScaleDegreeMeta[] =
  CIRCLE_OF_FIFTHS_ORDER.map((s) => SCALE_DEGREES_BY_SEMITONE[s]);

export interface EarTrainerKeyMeta {
  pc: PitchClass;
  label: string;
  preferFlats: boolean;
}

/** Musical key spelling (flat-friendly keys like D♭, E♭, A♭, B♭) */
export const EAR_TRAINER_KEYS: readonly EarTrainerKeyMeta[] = [
  { pc: 0, label: "C", preferFlats: false },
  { pc: 1, label: "D♭", preferFlats: true },
  { pc: 2, label: "D", preferFlats: false },
  { pc: 3, label: "E♭", preferFlats: true },
  { pc: 4, label: "E", preferFlats: false },
  { pc: 5, label: "F", preferFlats: true },
  { pc: 6, label: "G♭", preferFlats: true },
  { pc: 7, label: "G", preferFlats: false },
  { pc: 8, label: "A♭", preferFlats: true },
  { pc: 9, label: "A", preferFlats: false },
  { pc: 10, label: "B♭", preferFlats: true },
  { pc: 11, label: "B", preferFlats: false },
] as const;

export function getKeyMeta(pc: PitchClass): EarTrainerKeyMeta {
  return EAR_TRAINER_KEYS[pc] ?? EAR_TRAINER_KEYS[0];
}

export function getNoteNameForDegree(
  rootPc: PitchClass,
  semitone: ScaleDegreeSemitone,
): string {
  const key = getKeyMeta(rootPc);
  const notePc = (((rootPc + semitone) % 12) + 12) % 12;
  // Flat scale degrees (♭2, ♭3, ♭6, ♭7) prefer flat enharmonic spelling; ♯4 prefers sharp spelling
  if (semitone === 1 || semitone === 3 || semitone === 8 || semitone === 10) {
    return FLAT_NAMES[notePc];
  }
  if (semitone === 6) {
    return key.preferFlats && rootPc !== 5 ? FLAT_NAMES[notePc] : SHARP_NAMES[notePc];
  }
  return key.preferFlats ? FLAT_NAMES[notePc] : SHARP_NAMES[notePc];
}

export function getCleanDroneMidi(rootPc: PitchClass): number {
  // E2 (40) through D♯3 (51) sounds rich and warm on laptop/phone speakers without mud
  return rootPc >= 4 ? 36 + rootPc : 48 + rootPc;
}

export function getCleanPromptBaseMidi(rootPc: PitchClass): number {
  // One octave above the drone: E3 (52) through D♯4 (63)
  return getCleanDroneMidi(rootPc) + 12;
}

/**
 * Computes exact Hz frequency for a scale degree over a tonic MIDI note,
 * supporting both 12-TET Equal Temperament and 5-Limit Just Intonation.
 */
export function degreeToFrequency(
  tonicMidi: number,
  semitone: ScaleDegreeSemitone,
  octaveOffset: number,
  tuning: EarTrainerTuning,
): number {
  if (tuning === "just") {
    const tonicFreq = midiToFrequency(tonicMidi);
    const ratio = SCALE_DEGREES_BY_SEMITONE[semitone].justRatio;
    return tonicFreq * ratio * Math.pow(2, octaveOffset);
  }
  return midiToFrequency(tonicMidi + semitone + octaveOffset * 12);
}

/**
 * Natural melodic resolution path from any degree back to tonic (1).
 * Used when the user wants to hear how a degree "pulls" home.
 */
export function getResolutionPath(
  semitone: ScaleDegreeSemitone,
): { semitone: ScaleDegreeSemitone; octaveOffset: number }[] {
  switch (semitone) {
    case 0:
      return [{ semitone: 0, octaveOffset: 0 }];
    case 1:
      return [
        { semitone: 1, octaveOffset: 0 },
        { semitone: 0, octaveOffset: 0 },
      ];
    case 2:
      return [
        { semitone: 2, octaveOffset: 0 },
        { semitone: 0, octaveOffset: 0 },
      ];
    case 3:
      return [
        { semitone: 3, octaveOffset: 0 },
        { semitone: 2, octaveOffset: 0 },
        { semitone: 0, octaveOffset: 0 },
      ];
    case 4:
      return [
        { semitone: 4, octaveOffset: 0 },
        { semitone: 2, octaveOffset: 0 },
        { semitone: 0, octaveOffset: 0 },
      ];
    case 5:
      return [
        { semitone: 5, octaveOffset: 0 },
        { semitone: 4, octaveOffset: 0 },
        { semitone: 2, octaveOffset: 0 },
        { semitone: 0, octaveOffset: 0 },
      ];
    case 6:
      return [
        { semitone: 6, octaveOffset: 0 },
        { semitone: 7, octaveOffset: 0 },
        { semitone: 0, octaveOffset: 1 },
      ];
    case 7:
      return [
        { semitone: 7, octaveOffset: 0 },
        { semitone: 0, octaveOffset: 1 },
      ];
    case 8:
      return [
        { semitone: 8, octaveOffset: 0 },
        { semitone: 7, octaveOffset: 0 },
        { semitone: 0, octaveOffset: 1 },
      ];
    case 9:
      return [
        { semitone: 9, octaveOffset: 0 },
        { semitone: 11, octaveOffset: 0 },
        { semitone: 0, octaveOffset: 1 },
      ];
    case 10:
      return [
        { semitone: 10, octaveOffset: 0 },
        { semitone: 0, octaveOffset: 1 },
      ];
    case 11:
      return [
        { semitone: 11, octaveOffset: 0 },
        { semitone: 0, octaveOffset: 1 },
      ];
  }
}

export interface GeneratedPromptNote {
  semitone: ScaleDegreeSemitone;
  octaveOffset: number; // -1, 0, or +1 relative to prompt base
}

/**
 * Picks a random scale degree from the pool, avoiding immediate repetition when possible.
 */
export function pickNextDegreePrompt(
  pool: readonly ScaleDegreeSemitone[],
  previousSemitone: ScaleDegreeSemitone | null,
  octaveSpan: 1 | 2,
): GeneratedPromptNote {
  const safePool = pool.length > 0 ? pool : ([0, 7] as const);
  let chosen = safePool[Math.floor(Math.random() * safePool.length)];
  if (safePool.length > 1 && previousSemitone !== null && chosen === previousSemitone) {
    const others = safePool.filter((d) => d !== previousSemitone);
    chosen = others[Math.floor(Math.random() * others.length)];
  }
  const octaveOffset =
    octaveSpan === 2 ? (Math.random() < 0.45 ? 1 : 0) : 0;
  return { semitone: chosen, octaveOffset };
}

/**
 * Generates a musical multi-note melody over the active degree pool
 * with natural contour and minimal immediate repeats.
 */
export function generateMelodyPrompt(
  pool: readonly ScaleDegreeSemitone[],
  length: number,
  octaveSpan: 1 | 2,
): GeneratedPromptNote[] {
  const safePool = pool.length > 0 ? pool : ([0, 4, 7] as const);
  const count = Math.max(2, Math.min(5, length));
  const result: GeneratedPromptNote[] = [];

  for (let i = 0; i < count; i += 1) {
    const prev = result[i - 1] ?? null;
    let candidates = [...safePool];
    if (prev && candidates.length > 1) {
      // Strongly prefer moving to a new degree
      const nonRepeat = candidates.filter((d) => d !== prev.semitone);
      if (nonRepeat.length > 0 && Math.random() < 0.88) {
        candidates = nonRepeat;
      }
    }

    const semitone = candidates[Math.floor(Math.random() * candidates.length)];
    let octaveOffset = 0;
    if (octaveSpan === 2) {
      if (!prev) {
        octaveOffset = Math.random() < 0.35 ? 1 : 0;
      } else {
        // Pick the octave offset closest to the previous note for singable melody lines
        const prevAbsolute = prev.semitone + prev.octaveOffset * 12;
        const dist0 = Math.abs(semitone - prevAbsolute);
        const dist1 = Math.abs(semitone + 12 - prevAbsolute);
        octaveOffset = dist1 < dist0 ? 1 : 0;
      }
    }
    result.push({ semitone, octaveOffset });
  }

  return result;
}

export function pickRandomKey(excludePc?: PitchClass): PitchClass {
  const choices: PitchClass[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const filtered =
    excludePc !== undefined ? choices.filter((c) => c !== excludePc) : choices;
  return filtered[Math.floor(Math.random() * filtered.length)] ?? 0;
}

/**
 * Computes mastery flames (0..3) earned from a completed session.
 */
export function computeFlamesForSession(
  accuracyPercent: number,
  questionCount: number,
): MasteryFlames {
  if (questionCount < 5) {
    return accuracyPercent >= 80 ? 1 : 0;
  }
  if (accuracyPercent >= 95 && questionCount >= 10) {
    return 3;
  }
  if (accuracyPercent >= 85) {
    return 2;
  }
  if (accuracyPercent >= 70) {
    return 1;
  }
  return 0;
}

/**
 * Keyboard shortcut lookup: maps keyboard event key (lowercase) to scale degree semitone.
 */
export const KEYBOARD_TO_DEGREE: Readonly<Record<string, ScaleDegreeSemitone>> =
  {
    "1": 0,
    q: 1, // ♭2
    "2": 2,
    w: 3, // ♭3
    "3": 4,
    "4": 5,
    e: 6, // ♯4
    "5": 7,
    r: 8, // ♭6
    "6": 9,
    t: 10, // ♭7
    "7": 11,
  };
