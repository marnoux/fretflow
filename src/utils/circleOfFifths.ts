import type {
  CircleOfFifthsKeyQuality,
  CircleOfFifthsPoolFilter,
  CircleOfFifthsSettings,
} from "../types/earTrainer";
import type { PitchClass } from "../types/scalePlayer";
import { createAudioContext } from "./audioSynth";
import {
  buildSilentWavDataUri,
  unlockAudioContext,
} from "./iosAudioSession";
import { midiToFrequency } from "./tunings";
import type { VoiceClipId } from "./voiceCoach";

export type CircleSignatureSide = "natural" | "sharps" | "flats";

export type CircleSignatureId =
  | "0"
  | "1s"
  | "2s"
  | "3s"
  | "4s"
  | "5s"
  | "6s"
  | "7s"
  | "1f"
  | "2f"
  | "3f"
  | "4f"
  | "5f"
  | "6f"
  | "7f";

export interface CircleSignature {
  id: CircleSignatureId;
  /** Clock position 0..11 around the Circle of Fifths (0 = 12 o'clock C) */
  clockIndex: number;
  side: CircleSignatureSide;
  /** Accidental count (0..7) */
  accidentalCount: number;
  /** Compact symbol for wheel badges ("0", "1♯", "4♭", ...) */
  shortBadge: string;
  /** Human-readable count label ("No Sharps or Flats", "1 Sharp", "4 Flats") */
  countLabel: string;
  /** Spoken fallback text for accidental count */
  spokenCount: string;
  /** Major key compact label ("C", "F♯", "B♭") */
  majorShort: string;
  /** Major key full label ("C Major", "F♯ Major") */
  majorLabel: string;
  spokenMajor: string;
  majorPc: PitchClass;
  /** Relative minor compact label ("Am", "F♯m", "B♭m") */
  minorShort: string;
  /** Relative minor full label ("A Minor", "F♯ Minor") */
  minorLabel: string;
  spokenMinor: string;
  minorPc: PitchClass;
  /** Exact accidentals in canonical Circle of Fifths order */
  accidentals: readonly string[];
  spokenAccidentals: string;
  /** Accent hex color (warm for sharps, cool for flats, indigo for C) */
  color: string;
  glow: string;
  /** Pre-generated Kokoro voice clip IDs */
  majorClipId: VoiceClipId;
  minorClipId: VoiceClipId;
  sigClipId: VoiceClipId;
  accClipId: VoiceClipId | null;
}

export const ORDER_OF_SHARPS = ["F♯", "C♯", "G♯", "D♯", "A♯", "E♯", "B♯"] as const;
export const ORDER_OF_FLATS = ["B♭", "E♭", "A♭", "D♭", "G♭", "C♭", "F♭"] as const;

