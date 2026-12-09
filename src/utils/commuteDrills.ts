import { midiToFrequency } from "./tunings";
import { createAudioContext } from "./audioSynth";
import { unlockAudioContext } from "./iosAudioSession";
import { triggerHighGainNote } from "./metalAudioDsp";
import type { VoiceClipId } from "./voiceCoach";

/* ============================================================================
 * 1. ACTIVE INTERVAL HUNTER (External Metal Playlist Missions)
 * ========================================================================== */

export interface IntervalHuntTarget {
  id: string;
  label: string;
  semitone: number; // 1..12 relative to root A
  goalCount: number;
  bucketLabel: string;
  bucketColorClass: string;
  cue: string;
  songRef: string;
}

export interface IntervalHuntMission {
  id: string;
  title: string;
  subtitle: string;
  targets: readonly IntervalHuntTarget[];
}

export const INTERVAL_HUNT_MISSIONS: readonly IntervalHuntMission[] = [
  {
    id: "tritone-m6-classic",
    title: "Tritones & Soaring 6ths",
    subtitle: "Spot 3 tritones and 2 minor sixth harmonies during your next track",
    targets: [
      {
        id: "tritone",
        label: "Tritone (Fret 6)",
        semitone: 6,
        goalCount: 3,
        bucketLabel: "Evil Tension",
        bucketColorClass: "border-rose-400/50 bg-rose-500/15 text-rose-200",
        cue: "Unstable devil's clash — pure doom/breakdown dread",
        songRef: "Black Sabbath · Enter Sandman",
      },
      {
        id: "minor-6th",
        label: "Minor 6th (Fret 8)",
        semitone: 8,
        goalCount: 2,
        bucketLabel: "Melody",
        bucketColorClass: "border-sky-400/50 bg-sky-500/15 text-sky-200",
        cue: "Epic melancholic swell pulling down to the 5th",
        songRef: "Fade to Black · In Flames",
      },
    ],
  },
  {
    id: "phrygian-crush-radar",
    title: "Phrygian Chug Radar",
    subtitle: "Catch 4 half-step ♭2 crushes & 2 low octave drops",
    targets: [
      {
        id: "minor-2nd",
        label: "Minor 2nd ♭2 (Fret 1)",
        semitone: 1,
        goalCount: 4,
        bucketLabel: "Evil Tension",
        bucketColorClass: "border-rose-400/50 bg-rose-500/15 text-rose-200",
        cue: "Razor-sharp 1-fret slam back into open root",
        songRef: "Master of Puppets · Raining Blood",
      },
      {
        id: "octave-drop",
        label: "Octave Drop (Fret 12 ↔ 0)",
        semitone: 12,
        goalCount: 2,
        bucketLabel: "Power",
        bucketColorClass: "border-amber-400/50 bg-amber-500/15 text-amber-200",
        cue: "Massive register drop locking tight under distortion",
        songRef: "Immigrant Song · Drop A Slams",
      },
    ],
  },
  {
    id: "melodeath-twin-leads",
    title: "Twin-Guitar Harmony Hunt",
    subtitle: "Spot 3 minor 3rd hooks, 2 major 3rd lifts & 2 minor 6ths",
    targets: [
      {
        id: "minor-3rd",
        label: "Minor 3rd (Fret 3)",
        semitone: 3,
        goalCount: 3,
        bucketLabel: "Melody",
        bucketColorClass: "border-sky-400/50 bg-sky-500/15 text-sky-200",
        cue: "Dark heavy metal emotional core",
        songRef: "Iron Man · Gothenburg Melodeath",
      },
      {
        id: "major-3rd",
        label: "Major 3rd (Fret 4)",
        semitone: 4,
        goalCount: 2,
        bucketLabel: "Melody",
        bucketColorClass: "border-sky-400/50 bg-sky-500/15 text-sky-200",
        cue: "Bright heroic twin-guitar lift or Phrygian Dominant hook",
        songRef: "Wasted Years · Iron Maiden",
      },
      {
        id: "minor-6th-twin",
        label: "Minor 6th (Fret 8)",
        semitone: 8,
        goalCount: 2,
        bucketLabel: "Melody",
        bucketColorClass: "border-sky-400/50 bg-sky-500/15 text-sky-200",
        cue: "Soaring tragic chord change (i → ♭VI)",
        songRef: "Fade to Black · Trivium",
      },
    ],
  },
  {
    id: "neoclassical-power",
    title: "Gothic & Power Riff Sweep",
    subtitle: "Spot 3 Perfect 5th riffs, 2 Perfect 4th chugs & 2 Major 7th pulls",
    targets: [
      {
        id: "perfect-5th",
        label: "Perfect 5th (Fret 7)",
        semitone: 7,
        goalCount: 3,
        bucketLabel: "Power",
        bucketColorClass: "border-amber-400/50 bg-amber-500/15 text-amber-200",
        cue: "Rock-solid power chord backbone",
        songRef: "The Trooper",
      },
      {
        id: "perfect-4th",
        label: "Perfect 4th (Fret 5)",
        semitone: 5,
        goalCount: 2,
        bucketLabel: "Power",
        bucketColorClass: "border-amber-400/50 bg-amber-500/15 text-amber-200",
        cue: "Thick inverted power-chord stomp",
        songRef: "Smoke on the Water",
      },
      {
        id: "major-7th",
        label: "Major 7th (Fret 11)",
        semitone: 11,
        goalCount: 2,
        bucketLabel: "Evil Tension",
        bucketColorClass: "border-rose-400/50 bg-rose-500/15 text-rose-200",
        cue: "Gothic Harmonic Minor pull up a half-step into root",
        songRef: "Powerslave · Neoclassical",
      },
    ],
  },
] as const;

