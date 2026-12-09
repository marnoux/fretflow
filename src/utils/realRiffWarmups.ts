import type { PracticeGrooveStyle } from "../types/practice";
import type { PitchClass } from "../types/scalePlayer";

export interface WarmupPlaybackNote {
  /** MIDI note to audition (Drop A: A1=33, E2=40, A2=45, D3=50, G3=55) */
  midi: number;
  palmMute: boolean;
  /** Duration in 16th-note units (1 = 16th, 2 = 8th, 4 = quarter) */
  sixteenths: number;
}

export interface RealRiffWarmup {
  id: string;
  title: string;
  focusTag: string;
  description: string;
  defaultBpm: number;
  groove: PracticeGrooveStyle;
  /** Concise monospace Drop A TAB lines */
  tabLines: readonly string[];
  /** Playable 1-bar or 2-bar high-gain demo notes */
  demoNotes: readonly WarmupPlaybackNote[];
}

export const REAL_RIFF_WARMUPS: readonly RealRiffWarmup[] = [
  {
    id: "warmup-gallop-lock",
    title: "7th-String Phrygian Gallop",
    focusTag: "Palm Muting · Gallops",
    description:
      "Replaces chromatic spider drills with tight 8th+16th palm-muted low A gallops punctuated by dark Phrygian accents (1, 3, 6).",
    defaultBpm: 120,
    groove: "metal-gallop",
    tabLines: [
      "A1 | 0-00-1--0-00-3--0-00-1--0-6-5-3 |",
      "     PM..    PM..    PM..    PM      ",
    ],
    demoNotes: [
      { midi: 33, palmMute: true, sixteenths: 2 },
      { midi: 33, palmMute: true, sixteenths: 1 },
      { midi: 33, palmMute: true, sixteenths: 1 },
      { midi: 34, palmMute: false, sixteenths: 2 },
      { midi: 33, palmMute: true, sixteenths: 2 },
      { midi: 33, palmMute: true, sixteenths: 1 },
      { midi: 33, palmMute: true, sixteenths: 1 },
      { midi: 36, palmMute: false, sixteenths: 2 },
      { midi: 33, palmMute: true, sixteenths: 1 },
      { midi: 39, palmMute: false, sixteenths: 1 },
      { midi: 38, palmMute: false, sixteenths: 1 },
      { midi: 36, palmMute: false, sixteenths: 1 },
    ],
  },
  {
    id: "warmup-string-skip",
    title: "7th-to-5th Pedal String Skip",
    focusTag: "String Skipping · Alt Picking",
    description:
      "Alternates palm-muted low A (7th string) with soaring A Natural Minor melody notes on the 5th string — trains instant picking accuracy across the 6th string.",
    defaultBpm: 112,
    groove: "metal-double-kick",
    tabLines: [
      "A2 | --7---8---10---8---7---5---3---5- |",
      "A1 | 0---0---0----0---0---0---0---0--- |",
    ],
    demoNotes: [
      { midi: 33, palmMute: true, sixteenths: 2 },
      { midi: 52, palmMute: false, sixteenths: 2 },
      { midi: 33, palmMute: true, sixteenths: 2 },
      { midi: 53, palmMute: false, sixteenths: 2 },
      { midi: 33, palmMute: true, sixteenths: 2 },
      { midi: 55, palmMute: false, sixteenths: 2 },
      { midi: 33, palmMute: true, sixteenths: 2 },
      { midi: 53, palmMute: false, sixteenths: 2 },
      { midi: 33, palmMute: true, sixteenths: 2 },
      { midi: 52, palmMute: false, sixteenths: 2 },
      { midi: 33, palmMute: true, sixteenths: 2 },
      { midi: 50, palmMute: false, sixteenths: 2 },
      { midi: 33, palmMute: true, sixteenths: 2 },
      { midi: 48, palmMute: false, sixteenths: 2 },
      { midi: 33, palmMute: true, sixteenths: 2 },
      { midi: 50, palmMute: false, sixteenths: 2 },
    ],
  },
  {
    id: "warmup-3nps-pos5",
    title: "5th-Pos 3NPS Melodeath Climb",
    focusTag: "Alternate Picking · Pinky Strength",
    description:
      "Drills the exact 5-7-8 (strings 7-6-5) into 5-7-9 (string 4) A Natural Minor finger chunks in a musical ascending sequence.",
    defaultBpm: 108,
    groove: "metal-thrash",
    tabLines: [
      "D3 | ------------------5-7-9-7-5------ |",
      "A2 | ------------5-7-8-----------8-7-5 |",
      "E2 | ------5-7-8---------------------- |",
      "A1 | 5-7-8---------------------------- |",
    ],
    demoNotes: [
      { midi: 38, palmMute: true, sixteenths: 1 },
      { midi: 40, palmMute: true, sixteenths: 1 },
      { midi: 41, palmMute: true, sixteenths: 1 },
      { midi: 45, palmMute: false, sixteenths: 1 },
      { midi: 47, palmMute: false, sixteenths: 1 },
      { midi: 48, palmMute: false, sixteenths: 1 },
      { midi: 50, palmMute: false, sixteenths: 1 },
      { midi: 52, palmMute: false, sixteenths: 1 },
      { midi: 53, palmMute: false, sixteenths: 1 },
      { midi: 55, palmMute: false, sixteenths: 1 },
      { midi: 57, palmMute: false, sixteenths: 1 },
      { midi: 59, palmMute: false, sixteenths: 1 },
      { midi: 57, palmMute: false, sixteenths: 1 },
      { midi: 55, palmMute: false, sixteenths: 1 },
      { midi: 53, palmMute: false, sixteenths: 1 },
      { midi: 52, palmMute: false, sixteenths: 1 },
    ],
  },
  {
    id: "warmup-harmonic-pivot",
    title: "Harmonic Minor Gothic Pivot",
    focusTag: "Neoclassical · Stretch Control",
    description:
      "Single-string 5th-string pedal run hammering the iconic Harmonic Minor augmented 2nd leap (frets 8 ↔ 11 → 12).",
    defaultBpm: 110,
    groove: "metal-double-kick",
    tabLines: [
      "A2 | 0-12-11-12-0-8-7-8-0-11-12-8-7-5-3-2 |",
      "     PM         PM      PM                 ",
    ],
    demoNotes: [
      { midi: 45, palmMute: true, sixteenths: 1 },
      { midi: 57, palmMute: false, sixteenths: 1 },
      { midi: 56, palmMute: false, sixteenths: 1 },
      { midi: 57, palmMute: false, sixteenths: 1 },
      { midi: 45, palmMute: true, sixteenths: 1 },
      { midi: 53, palmMute: false, sixteenths: 1 },
      { midi: 52, palmMute: false, sixteenths: 1 },
      { midi: 53, palmMute: false, sixteenths: 1 },
      { midi: 45, palmMute: true, sixteenths: 1 },
      { midi: 56, palmMute: false, sixteenths: 1 },
      { midi: 57, palmMute: false, sixteenths: 1 },
      { midi: 53, palmMute: false, sixteenths: 1 },
      { midi: 52, palmMute: false, sixteenths: 1 },
      { midi: 50, palmMute: false, sixteenths: 1 },
      { midi: 48, palmMute: false, sixteenths: 1 },
      { midi: 47, palmMute: false, sixteenths: 1 },
    ],
  },
  {
    id: "warmup-breakdown-syncopation",
    title: "Syncopated Drop A Breakdown",
    focusTag: "Right-Hand Tightness · Muting",
    description:
      "Trains razor-tight left+right hand dead-stops between heavy low A1 chugs and dissonant tritone/b2 stabs (0 → 6 → 1 → 0).",
    defaultBpm: 98,
    groove: "metal-breakdown",
    tabLines: [
      "A1 | 0-0--0--6--0-0--1--0--0-0--6-1-0- |",
      "     PM.. PM    PM..    PM PM..        ",
    ],
    demoNotes: [
      { midi: 33, palmMute: true, sixteenths: 1 },
      { midi: 33, palmMute: true, sixteenths: 2 },
      { midi: 33, palmMute: true, sixteenths: 1 },
      { midi: 39, palmMute: false, sixteenths: 2 },
      { midi: 33, palmMute: true, sixteenths: 1 },
      { midi: 33, palmMute: true, sixteenths: 2 },
      { midi: 34, palmMute: false, sixteenths: 2 },
      { midi: 33, palmMute: true, sixteenths: 1 },
      { midi: 33, palmMute: true, sixteenths: 1 },
      { midi: 39, palmMute: false, sixteenths: 1 },
      { midi: 34, palmMute: false, sixteenths: 1 },
      { midi: 33, palmMute: true, sixteenths: 1 },
    ],
  },
] as const;