export const CIRCLE_OF_FIFTHS_SIGNATURES: readonly CircleSignature[] = [
  {
    id: "0",
    clockIndex: 0,
    side: "natural",
    accidentalCount: 0,
    shortBadge: "0",
    countLabel: "No Sharps or Flats",
    spokenCount: "No sharps or flats.",
    majorShort: "C",
    majorLabel: "C Major",
    spokenMajor: "C major.",
    majorPc: 0,
    minorShort: "Am",
    minorLabel: "A Minor",
    spokenMinor: "A minor.",
    minorPc: 9,
    accidentals: [],
    spokenAccidentals: "",
    color: "#818cf8",
    glow: "rgba(129, 140, 248, 0.55)",
    majorClipId: "cof-maj-0",
    minorClipId: "cof-min-0",
    sigClipId: "cof-sig-0",
    accClipId: null,
  },
  // --- SHARPS (Clockwise 1♯ → 7♯) ---
  {
    id: "1s",
    clockIndex: 1,
    side: "sharps",
    accidentalCount: 1,
    shortBadge: "1♯",
    countLabel: "1 Sharp",
    spokenCount: "One sharp.",
    majorShort: "G",
    majorLabel: "G Major",
    spokenMajor: "G major.",
    majorPc: 7,
    minorShort: "Em",
    minorLabel: "E Minor",
    spokenMinor: "E minor.",
    minorPc: 4,
    accidentals: ["F♯"],
    spokenAccidentals: "F sharp.",
    color: "#f59e0b",
    glow: "rgba(245, 158, 11, 0.55)",
    majorClipId: "cof-maj-1s",
    minorClipId: "cof-min-1s",
    sigClipId: "cof-sig-1s",
    accClipId: "cof-acc-1s",
  },
  {
    id: "2s",
    clockIndex: 2,
    side: "sharps",
    accidentalCount: 2,
    shortBadge: "2♯",
    countLabel: "2 Sharps",
    spokenCount: "Two sharps.",
    majorShort: "D",
    majorLabel: "D Major",
    spokenMajor: "D major.",
    majorPc: 2,
    minorShort: "Bm",
    minorLabel: "B Minor",
    spokenMinor: "B minor.",
    minorPc: 11,
    accidentals: ["F♯", "C♯"],
    spokenAccidentals: "F sharp, C sharp.",
    color: "#f97316",
    glow: "rgba(249, 115, 22, 0.55)",
    majorClipId: "cof-maj-2s",
    minorClipId: "cof-min-2s",
    sigClipId: "cof-sig-2s",
    accClipId: "cof-acc-2s",
  },
  {
    id: "3s",
    clockIndex: 3,
    side: "sharps",
    accidentalCount: 3,
    shortBadge: "3♯",
    countLabel: "3 Sharps",
    spokenCount: "Three sharps.",
    majorShort: "A",
    majorLabel: "A Major",
    spokenMajor: "A major.",
    majorPc: 9,
    minorShort: "F♯m",
    minorLabel: "F♯ Minor",
    spokenMinor: "F sharp minor.",
    minorPc: 6,
    accidentals: ["F♯", "C♯", "G♯"],
    spokenAccidentals: "F sharp, C sharp, G sharp.",
    color: "#fb7185",
    glow: "rgba(251, 113, 133, 0.55)",
    majorClipId: "cof-maj-3s",
    minorClipId: "cof-min-3s",
    sigClipId: "cof-sig-3s",
    accClipId: "cof-acc-3s",
  },
  {
    id: "4s",
    clockIndex: 4,
    side: "sharps",
    accidentalCount: 4,
    shortBadge: "4♯",
    countLabel: "4 Sharps",
    spokenCount: "Four sharps.",
    majorShort: "E",
    majorLabel: "E Major",
    spokenMajor: "E major.",
    majorPc: 4,
    minorShort: "C♯m",
    minorLabel: "C♯ Minor",
    spokenMinor: "C sharp minor.",
    minorPc: 1,
    accidentals: ["F♯", "C♯", "G♯", "D♯"],
    spokenAccidentals: "F sharp, C sharp, G sharp, D sharp.",
    color: "#ec4899",
    glow: "rgba(236, 72, 153, 0.55)",
    majorClipId: "cof-maj-4s",
    minorClipId: "cof-min-4s",
    sigClipId: "cof-sig-4s",
    accClipId: "cof-acc-4s",
  },
  {
    id: "5s",
    clockIndex: 5,
    side: "sharps",
    accidentalCount: 5,
    shortBadge: "5♯",
    countLabel: "5 Sharps",
    spokenCount: "Five sharps.",
    majorShort: "B",
    majorLabel: "B Major",
    spokenMajor: "B major.",
    majorPc: 11,
    minorShort: "G♯m",
    minorLabel: "G♯ Minor",
    spokenMinor: "G sharp minor.",
    minorPc: 8,
    accidentals: ["F♯", "C♯", "G♯", "D♯", "A♯"],
    spokenAccidentals: "F sharp, C sharp, G sharp, D sharp, A sharp.",
    color: "#e879f9",
    glow: "rgba(232, 121, 249, 0.55)",
    majorClipId: "cof-maj-5s",
    minorClipId: "cof-min-5s",
    sigClipId: "cof-sig-5s",
    accClipId: "cof-acc-5s",
  },
  {
    id: "6s",
    clockIndex: 6,
    side: "sharps",
    accidentalCount: 6,
    shortBadge: "6♯",
    countLabel: "6 Sharps",
    spokenCount: "Six sharps.",
    majorShort: "F♯",
    majorLabel: "F♯ Major",
    spokenMajor: "F sharp major.",
    majorPc: 6,
    minorShort: "D♯m",
    minorLabel: "D♯ Minor",
    spokenMinor: "D sharp minor.",
    minorPc: 3,
    accidentals: ["F♯", "C♯", "G♯", "D♯", "A♯", "E♯"],
    spokenAccidentals: "F sharp, C sharp, G sharp, D sharp, A sharp, E sharp.",
    color: "#c084fc",
    glow: "rgba(192, 132, 252, 0.55)",
    majorClipId: "cof-maj-6s",
    minorClipId: "cof-min-6s",
    sigClipId: "cof-sig-6s",
    accClipId: "cof-acc-6s",
  },
  {
    id: "7s",
    clockIndex: 7,
    side: "sharps",
    accidentalCount: 7,
    shortBadge: "7♯",
    countLabel: "7 Sharps",
    spokenCount: "Seven sharps.",
    majorShort: "C♯",
    majorLabel: "C♯ Major",
    spokenMajor: "C sharp major.",
    majorPc: 1,
    minorShort: "A♯m",
    minorLabel: "A♯ Minor",
    spokenMinor: "A sharp minor.",
    minorPc: 10,
    accidentals: ["F♯", "C♯", "G♯", "D♯", "A♯", "E♯", "B♯"],
    spokenAccidentals:
      "F sharp, C sharp, G sharp, D sharp, A sharp, E sharp, B sharp.",
    color: "#facc15",
    glow: "rgba(250, 204, 21, 0.55)",
    majorClipId: "cof-maj-7s",
    minorClipId: "cof-min-7s",
    sigClipId: "cof-sig-7s",
    accClipId: "cof-acc-7s",
  },
  // --- FLATS (Counter-clockwise 1♭ → 7♭) ---
  {
    id: "1f",
    clockIndex: 11,
    side: "flats",
    accidentalCount: 1,
    shortBadge: "1♭",
    countLabel: "1 Flat",
    spokenCount: "One flat.",
    majorShort: "F",
    majorLabel: "F Major",
    spokenMajor: "F major.",
    majorPc: 5,
    minorShort: "Dm",
    minorLabel: "D Minor",
    spokenMinor: "D minor.",
    minorPc: 2,
    accidentals: ["B♭"],
    spokenAccidentals: "B flat.",
    color: "#38bdf8",
    glow: "rgba(56, 189, 248, 0.55)",
    majorClipId: "cof-maj-1f",
    minorClipId: "cof-min-1f",
    sigClipId: "cof-sig-1f",
    accClipId: "cof-acc-1f",
  },
  {
    id: "2f",
    clockIndex: 10,
    side: "flats",
    accidentalCount: 2,
    shortBadge: "2♭",
    countLabel: "2 Flats",
    spokenCount: "Two flats.",
    majorShort: "B♭",
    majorLabel: "B♭ Major",
    spokenMajor: "B flat major.",
    majorPc: 10,
    minorShort: "Gm",
    minorLabel: "G Minor",
    spokenMinor: "G minor.",
    minorPc: 7,
    accidentals: ["B♭", "E♭"],
    spokenAccidentals: "B flat, E flat.",
    color: "#22d3ee",
    glow: "rgba(34, 211, 238, 0.55)",
    majorClipId: "cof-maj-2f",
    minorClipId: "cof-min-2f",
    sigClipId: "cof-sig-2f",
    accClipId: "cof-acc-2f",
  },
  {
    id: "3f",
    clockIndex: 9,
    side: "flats",
    accidentalCount: 3,
    shortBadge: "3♭",
    countLabel: "3 Flats",
    spokenCount: "Three flats.",
    majorShort: "E♭",
    majorLabel: "E♭ Major",
    spokenMajor: "E flat major.",
    majorPc: 3,
    minorShort: "Cm",
    minorLabel: "C Minor",
    spokenMinor: "C minor.",
    minorPc: 0,
    accidentals: ["B♭", "E♭", "A♭"],
    spokenAccidentals: "B flat, E flat, A flat.",
    color: "#2dd4bf",
    glow: "rgba(45, 212, 191, 0.55)",
    majorClipId: "cof-maj-3f",
    minorClipId: "cof-min-3f",
    sigClipId: "cof-sig-3f",
    accClipId: "cof-acc-3f",
  },
  {
    id: "4f",
    clockIndex: 8,
    side: "flats",
    accidentalCount: 4,
    shortBadge: "4♭",
    countLabel: "4 Flats",
    spokenCount: "Four flats.",
    majorShort: "A♭",
    majorLabel: "A♭ Major",
    spokenMajor: "A flat major.",
    majorPc: 8,
    minorShort: "Fm",
    minorLabel: "F Minor",
    spokenMinor: "F minor.",
    minorPc: 5,
    accidentals: ["B♭", "E♭", "A♭", "D♭"],
    spokenAccidentals: "B flat, E flat, A flat, D flat.",
    color: "#34d399",
    glow: "rgba(52, 211, 153, 0.55)",
    majorClipId: "cof-maj-4f",
    minorClipId: "cof-min-4f",
    sigClipId: "cof-sig-4f",
    accClipId: "cof-acc-4f",
  },
  {
    id: "5f",
    clockIndex: 7,
    side: "flats",
    accidentalCount: 5,
    shortBadge: "5♭",
    countLabel: "5 Flats",
    spokenCount: "Five flats.",
    majorShort: "D♭",
    majorLabel: "D♭ Major",
    spokenMajor: "D flat major.",
    majorPc: 1,
    minorShort: "B♭m",
    minorLabel: "B♭ Minor",
    spokenMinor: "B flat minor.",
    minorPc: 10,
    accidentals: ["B♭", "E♭", "A♭", "D♭", "G♭"],
    spokenAccidentals: "B flat, E flat, A flat, D flat, G flat.",
    color: "#4ade80",
    glow: "rgba(74, 222, 128, 0.55)",
    majorClipId: "cof-maj-5f",
    minorClipId: "cof-min-5f",
    sigClipId: "cof-sig-5f",
    accClipId: "cof-acc-5f",
  },
  {
    id: "6f",
    clockIndex: 6,
    side: "flats",
    accidentalCount: 6,
    shortBadge: "6♭",
    countLabel: "6 Flats",
    spokenCount: "Six flats.",
    majorShort: "G♭",
    majorLabel: "G♭ Major",
    spokenMajor: "G flat major.",
    majorPc: 6,
    minorShort: "E♭m",
    minorLabel: "E♭ Minor",
    spokenMinor: "E flat minor.",
    minorPc: 3,
    accidentals: ["B♭", "E♭", "A♭", "D♭", "G♭", "C♭"],
    spokenAccidentals: "B flat, E flat, A flat, D flat, G flat, C flat.",
    color: "#a3e635",
    glow: "rgba(163, 230, 53, 0.55)",
    majorClipId: "cof-maj-6f",
    minorClipId: "cof-min-6f",
    sigClipId: "cof-sig-6f",
    accClipId: "cof-acc-6f",
  },
  {
    id: "7f",
    clockIndex: 5,
    side: "flats",
    accidentalCount: 7,
    shortBadge: "7♭",
    countLabel: "7 Flats",
    spokenCount: "Seven flats.",
    majorShort: "C♭",
    majorLabel: "C♭ Major",
    spokenMajor: "C flat major.",
    majorPc: 11,
    minorShort: "A♭m",
    minorLabel: "A♭ Minor",
    spokenMinor: "A flat minor.",
    minorPc: 8,
    accidentals: ["B♭", "E♭", "A♭", "D♭", "G♭", "C♭", "F♭"],
    spokenAccidentals:
      "B flat, E flat, A flat, D flat, G flat, C flat, F flat.",
    color: "#a78bfa",
    glow: "rgba(167, 139, 250, 0.55)",
    majorClipId: "cof-maj-7f",
    minorClipId: "cof-min-7f",
    sigClipId: "cof-sig-7f",
    accClipId: "cof-acc-7f",
  },
] as const;

