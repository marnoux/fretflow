import type { ScaleDegreeSemitone } from "../types/earTrainer";
import type { PitchClass } from "../types/scalePlayer";
import { getNoteNameForDegree } from "./earTrainerTheory";

export type MetalBucketId = "power" | "tension" | "melody" | "connectors";

export interface MetalBucketMeta {
  id: MetalBucketId;
  name: string;
  shortName: string;
  vibe: string;
  highGainBehavior: string;
  frets: readonly number[];
  color: string;
  badgeClass: string;
  borderClass: string;
  glowClass: string;
}

export interface MetalIntervalMeta {
  /** Fret number on an open tonic string (0 = open, 1..12 = m2..Octave) */
  fret: number;
  /** Semitone modulo 12 (12 maps to 0 with octaveOffset 1) */
  semitone: ScaleDegreeSemitone;
  octaveOffset: 0 | 1;
  degreeLabel: string;
  intervalName: string;
  shortName: string;
  bucketId: MetalBucketId;
  songRefs: readonly string[];
  highGainCue: string;
  resolutionHint: string;
}

export const METAL_BUCKETS: readonly MetalBucketMeta[] = [
  {
    id: "power",
    name: "Power Bucket",
    shortName: "Power",
    vibe: "Acoustically rock-solid & massive",
    highGainBehavior:
      "Stays razor-tight under heavy distortion — pure harmonic lock with zero mud.",
    frets: [5, 7, 12],
    color: "#f59e0b", // amber-500
    badgeClass: "border-amber-400/50 bg-amber-400/15 text-amber-200",
    borderClass: "border-amber-400/50",
    glowClass: "shadow-[0_0_18px_rgba(245,158,11,0.22)]",
  },
  {
    id: "tension",
    name: "Evil Tension Bucket",
    shortName: "Tension",
    vibe: "Clashing, unstable, dread",
    highGainBehavior:
      "Generates aggressive beating harmonics under gain with an urgent gravitational pull to resolve.",
    frets: [1, 6, 11],
    color: "#f43f5e", // rose-500
    badgeClass: "border-rose-400/50 bg-rose-500/15 text-rose-200",
    borderClass: "border-rose-400/50",
    glowClass: "shadow-[0_0_18px_rgba(244,63,94,0.24)]",
  },
  {
    id: "melody",
    name: "Melody Bucket",
    shortName: "Melody",
    vibe: "Emotional core & soaring twin-guitar harmonies",
    highGainBehavior:
      "Cuts through high-gain mixes for melancholic leads, dual-guitar 3rds, and epic choruses.",
    frets: [3, 4, 8, 9],
    color: "#10b981", // emerald-500
    badgeClass: "border-emerald-400/50 bg-emerald-500/15 text-emerald-200",
    borderClass: "border-emerald-400/50",
    glowClass: "shadow-[0_0_18px_rgba(16,185,129,0.22)]",
  },
  {
    id: "connectors",
    name: "Connectors",
    shortName: "Connectors",
    vibe: "Smooth stepping stones for grooving transitions",
    highGainBehavior:
      "Bridges chugs and melodic targets cleanly without breaking forward momentum.",
    frets: [2, 10],
    color: "#38bdf8", // sky-400
    badgeClass: "border-sky-400/50 bg-sky-500/15 text-sky-200",
    borderClass: "border-sky-400/50",
    glowClass: "shadow-[0_0_18px_rgba(56,189,248,0.2)]",
  },
] as const;

export const METAL_BUCKET_BY_ID: Readonly<Record<MetalBucketId, MetalBucketMeta>> =
  {
    power: METAL_BUCKETS[0],
    tension: METAL_BUCKETS[1],
    melody: METAL_BUCKETS[2],
    connectors: METAL_BUCKETS[3],
  };