export type ConstraintActionKind =
  | {
      type: "apply-island";
      lowerStringIdx: number;
      startFret: number;
      scaleId?: string;
    }
  | {
      type: "launch-note-hunt";
      targetPc: PitchClass;
      noteLabel: string;
    }
  | {
      type: "load-groove";
      groove: PracticeGrooveStyle;
      bpm: number;
      minutes: number;
      enableBurst?: boolean;
    };

export interface CreativeConstraint {
  id: string;
  title: string;
  prompt: string;
  category: "Soloing" | "Riffing" | "Fretboard" | "Rhythm";
  durationMinutes: number;
  recommendedGroove: PracticeGrooveStyle;
  recommendedBpm: number;
  actionLabel: string;
  action: ConstraintActionKind;
}

export const CREATIVE_CONSTRAINTS: readonly CreativeConstraint[] = [
  {
    id: "con-2str-23",
    title: "2-String Island Solo",
    prompt: "Solo using ONLY the 2nd and 3rd strings (frets 5–9) for 3 minutes.",
    category: "Soloing",
    durationMinutes: 3,
    recommendedGroove: "metal-double-kick",
    recommendedBpm: 115,
    actionLabel: "Open Str 2–3 Island",
    action: {
      type: "apply-island",
      lowerStringIdx: 4, // G3 (3rd str) + B3 (2nd str) on 7-str Drop A
      startFret: 5,
      scaleId: "aeolian",
    },
  },
  {
    id: "con-hunt-f",
    title: "60-Second Note Hunt: F",
    prompt:
      "60-Second Note Hunt: find every F across all 7 strings before the clock hits zero.",
    category: "Fretboard",
    durationMinutes: 1,
    recommendedGroove: "rock-pocket",
    recommendedBpm: 100,
    actionLabel: "Launch 60s F Hunt",
    action: {
      type: "launch-note-hunt",
      targetPc: 5,
      noteLabel: "F",
    },
  },
  {
    id: "con-hunt-c",
    title: "60-Second Note Hunt: C",
    prompt:
      "60-Second Note Hunt: locate every C (the minor 3rd of A!) across all 7 strings.",
    category: "Fretboard",
    durationMinutes: 1,
    recommendedGroove: "rock-pocket",
    recommendedBpm: 100,
    actionLabel: "Launch 60s C Hunt",
    action: {
      type: "launch-note-hunt",
      targetPc: 0,
      noteLabel: "C",
    },
  },
  {
    id: "con-7th-drop",
    title: "Dramatic 7th-String Drop",
    prompt:
      "Start every solo phrase on strings 3–4, then end it with a massive octave drop onto the 7th string.",
    category: "Soloing",
    durationMinutes: 3,
    recommendedGroove: "metal-breakdown",
    recommendedBpm: 102,
    actionLabel: "Load Breakdown Groove",
    action: {
      type: "load-groove",
      groove: "metal-breakdown",
      bpm: 102,
      minutes: 3,
    },
  },
  {
    id: "con-half-sec-rest",
    title: "Mandatory Space & Breath",
    prompt:
      "Play 4-note bursts over Double-Kick, then force a full half-second of dead silence before your next phrase.",
    category: "Soloing",
    durationMinutes: 2,
    recommendedGroove: "metal-double-kick",
    recommendedBpm: 122,
    actionLabel: "Start 2m Groove",
    action: {
      type: "load-groove",
      groove: "metal-double-kick",
      bpm: 122,
      minutes: 2,
    },
  },
  {
    id: "con-evil-bucket-riff",
    title: "Evil Tension Only Riff",
    prompt:
      "Write a crushing 4-bar riff using ONLY open 0, fret 1 (♭2), fret 6 (tritone), and fret 7 (5th).",
    category: "Riffing",
    durationMinutes: 3,
    recommendedGroove: "metal-breakdown",
    recommendedBpm: 98,
    actionLabel: "Load Breakdown + 3m",
    action: {
      type: "load-groove",
      groove: "metal-breakdown",
      bpm: 98,
      minutes: 3,
    },
  },
  {
    id: "con-phrygian-island",
    title: "Low-End Phrygian Island",
    prompt:
      "Lock exclusively onto strings 7 & 6 (frets 0–4) in A Phrygian — make it sound massive with pure rhythm.",
    category: "Riffing",
    durationMinutes: 2,
    recommendedGroove: "metal-gallop",
    recommendedBpm: 124,
    actionLabel: "Open Str 7–6 Island",
    action: {
      type: "apply-island",
      lowerStringIdx: 0, // 7th + 6th strings
      startFret: 0,
      scaleId: "phrygian",
    },
  },
  {
    id: "con-burst-gallop",
    title: "Adrenaline Burst Gallop",
    prompt:
      "Run 2 bars of clean gallops at 115 BPM, then survive the +25 BPM Speed-Burst bar cleanly!",
    category: "Rhythm",
    durationMinutes: 2,
    recommendedGroove: "metal-gallop",
    recommendedBpm: 115,
    actionLabel: "Launch Burst Gallop",
    action: {
      type: "load-groove",
      groove: "metal-gallop",
      bpm: 115,
      minutes: 2,
      enableBurst: true,
    },
  },
] as const;

export function pickRandomConstraint(
  excludeId?: string,
): CreativeConstraint {
  const pool = excludeId
    ? CREATIVE_CONSTRAINTS.filter((c) => c.id !== excludeId)
    : CREATIVE_CONSTRAINTS;
  return pool[Math.floor(Math.random() * pool.length)] ?? CREATIVE_CONSTRAINTS[0];
}