export const CIRCLE_SIGNATURES_BY_ID: Record<CircleSignatureId, CircleSignature> =
  CIRCLE_OF_FIFTHS_SIGNATURES.reduce(
    (acc, sig) => {
      acc[sig.id] = sig;
      return acc;
    },
    {} as Record<CircleSignatureId, CircleSignature>,
  );

/**
 * All 12 clock slots around the wheel (0 = 12 o'clock clockwise to 11 = 11 o'clock).
 * Slots 5, 6, 7 hold enharmonic sharp/flat pairs.
 */
export interface CircleClockSlot {
  clockIndex: number;
  primary: CircleSignature;
  enharmonic?: CircleSignature;
}

export const CIRCLE_CLOCK_SLOTS: readonly CircleClockSlot[] = [
  { clockIndex: 0, primary: CIRCLE_SIGNATURES_BY_ID["0"] },
  { clockIndex: 1, primary: CIRCLE_SIGNATURES_BY_ID["1s"] },
  { clockIndex: 2, primary: CIRCLE_SIGNATURES_BY_ID["2s"] },
  { clockIndex: 3, primary: CIRCLE_SIGNATURES_BY_ID["3s"] },
  { clockIndex: 4, primary: CIRCLE_SIGNATURES_BY_ID["4s"] },
  {
    clockIndex: 5,
    primary: CIRCLE_SIGNATURES_BY_ID["5s"],
    enharmonic: CIRCLE_SIGNATURES_BY_ID["7f"],
  },
  {
    clockIndex: 6,
    primary: CIRCLE_SIGNATURES_BY_ID["6s"],
    enharmonic: CIRCLE_SIGNATURES_BY_ID["6f"],
  },
  {
    clockIndex: 7,
    primary: CIRCLE_SIGNATURES_BY_ID["5f"],
    enharmonic: CIRCLE_SIGNATURES_BY_ID["7s"],
  },
  { clockIndex: 8, primary: CIRCLE_SIGNATURES_BY_ID["4f"] },
  { clockIndex: 9, primary: CIRCLE_SIGNATURES_BY_ID["3f"] },
  { clockIndex: 10, primary: CIRCLE_SIGNATURES_BY_ID["2f"] },
  { clockIndex: 11, primary: CIRCLE_SIGNATURES_BY_ID["1f"] },
] as const;