export function computeMissionProgress(
  mission: IntervalHuntMission,
  tallies: Record<string, number>,
): { completedTargets: number; totalTargets: number; isComplete: boolean; pct: number } {
  let done = 0;
  let totalGoal = 0;
  let totalCapped = 0;
  for (const t of mission.targets) {
    const count = Math.max(0, tallies[t.id] ?? 0);
    if (count >= t.goalCount) done += 1;
    totalGoal += t.goalCount;
    totalCapped += Math.min(t.goalCount, count);
  }
  const pct = totalGoal > 0 ? Math.round((totalCapped / totalGoal) * 100) : 0;
  return {
    completedTargets: done,
    totalTargets: mission.targets.length,
    isComplete: done === mission.targets.length && mission.targets.length > 0,
    pct,
  };
}

/* ============================================================================
 * 2. CLOSED-EYE 7-STRING AUDIO VISUALIZATION SPRINTS
 * ========================================================================== */

export interface VizCue {
  id: string;
  promptSpeech: string;
  answerSpeech: string;
  /** Pre-generated Kokoro voice clip IDs for the prompt (1 clip or 2-beat stitched) */
  promptClipIds: readonly VoiceClipId[];
  /** Optional breath pause between stitched prompt clips in ms */
  promptGapMs?: number;
  /** Pre-generated Kokoro voice clip IDs for the answer */
  answerClipIds: readonly VoiceClipId[];
  displayPrompt: string;
  displayAnswer: string;
  /** MIDI notes played sequentially as confirmation after visualization pause */
  confirmMidis: readonly number[];
}

export interface ClosedEyeSprint {
  id: string;
  title: string;
  subtitle: string;
  durationSec: number;
  mode: "scripted" | "random-7str";
  cues: readonly VizCue[];
}

// Drop A 7-string open MIDIs: 7th=A1(33), 6th=E2(40), 5th=A2(45), 4th=D3(50), 3rd=G3(55), 2nd=B3(59), 1st=E4(64)
const DROP_A_STRINGS: readonly {
  guitarNumber: number;
  name: string;
  spokenName: string;
  openMidi: number;
}[] = [
  { guitarNumber: 7, name: "7th (Low A)", spokenName: "7th string, Low A", openMidi: 33 },
  { guitarNumber: 6, name: "6th (E)", spokenName: "6th string, E", openMidi: 40 },
  { guitarNumber: 5, name: "5th (A)", spokenName: "5th string, A", openMidi: 45 },
  { guitarNumber: 4, name: "4th (D)", spokenName: "4th string, D", openMidi: 50 },
  { guitarNumber: 3, name: "3rd (G)", spokenName: "3rd string, G", openMidi: 55 },
  { guitarNumber: 2, name: "2nd (B)", spokenName: "2nd string, B", openMidi: 59 },
  { guitarNumber: 1, name: "1st (High E)", spokenName: "1st string, High E", openMidi: 64 },
];