export const METAL_INTERVALS_FRETS_1_TO_12: readonly MetalIntervalMeta[] = [
  {
    fret: 1,
    semitone: 1,
    octaveOffset: 0,
    degreeLabel: "♭2",
    intervalName: "Minor 2nd",
    shortName: "m2",
    bucketId: "tension",
    songRefs: ["Master of Puppets", "Raining Blood"],
    highGainCue: "Claustrophobic half-step grind right above the open chug",
    resolutionHint: "Pulls viciously down to 0 (Open A)",
  },
  {
    fret: 2,
    semitone: 2,
    octaveOffset: 0,
    degreeLabel: "2",
    intervalName: "Major 2nd",
    shortName: "M2",
    bucketId: "connectors",
    songRefs: ["Scale & groove transitions"],
    highGainCue: "Suspended, poised stepping stone into ♭3 or back to 0",
    resolutionHint: "Connects smoothly between 0 and 3",
  },
  {
    fret: 3,
    semitone: 3,
    octaveOffset: 0,
    degreeLabel: "♭3",
    intervalName: "Minor 3rd",
    shortName: "m3",
    bucketId: "melody",
    songRefs: ["Iron Man"],
    highGainCue: "Dark, heavy, unmistakable voice of metal minor riffs",
    resolutionHint: "Emotional anchor for Natural Minor & Pentatonic",
  },
  {
    fret: 4,
    semitone: 4,
    octaveOffset: 0,
    degreeLabel: "3",
    intervalName: "Major 3rd",
    shortName: "M3",
    bucketId: "melody",
    songRefs: ["Wasted Years"],
    highGainCue: "Triumphant twin-lead shimmer or exotic Phrygian Dominant snap",
    resolutionHint: "Creates exotic tension when paired with ♭2 (fret 1)",
  },
  {
    fret: 5,
    semitone: 5,
    octaveOffset: 0,
    degreeLabel: "4",
    intervalName: "Perfect 4th",
    shortName: "P4",
    bucketId: "power",
    songRefs: ["Smoke on the Water"],
    highGainCue: "Thick inverted power-chord punch that never turns muddy",
    resolutionHint: "Massive double-stop weight against the open root",
  },
  {
    fret: 6,
    semitone: 6,
    octaveOffset: 0,
    degreeLabel: "♭5",
    intervalName: "Tritone",
    shortName: "TT",
    bucketId: "tension",
    songRefs: ["Black Sabbath", "Enter Sandman"],
    highGainCue: "The devil's interval — dissonant, ominous, instant doom",
    resolutionHint: "Slams down to 5 or climbs darkly into 7",
  },
  {
    fret: 7,
    semitone: 7,
    octaveOffset: 0,
    degreeLabel: "5",
    intervalName: "Perfect 5th",
    shortName: "P5",
    bucketId: "power",
    songRefs: ["The Trooper"],
    highGainCue: "Ultimate high-gain foundation — pure power-chord authority",
    resolutionHint: "Zero clash; anchors gallops and pedal riffs",
  },
  {
    fret: 8,
    semitone: 8,
    octaveOffset: 0,
    degreeLabel: "♭6",
    intervalName: "Minor 6th",
    shortName: "m6",
    bucketId: "melody",
    songRefs: ["Fade to Black"],
    highGainCue: "Tragic, epic melodeath gravity — soaring heartbreak over A",
    resolutionHint: "Aches downward half a step into 7 (Perfect 5th)",
  },
  {
    fret: 9,
    semitone: 9,
    octaveOffset: 0,
    degreeLabel: "6",
    intervalName: "Major 6th",
    shortName: "M6",
    bucketId: "melody",
    songRefs: ["Dorian & classic rock leads"],
    highGainCue: "Brighter heroic lift inside minor grooves and twin leads",
    resolutionHint: "Lifts naturally toward ♭7 (10) or Octave (12)",
  },
  {
    fret: 10,
    semitone: 10,
    octaveOffset: 0,
    degreeLabel: "♭7",
    intervalName: "Minor 7th",
    shortName: "m7",
    bucketId: "connectors",
    songRefs: ["Groove & blues turnarounds"],
    highGainCue: "Swaggering whole-step lead-in that keeps breakdowns grooving",
    resolutionHint: "Walks cleanly into 12 (Octave) or back to 8/7",
  },
  {
    fret: 11,
    semitone: 11,
    octaveOffset: 0,
    degreeLabel: "7",
    intervalName: "Major 7th",
    shortName: "M7",
    bucketId: "tension",
    songRefs: ["Powerslave"],
    highGainCue: "Sharp gothic/neoclassical razor edge — Harmonic Minor signature",
    resolutionHint: "Magnetically snaps up 1 fret to 12 (Octave A)",
  },
  {
    fret: 12,
    semitone: 0,
    octaveOffset: 1,
    degreeLabel: "8ve",
    intervalName: "Octave",
    shortName: "Oct",
    bucketId: "power",
    songRefs: ["Immigrant Song"],
    highGainCue: "Massive screaming high-register lock — pure cutting weight",
    resolutionHint: "Home an octave up — identical to open A",
  },
] as const;