export function getCircleSignaturesForPool(
  pool: CircleOfFifthsPoolFilter,
  includeSevenAccidentals = true,
): CircleSignature[] {
  return CIRCLE_OF_FIFTHS_SIGNATURES.filter((sig) => {
    if (!includeSevenAccidentals && sig.accidentalCount === 7) {
      return false;
    }
    if (pool === "sharps") return sig.side === "sharps";
    if (pool === "flats") return sig.side === "flats";
    return true;
  });
}

export function getVoiceClipsForCircleSettings(
  settings: CircleOfFifthsSettings,
): VoiceClipId[] {
  const sigs = getCircleSignaturesForPool(
    settings.pool,
    settings.includeSevenAccidentals,
  );
  const ids = new Set<VoiceClipId>();
  for (const sig of sigs) {
    ids.add(sig.sigClipId);
    if (settings.quality === "major" || settings.quality === "both") {
      ids.add(sig.majorClipId);
    }
    if (settings.quality === "minor" || settings.quality === "both") {
      ids.add(sig.minorClipId);
    }
    if (settings.speakAccidentals && sig.accClipId) {
      ids.add(sig.accClipId);
    }
  }
  return Array.from(ids);
}

export interface CirclePromptItem {
  id: string;
  signature: CircleSignature;
  resolvedDirection: "key-to-sig" | "sig-to-key";
  /** Which key quality this prompt tests ("major" | "minor" | "both") */
  resolvedQuality: CircleOfFifthsKeyQuality;
  displayPrompt: string;
  displayPromptSub: string;
  displayAnswer: string;
  displayAnswerSub: string | null;
  relativeNote: string | null;
  promptClipIds: readonly VoiceClipId[];
  promptFallbackText: string;
  answerClipIds: readonly VoiceClipId[];
  answerFallbackText: string;
  chordRootPc: PitchClass;
  chordIsMinor: boolean;
}