const SPOKEN_NOTE_NAMES = [
  "C",
  "C sharp",
  "D",
  "E flat",
  "E",
  "F",
  "F sharp",
  "G",
  "A flat",
  "A",
  "B flat",
  "B",
] as const;

const DISPLAY_NOTE_NAMES = [
  "C",
  "C♯",
  "D",
  "E♭",
  "E",
  "F",
  "F♯",
  "G",
  "A♭",
  "A",
  "B♭",
  "B",
] as const;

export const CLOSED_EYE_SPRINTS: readonly ClosedEyeSprint[] = [
  {
    id: "root-a-anchors",
    title: "7-String Root A Anchor Sweep",
    subtitle: "Picture every A across all 7 Drop A strings & octave shortcuts",
    durationSec: 120,
    mode: "scripted",
    cues: [
      {
        id: "a-str-7",
        promptSpeech: "Close your eyes. Picture the 7th string, Low A. Where are your A roots?",
        answerSpeech: "Open fret zero and the double dot on fret 12.",
        promptClipIds: ["viz-a-str-7-prompt"],
        answerClipIds: ["viz-a-str-7-answer"],
        displayPrompt: "7th String (Low A) — Picture your A anchors",
        displayAnswer: "Frets 0 & 12 (Open & double-dot)",
        confirmMidis: [33, 45],
      },
      {
        id: "a-str-6",
        promptSpeech: "Jump to the 6th string, E. Picture the A root inlay dot.",
        answerSpeech: "Fret 5, and fret 17 an octave up.",
        promptClipIds: ["viz-a-str-6-prompt"],
        answerClipIds: ["viz-a-str-6-answer"],
        displayPrompt: "6th String (E) — Picture your A anchors",
        displayAnswer: "Frets 5 & 17",
        confirmMidis: [45, 57],
      },
      {
        id: "a-str-5",
        promptSpeech: "Now picture the 5th string mirror of your 7th string. Where is A?",
        answerSpeech: "Exact mirror: open fret zero and fret 12. Zero fret shift from string 7.",
        promptClipIds: ["viz-a-str-5-prompt"],
        answerClipIds: ["viz-a-str-5-answer"],
        displayPrompt: "5th String (A) — Mirror of 7th string",
        displayAnswer: "Frets 0 & 12 (+2 strings, +0 frets!)",
        confirmMidis: [45, 57],
      },
      {
        id: "a-str-4",
        promptSpeech: "Move to the 4th string, D. Add 2 frets from string 6 fret 5.",
        answerSpeech: "Fret 7, and fret 19.",
        promptClipIds: ["viz-a-str-4-prompt"],
        answerClipIds: ["viz-a-str-4-answer"],
        displayPrompt: "4th String (D) — +2 strings, +2 frets from 6th str",
        displayAnswer: "Frets 7 & 19",
        confirmMidis: [57],
      },
      {
        id: "a-str-3",
        promptSpeech: "Picture the 3rd string, G. Add 2 frets from the open 5th string.",
        answerSpeech: "Fret 2, and fret 14.",
        promptClipIds: ["viz-a-str-3-prompt"],
        answerClipIds: ["viz-a-str-3-answer"],
        displayPrompt: "3rd String (G) — +2 strings, +2 frets from 5th str",
        displayAnswer: "Frets 2 & 14",
        confirmMidis: [57, 69],
      },
      {
        id: "a-str-2",
        promptSpeech: "Watch the B-string bump! From 4th string fret 7, add 3 frets onto the 2nd string.",
        answerSpeech: "Fret 10 on the B string, and fret 22.",
        promptClipIds: ["viz-a-str-2-prompt"],
        answerClipIds: ["viz-a-str-2-answer"],
        displayPrompt: "2nd String (B) — B-String Bump (+3 frets!)",
        displayAnswer: "Frets 10 & 22",
        confirmMidis: [69],
      },
      {
        id: "a-str-1",
        promptSpeech: "Finish on the 1st string, High E. Same frets as the 6th string.",
        answerSpeech: "Fret 5, and fret 17. Full 7-string A map locked in!",
        promptClipIds: ["viz-a-str-1-prompt"],
        answerClipIds: ["viz-a-str-1-answer"],
        displayPrompt: "1st String (High E) — Matches 6th string",
        displayAnswer: "Frets 5 & 17",
        confirmMidis: [69],
      },
    ],
  },
  {
    id: "pos-5-chunks",
    title: "5th-Pos A Minor Chunk Walk",
    subtitle: "Visualize identical 3NPS shapes + the B-string bump eyes closed",
    durationSec: 120,
    mode: "scripted",
    cues: [
      {
        id: "chunk-765",
        promptSpeech: "Picture A Natural Minor in 5th position on strings 7, 6, and 5. What finger shape repeats three times?",
        answerSpeech: "5, 7, 8 — index, ring, pinky. Identical on strings 7, 6, and 5.",
        promptClipIds: ["viz-chunk-765-prompt"],
        answerClipIds: ["viz-chunk-765-answer"],
        displayPrompt: "Strings 7, 6 & 5 — Repeating chunk shape",
        displayAnswer: "Frets 5–7–8 (Fingers 1–3–4)",
        confirmMidis: [45 + 5, 45 + 7, 45 + 8],
      },
      {
        id: "chunk-43",
        promptSpeech: "Cross to strings 4 and 3, D and G. Feel the wide whole-step stretch.",
        answerSpeech: "5, 7, 9 — wide 1, 2, 4 stretch on both strings 4 and 3.",
        promptClipIds: ["viz-chunk-43-prompt"],
        answerClipIds: ["viz-chunk-43-answer"],
        displayPrompt: "Strings 4 & 3 (D & G) — Wide stretch chunk",
        displayAnswer: "Frets 5–7–9 (Wide 1–2–4)",
        confirmMidis: [50 + 5, 50 + 7, 50 + 9],
      },
      {
        id: "chunk-2-bump",
        promptSpeech: "Hit the B-string bump! Shift your whole index finger up 1 fret onto the 2nd string.",
        answerSpeech: "6, 8, 10 — same wide 1, 2, 4 shape shifted up one fret.",
        promptClipIds: ["viz-chunk-2-bump-prompt"],
        answerClipIds: ["viz-chunk-2-bump-answer"],
        displayPrompt: "String 2 (B) — B-String Bump (+1 fret shift!)",
        displayAnswer: "Frets 6–8–10 (Wide 1–2–4)",
        confirmMidis: [59 + 6, 59 + 8, 59 + 10],
      },
      {
        id: "chunk-1-high",
        promptSpeech: "Top it off on the 1st string, High E, landing cleanly on the high D.",
        answerSpeech: "7, 8, 10 — half-whole 1, 2, 4 shape. Notice frets 5, 7, 8, 10 hit every inlay dot except 9.",
        promptClipIds: ["viz-chunk-1-high-prompt"],
        answerClipIds: ["viz-chunk-1-high-answer"],
        displayPrompt: "String 1 (High E) — Final shape",
        displayAnswer: "Frets 7–8–10 (Fingers 1–2–4)",
        confirmMidis: [64 + 7, 64 + 8, 64 + 10],
      },
    ],
  },
  {
    id: "random-7str-hunt",
    title: "Random 7-String Note Mental Hunt",
    subtitle: "Rapid-fire mental note identification across strings 7–1",
    durationSec: 120,
    mode: "random-7str",
    cues: [],
  },
  {
    id: "phrygian-barre-map",
    title: "Drop A Barre & Phrygian Map",
    subtitle: "Picture 1-finger barres (0-8-10-7, 0-1-3-1, 0-6-1-0) on strings 7–6–5",
    durationSec: 120,
    mode: "scripted",
    cues: [
      {
        id: "barre-epic",
        promptSpeech: "Picture your index finger barring strings 7, 6, and 5 for Epic Minor: open, 8, 10, 7. What power chords are those?",
        answerSpeech: "A 5, F 5, G 5, E 5. Notice 8 and 10 sit right around the 9th fret dot.",
        promptClipIds: ["viz-barre-epic-prompt"],
        answerClipIds: ["viz-barre-epic-answer"],
        displayPrompt: "Epic Minor 1-Finger Barre: 0 → 8 → 10 → 7",
        displayAnswer: "A5 → F5 → G5 → E5 (Strings 7–6–5)",
        confirmMidis: [33, 41, 43, 40],
      },
      {
        id: "barre-phrygian",
        promptSpeech: "Picture Crushing Phrygian across strings 7, 6, 5: zero, one, three, one. Feel the half-step crush.",
        answerSpeech: "A 5, B flat 5, C 5, back to B flat 5.",
        promptClipIds: ["viz-barre-phrygian-prompt"],
        answerClipIds: ["viz-barre-phrygian-answer"],
        displayPrompt: "Crushing Phrygian Barre: 0 → 1 → 3 → 1",
        displayAnswer: "A5 → B♭5 → C5 → B♭5",
        confirmMidis: [33, 34, 36, 34],
      },
      {
        id: "barre-breakdown",
        promptSpeech: "Picture Dissonant Breakdown: zero, six, one, zero. Which evil interval lives at fret 6?",
        answerSpeech: "E flat 5 — the tritone! Slamming from fret 6 down to fret 1 B flat, then open A.",
        promptClipIds: ["viz-barre-breakdown-prompt"],
        answerClipIds: ["viz-barre-breakdown-answer"],
        displayPrompt: "Dissonant Breakdown Barre: 0 → 6 → 1 → 0",
        displayAnswer: "A5 → E♭5 (Tritone!) → B♭5 → A5",
        confirmMidis: [33, 39, 34, 33],
      },
    ],
  },
] as const;