export const METAL_INTERVAL_BY_FRET: Readonly<Record<number, MetalIntervalMeta>> =
  Object.fromEntries(METAL_INTERVALS_FRETS_1_TO_12.map((m) => [m.fret, m]));

export function getMetalIntervalBySemitone(
  semitone: ScaleDegreeSemitone,
): MetalIntervalMeta {
  if (semitone === 0) {
    return METAL_INTERVAL_BY_FRET[12];
  }
  return METAL_INTERVAL_BY_FRET[semitone] ?? METAL_INTERVAL_BY_FRET[7];
}

export interface RiffRouletteStep {
  bucketId: MetalBucketId;
  interval: MetalIntervalMeta;
  noteName: string;
}

export interface RiffRouletteChallenge {
  id: string;
  rootPc: PitchClass;
  steps: RiffRouletteStep[];
  /** Quick single-string Drop A pedal-point TAB string */
  tabLine: string;
  /** Playable rhythm pattern: alternating Open A palm-muted chugs + target frets */
  playbackEvents: {
    fret: number;
    palmMute: boolean;
    stepIndex: number | null; // index into `steps`, or null for Open A chug
  }[];
  /** Suggested flavor cue based on the rolled intervals */
  flavorHint: string;
}

function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)] ?? items[0];
}

/**
 * Generates a Mood-Switch Riff Roulette challenge pulling 1 note from each
 * emotional bucket (Power, Evil Tension, Melody — plus optional Connector)
 * anchored to a palm-muted open tonic chug.
 */
export function generateRiffRouletteChallenge(params: {
  rootPc: PitchClass;
  includeConnector?: boolean;
  shuffleBuckets?: boolean;
}): RiffRouletteChallenge {
  const { rootPc, includeConnector = false, shuffleBuckets = false } = params;

  const bucketOrder: MetalBucketId[] = includeConnector
    ? ["power", "tension", "melody", "connectors"]
    : ["power", "tension", "melody"];

  if (shuffleBuckets) {
    for (let i = bucketOrder.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = bucketOrder[i];
      bucketOrder[i] = bucketOrder[j];
      bucketOrder[j] = tmp;
    }
  }

  const steps: RiffRouletteStep[] = bucketOrder.map((bucketId) => {
    const bucket = METAL_BUCKET_BY_ID[bucketId];
    const fret = pickRandom(bucket.frets);
    const interval = METAL_INTERVAL_BY_FRET[fret];
    const noteName = getNoteNameForDegree(rootPc, interval.semitone);
    return {
      bucketId,
      interval,
      noteName,
    };
  });

  // Build pedal-point metal riff sequence: 0-0-[step0] - 0-0-[step1] - 0-[step2] (- 0-[step3]) - 0!
  const playbackEvents: RiffRouletteChallenge["playbackEvents"] = [];
  const tabTokens: string[] = [];

  steps.forEach((step, idx) => {
    if (idx === 0) {
      playbackEvents.push(
        { fret: 0, palmMute: true, stepIndex: null },
        { fret: 0, palmMute: true, stepIndex: null },
      );
      tabTokens.push("0", "0");
    } else {
      playbackEvents.push({ fret: 0, palmMute: true, stepIndex: null });
      tabTokens.push("0");
    }
    playbackEvents.push({
      fret: step.interval.fret,
      palmMute: false,
      stepIndex: idx,
    });
    tabTokens.push(String(step.interval.fret));
  });

  // Resolving palm-muted open slam at the end of the bar
  playbackEvents.push({ fret: 0, palmMute: true, stepIndex: null });
  tabTokens.push("0");

  const frets = steps.map((s) => s.interval.fret);
  let flavorHint = "Heavy modal contrast — lock the open chugs tight!";
  if (frets.includes(1) && frets.includes(4)) {
    flavorHint = "Phrygian Dominant venom (♭2 + M3) — razor exotic attack!";
  } else if (frets.includes(1)) {
    flavorHint = "Crushing Phrygian dread (♭2) — slam back onto open 0!";
  } else if (frets.includes(6)) {
    flavorHint = "Doom / Deathcore tritone bite (♭5) — let fret 6 snarl!";
  } else if (frets.includes(11)) {
    flavorHint = "Gothic Harmonic Minor snap (M7) — bend fret 11 into 12!";
  }

  return {
    id: `roulette_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    rootPc,
    steps,
    tabLine: tabTokens.join("-"),
    playbackEvents,
    flavorHint,
  };
}