export interface CircleQueueEntry {
  signatureId: CircleSignatureId;
  resolvedQuality: CircleOfFifthsKeyQuality;
  resolvedDirection: "key-to-sig" | "sig-to-key";
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

/**
 * Builds a Fisher-Yates shuffled bag of prompts for the active settings so every
 * key signature in the chosen filter appears evenly without droughts or immediate repeats.
 */
export function buildCirclePromptBag(
  settings: CircleOfFifthsSettings,
  lastSignatureId: CircleSignatureId | null,
): CircleQueueEntry[] {
  const sigs = getCircleSignaturesForPool(
    settings.pool,
    settings.includeSevenAccidentals,
  );
  if (sigs.length === 0) return [];

  const entries: CircleQueueEntry[] = [];
  for (const sig of sigs) {
    const dir: "key-to-sig" | "sig-to-key" =
      settings.direction === "mixed"
        ? Math.random() < 0.5
          ? "key-to-sig"
          : "sig-to-key"
        : settings.direction;

    if (dir === "key-to-sig" && settings.quality === "both") {
      entries.push({
        signatureId: sig.id,
        resolvedQuality: "major",
        resolvedDirection: "key-to-sig",
      });
      entries.push({
        signatureId: sig.id,
        resolvedQuality: "minor",
        resolvedDirection: "key-to-sig",
      });
    } else {
      entries.push({
        signatureId: sig.id,
        resolvedQuality: settings.quality,
        resolvedDirection: dir,
      });
    }
  }

  const shuffled = shuffleArray(entries);

  // Prevent back-to-back repeat across bag boundaries when multiple signatures exist
  if (lastSignatureId && shuffled.length > 1 && shuffled[0]!.signatureId === lastSignatureId) {
    const swapIdx = shuffled.findIndex((e) => e.signatureId !== lastSignatureId);
    if (swapIdx > 0) {
      [shuffled[0], shuffled[swapIdx]] = [shuffled[swapIdx]!, shuffled[0]!];
    }
  }

  return shuffled;
}

export function materializeCirclePrompt(
  entry: CircleQueueEntry,
  speakAccidentals: boolean,
): CirclePromptItem {
  const sig = CIRCLE_SIGNATURES_BY_ID[entry.signatureId];
  const uid = `${sig.id}-${entry.resolvedDirection}-${entry.resolvedQuality}-${Date.now().toString(36)}`;
  const accidentalString =
    sig.accidentals.length > 0 ? sig.accidentals.join(" · ") : null;

  if (entry.resolvedDirection === "key-to-sig") {
    const isMinor = entry.resolvedQuality === "minor";
    const promptClipIds: VoiceClipId[] = [
      isMinor ? sig.minorClipId : sig.majorClipId,
    ];
    const promptFallbackText = isMinor ? sig.spokenMinor : sig.spokenMajor;

    const answerClipIds: VoiceClipId[] = [sig.sigClipId];
    const answerFallbackParts: string[] = [sig.spokenCount];
    if (speakAccidentals && sig.accClipId) {
      answerClipIds.push(sig.accClipId);
      answerFallbackParts.push(sig.spokenAccidentals);
    }

    return {
      id: uid,
      signature: sig,
      resolvedDirection: "key-to-sig",
      resolvedQuality: isMinor ? "minor" : "major",
      displayPrompt: isMinor ? sig.minorLabel : sig.majorLabel,
      displayPromptSub: "How many sharps or flats?",
      displayAnswer: sig.countLabel,
      displayAnswerSub: accidentalString,
      relativeNote: isMinor
        ? `Relative major: ${sig.majorLabel}`
        : `Relative minor: ${sig.minorLabel}`,
      promptClipIds,
      promptFallbackText,
      answerClipIds,
      answerFallbackText: answerFallbackParts.join(" "),
      chordRootPc: isMinor ? sig.minorPc : sig.majorPc,
      chordIsMinor: isMinor,
    };
  }

  // sig-to-key
  const promptClipIds: VoiceClipId[] = [sig.sigClipId];
  const promptFallbackText = sig.spokenCount;

  const answerClipIds: VoiceClipId[] = [];
  const answerFallbackParts: string[] = [];
  let displayAnswer: string;
  let displayPromptSub: string;
  let relativeNote: string | null = null;
  let chordRootPc: PitchClass = sig.majorPc;
  let chordIsMinor = false;

  if (entry.resolvedQuality === "major") {
    answerClipIds.push(sig.majorClipId);
    answerFallbackParts.push(sig.spokenMajor);
    displayAnswer = sig.majorLabel;
    displayPromptSub = "Which major key?";
    relativeNote = `Relative minor: ${sig.minorLabel}`;
  } else if (entry.resolvedQuality === "minor") {
    answerClipIds.push(sig.minorClipId);
    answerFallbackParts.push(sig.spokenMinor);
    displayAnswer = sig.minorLabel;
    displayPromptSub = "Which minor key?";
    relativeNote = `Relative major: ${sig.majorLabel}`;
    chordRootPc = sig.minorPc;
    chordIsMinor = true;
  } else {
    answerClipIds.push(sig.majorClipId, sig.minorClipId);
    answerFallbackParts.push(sig.spokenMajor, sig.spokenMinor);
    displayAnswer = `${sig.majorLabel} · ${sig.minorLabel}`;
    displayPromptSub = "Which major & minor keys?";
  }

  if (speakAccidentals && sig.accClipId) {
    answerClipIds.push(sig.accClipId);
    answerFallbackParts.push(sig.spokenAccidentals);
  }

  return {
    id: uid,
    signature: sig,
    resolvedDirection: "sig-to-key",
    resolvedQuality: entry.resolvedQuality,
    displayPrompt: sig.countLabel,
    displayPromptSub,
    displayAnswer,
    displayAnswerSub: accidentalString,
    relativeNote,
    promptClipIds,
    promptFallbackText,
    answerClipIds,
    answerFallbackText: answerFallbackParts.join(" "),
    chordRootPc,
    chordIsMinor,
  };
}

/* ============================================================================
 * WARM CHORD AUDIO CUE & POCKET BACKGROUND / HEADPHONE BRIDGE
 * ========================================================================== */

let circleAudioCtx: AudioContext | null = null;

export function unlockCircleAudio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!circleAudioCtx || circleAudioCtx.state === "closed") {
    circleAudioCtx = createAudioContext();
  }
  return circleAudioCtx ? unlockAudioContext(circleAudioCtx) : null;
}