export function generateRandomDropAVizCue(): VizCue {
  const str =
    DROP_A_STRINGS[Math.floor(Math.random() * DROP_A_STRINGS.length)] ??
    DROP_A_STRINGS[0];
  const fret = Math.floor(Math.random() * 13); // 0..12
  const midi = str.openMidi + fret;
  const pc = ((midi % 12) + 12) % 12;
  const displayName = DISPLAY_NOTE_NAMES[pc];
  const spokenName = SPOKEN_NOTE_NAMES[pc];
  const fretSpoken = fret === 0 ? "open string" : `fret ${fret}`;
  return {
    id: `rand-${str.guitarNumber}-${fret}-${Date.now().toString(36)}`,
    promptSpeech: `${str.spokenName}. ${fretSpoken}. What note is that?`,
    answerSpeech: `That's ${spokenName}.`,
    promptClipIds: [
      `viz-rand-str-${str.guitarNumber}` as VoiceClipId,
      `viz-rand-fret-${fret}` as VoiceClipId,
    ],
    promptGapMs: 280,
    answerClipIds: [`viz-rand-note-${pc}` as VoiceClipId],
    displayPrompt: `${str.name} · ${fret === 0 ? "Open (0)" : `Fret ${fret}`}`,
    displayAnswer: `Note: ${displayName}`,
    confirmMidis: [midi],
  };
}

export function getSprintVoiceClipIds(sprint: ClosedEyeSprint): VoiceClipId[] {
  if (sprint.mode === "random-7str") {
    const ids: VoiceClipId[] = [];
    for (let s = 1; s <= 7; s += 1) {
      ids.push(`viz-rand-str-${s}` as VoiceClipId);
    }
    for (let f = 0; f <= 12; f += 1) {
      ids.push(`viz-rand-fret-${f}` as VoiceClipId);
    }
    for (let pc = 0; pc < 12; pc += 1) {
      ids.push(`viz-rand-note-${pc}` as VoiceClipId);
    }
    return ids;
  }

  const ids: VoiceClipId[] = [];
  for (const cue of sprint.cues) {
    ids.push(...cue.promptClipIds, ...cue.answerClipIds);
  }
  return ids;
}

/* ============================================================================
 * 3. SCREEN-TAP PICKING-HAND RHYTHM PAD
 * ========================================================================== */

export interface RhythmPadPattern {
  id: string;
  name: string;
  shortLabel: string;
  description: string;
  defaultBpm: number;
  /** Beat positions within a 4-beat bar (0 <= pos < 4) where the picking hand strikes */
  targetBeats: readonly number[];
  /** Visual labels for each slot */
  countNotation: string;
}

export const RHYTHM_PAD_PATTERNS: readonly RhythmPadPattern[] = [
  {
    id: "gallop",
    name: "Metal Gallop",
    shortLabel: "Gallop",
    description: "Classic 8th + two 16ths gallop picking (Iron Maiden / Thrash)",
    defaultBpm: 112,
    targetBeats: [0, 0.5, 0.75, 1, 1.5, 1.75, 2, 2.5, 2.75, 3, 3.5, 3.75],
    countNotation: "1 · & a | 2 · & a | 3 · & a | 4 · & a",
  },
  {
    id: "triplets",
    name: "Triplet Shred",
    shortLabel: "Triplets",
    description: "Driving 3-notes-per-beat alternate-picking triplet pulse",
    defaultBpm: 92,
    targetBeats: [
      0,
      1 / 3,
      2 / 3,
      1,
      4 / 3,
      5 / 3,
      2,
      7 / 3,
      8 / 3,
      3,
      10 / 3,
      11 / 3,
    ],
    countNotation: "1-ti-ta | 2-ti-ta | 3-ti-ta | 4-ti-ta",
  },
  {
    id: "breakdown",
    name: "Syncopated Breakdown",
    shortLabel: "Breakdown",
    description: "Heavy half-time Djent / Metalcore stop-start chug accents",
    defaultBpm: 108,
    targetBeats: [0, 0.5, 1.25, 1.75, 2.5, 3.0, 3.5],
    countNotation: "1 · & · | · e · a | · & 4 &",
  },
  {
    id: "sixteenths",
    name: "16th-Note Alt-Pick",
    shortLabel: "16ths",
    description: "Relentless tremolo / double-kick 16th-note right-hand stamina",
    defaultBpm: 88,
    targetBeats: [
      0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5,
      3.75,
    ],
    countNotation: "1 e & a | 2 e & a | 3 e & a | 4 e & a",
  },
] as const;