/**
 * Plays a gentle, warm electric-piano triad for the revealed or tapped key
 * (keeps volume subtle so Kokoro spoken feedback stays crystal clear).
 */
export function playCircleChordCue(
  rootPc: PitchClass,
  isMinor: boolean,
  volume = 0.7,
): void {
  const ctx = unlockCircleAudio();
  if (!ctx) return;

  if (ctx.state !== "running") {
    void ctx.resume().catch(() => {});
  }

  const safeVol = Math.max(0.05, Math.min(1, volume));
  // Comfortable mid-register root: C3 (48) through B3 (59)
  const baseMidi = rootPc >= 7 ? 48 + rootPc - 12 : 48 + rootPc;
  const intervals = isMinor ? [0, 3, 7, 12] : [0, 4, 7, 12];

  const master = ctx.createGain();
  master.gain.setValueAtTime(safeVol * 0.22, ctx.currentTime);

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(1650, ctx.currentTime);
  filter.Q.setValueAtTime(0.7, ctx.currentTime);

  filter.connect(master);
  master.connect(ctx.destination);

  const startAt = ctx.currentTime + 0.015;
  intervals.forEach((semi, idx) => {
    const t = startAt + idx * 0.032;
    const freq = midiToFrequency(baseMidi + semi);
    const osc = ctx.createOscillator();
    const harm = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, t);
    harm.type = "sine";
    harm.frequency.setValueAtTime(freq * 2, t);

    const harmGain = ctx.createGain();
    harmGain.gain.setValueAtTime(0.14, t);

    const peak = idx === 0 ? 0.38 : 0.28;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peak, t + 0.018);
    env.gain.exponentialRampToValueAtTime(peak * 0.45, t + 0.28);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.92);

    osc.connect(env);
    harm.connect(harmGain);
    harmGain.connect(env);
    env.connect(filter);

    osc.start(t);
    harm.start(t);
    osc.stop(t + 0.98);
    harm.stop(t + 0.98);
  });

  window.setTimeout(() => {
    try {
      filter.disconnect();
      master.disconnect();
    } catch {
      // ignore cleanup errors
    }
  }, 1250);
}