export type RhythmTapGrade = "locked" | "tight" | "early" | "late";

export interface RhythmTapEvaluation {
  offsetMs: number; // negative = early, positive = late
  absOffsetMs: number;
  grade: RhythmTapGrade;
  nearestTargetIdx: number;
}

/**
 * Evaluates a tap occurring at `tapBeatInBar` (0 <= x < 4) against the pattern's
 * expected strike positions, wrapping cleanly across the barline (3.98 -> 0.00 = -0.02 beats).
 */
export function evaluateRhythmTapOffset(
  tapBeatInBar: number,
  targetBeats: readonly number[],
  beatDurationMs: number,
): RhythmTapEvaluation {
  const normTap = ((tapBeatInBar % 4) + 4) % 4;
  let bestDeltaBeats = Infinity;
  let nearestTargetIdx = 0;

  for (let i = 0; i < targetBeats.length; i += 1) {
    let diff = normTap - targetBeats[i];
    // Wrap shortest circular distance across 4-beat barline
    if (diff > 2) diff -= 4;
    if (diff < -2) diff += 4;
    if (Math.abs(diff) < Math.abs(bestDeltaBeats)) {
      bestDeltaBeats = diff;
      nearestTargetIdx = i;
    }
  }

  const offsetMs = Math.round(bestDeltaBeats * beatDurationMs);
  const absOffsetMs = Math.abs(offsetMs);
  let grade: RhythmTapGrade;
  if (absOffsetMs <= 28) {
    grade = "locked";
  } else if (absOffsetMs <= 58) {
    grade = "tight";
  } else if (offsetMs < 0) {
    grade = "early";
  } else {
    grade = "late";
  }

  return { offsetMs, absOffsetMs, grade, nearestTargetIdx };
}

/* ============================================================================
 * 4. 3NPS FINGER-SHAPE TAPPER (Pinky Independence Drill)
 * ========================================================================== */

export type FingerNumber = 1 | 2 | 3 | 4;
export type FingerDrillDirection = "asc" | "desc" | "up-down";

export interface FingerShapeDrill {
  id: string;
  name: string;
  shortLabel: string;
  fretShapeLabel: string;
  fingerPatternLabel: string;
  description: string;
  /** Physical fingers pressed in ascending order */
  fingers: readonly FingerNumber[];
  /** Corresponding 5th-position frets for audio pitch & visual reference */
  frets: readonly number[];
  /** True for wide 5-7-9 stretch where middle finger shifts up a fret */
  isWideStretch: boolean;
}

export const FINGER_SHAPE_DRILLS: readonly FingerShapeDrill[] = [
  {
    id: "shape-134",
    name: "1–3–4 (W–H)",
    shortLabel: "1–3–4",
    fretShapeLabel: "5–7–8",
    fingerPatternLabel: "Index · Ring · Pinky",
    description: "A Natural Minor strings 7–6–5 chunk — locks ring-to-pinky half step",
    fingers: [1, 3, 4],
    frets: [5, 7, 8],
    isWideStretch: false,
  },
  {
    id: "shape-124",
    name: "1–2–4 (H–W)",
    shortLabel: "1–2–4",
    fretShapeLabel: "5–6–8",
    fingerPatternLabel: "Index · Middle · Pinky",
    description: "Phrygian & High-E shape — trains independent pinky whole-step reach",
    fingers: [1, 2, 4],
    frets: [5, 6, 8],
    isWideStretch: false,
  },
  {
    id: "shape-124-wide",
    name: "Wide 1–2–4 (W–W)",
    shortLabel: "Wide 1–2–4",
    fretShapeLabel: "5–7–9",
    fingerPatternLabel: "Index · Middle (stretch) · Pinky",
    description: "Strings 4–3–2 stretch chunk — builds wide pinky reach without collapsing",
    fingers: [1, 2, 4],
    frets: [5, 7, 9],
    isWideStretch: true,
  },
] as const;

export interface FingerTapStep {
  finger: FingerNumber;
  fret: number;
  midi: number;
  isPinky: boolean;
}

export function buildFingerTapSequence(
  drill: FingerShapeDrill,
  direction: FingerDrillDirection,
  baseOpenMidi = 45, // 5th string A2
): FingerTapStep[] {
  const asc: FingerTapStep[] = drill.fingers.map((finger, idx) => {
    const fret = drill.frets[idx] ?? 5;
    return {
      finger,
      fret,
      midi: baseOpenMidi + fret,
      isPinky: finger === 4,
    };
  });

  if (direction === "asc") {
    return asc;
  }
  if (direction === "desc") {
    return [...asc].reverse();
  }
  // up-down: 1-3-4-4-3-1 (classic guitar alternate-picking string turnaround)
  return [...asc, ...[...asc].reverse()];
}

/* ============================================================================
 * SHARED LIGHTWEIGHT COMMUTE AUDIO PREVIEW HELPER
 * ========================================================================== */

let commutePreviewCtx: AudioContext | null = null;

function getCommutePreviewContext(): AudioContext | null {
  if (!commutePreviewCtx) {
    commutePreviewCtx = createAudioContext();
  }
  return commutePreviewCtx ? unlockAudioContext(commutePreviewCtx) : null;
}

/**
 * Plays a short, commute-friendly guitar tone sequence (e.g. A -> interval preview
 * or Closed-Eye Viz confirmation notes).
 */
export function playCommuteGuitarSequence(
  midis: readonly number[],
  options?: {
    volume?: number;
    stepSec?: number;
    highGain?: boolean;
    palmMute?: boolean;
  },
): void {
  const ctx = getCommutePreviewContext();
  if (!ctx || midis.length === 0) return;

  const volume = Math.max(0.05, Math.min(1, options?.volume ?? 0.65));
  const stepSec = options?.stepSec ?? 0.34;
  const highGain = options?.highGain ?? true;
  const palmMute = Boolean(options?.palmMute);

  const bus = ctx.createGain();
  bus.gain.setValueAtTime(volume * 0.65, ctx.currentTime);
  bus.connect(ctx.destination);

  const startAt = ctx.currentTime + 0.015;
  midis.forEach((midi, idx) => {
    const t = startAt + idx * stepSec;
    const freq = midiToFrequency(midi);
    if (highGain) {
      triggerHighGainNote(ctx, bus, freq, {
        time: t,
        duration: palmMute ? 0.16 : 0.65,
        velocity: 0.72,
        palmMute,
      });
    } else {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.32, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(t);
      osc.stop(t + 0.6);
    }
  });

  const cleanupMs = Math.max(600, (midis.length * stepSec + 1.1) * 1000);
  window.setTimeout(() => {
    try {
      bus.disconnect();
    } catch {
      // ignore
    }
  }, cleanupMs);
}