/**
 * Lightweight looping silent `<audio>` bridge + MediaSession controller used ONLY
 * while Circle of Fifths Pocket Mode is running. Keeps mobile browser audio
 * active across the 2–6s silent think pause when the phone is in a pocket, and
 * lets Bluetooth headphone play/pause & next-track buttons control the session.
 */
export class PocketMediaKeepalive {
  private audioEl: HTMLAudioElement | null = null;
  private isActive = false;

  start(handlers: {
    subtitle: string;
    onPlay: () => void;
    onPause: () => void;
    onNext: () => void;
  }): void {
    if (typeof document === "undefined") return;
    this.isActive = true;

    if (!this.audioEl) {
      const el = document.createElement("audio");
      el.loop = true;
      el.preload = "auto";
      el.setAttribute("playsinline", "");
      el.setAttribute("webkit-playsinline", "");
      el.src = buildSilentWavDataUri();
      this.audioEl = el;
    }

    try {
      const promise = this.audioEl.play();
      if (promise && typeof promise.catch === "function") {
        void promise.catch(() => {
          // Ignore autoplay rejection if triggered outside user gesture
        });
      }
    } catch {
      // ignore
    }

    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      try {
        const ms = navigator.mediaSession;
        if (typeof MediaMetadata !== "undefined") {
          ms.metadata = new MediaMetadata({
            title: "Circle of Fifths · Pocket Mode",
            artist: "FretFlow",
            album: handlers.subtitle,
          });
        }
        ms.playbackState = "playing";
        ms.setActionHandler("play", () => handlers.onPlay());
        ms.setActionHandler("pause", () => handlers.onPause());
        ms.setActionHandler("stop", () => handlers.onPause());
        ms.setActionHandler("nexttrack", () => handlers.onNext());
      } catch {
        // MediaSession action unsupported on this platform
      }
    }
  }

  updateSubtitle(subtitle: string): void {
    if (!this.isActive) return;
    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      try {
        if (typeof MediaMetadata !== "undefined") {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: "Circle of Fifths · Pocket Mode",
            artist: "FretFlow",
            album: subtitle,
          });
        }
      } catch {
        // ignore
      }
    }
  }

  stop(): void {
    this.isActive = false;
    if (this.audioEl && !this.audioEl.paused) {
      try {
        this.audioEl.pause();
      } catch {
        // ignore
      }
    }
    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      try {
        const ms = navigator.mediaSession;
        ms.playbackState = "none";
        ms.setActionHandler("play", null);
        ms.setActionHandler("pause", null);
        ms.setActionHandler("stop", null);
        ms.setActionHandler("nexttrack", null);
      } catch {
        // ignore
      }
    }
  }
}
