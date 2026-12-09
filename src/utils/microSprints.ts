import type { PracticeBucket, PracticeGrooveStyle } from "../types/practice";
import {
  VOICE_CLIPS,
  prefetchVoiceClips,
  speakVoiceClip,
  speakVoiceClips,
  stopVoiceCoach,
  unlockVoiceCoach,
  type VoiceClipId,
} from "./voiceCoach";

export interface MicroSprintBlock {
  id: string;
  title: string;
  cue: string;
  minutes: number;
  bucket: PracticeBucket;
  suggestedBpm?: number;
  suggestedGroove?: PracticeGrooveStyle;
  enableBurst?: boolean;
}

export interface MicroSprintCircuit {
  id: string;
  name: string;
  subtitle: string;
  blocks: readonly MicroSprintBlock[];
}

export const MICRO_SPRINT_CIRCUITS: readonly MicroSprintCircuit[] = [
  {
    id: "drop-a-ignition",
    name: "8-Min Drop A Ignition",
    subtitle: "4 × 2-min auto-rotating drills — switch before boredom hits",
    blocks: [
      {
        id: "ign-1",
        title: "7th-String Palm-Mute Lock",
        cue: "Tight open low-A gallops & muted down-picks — zero flub.",
        minutes: 2,
        bucket: "mechanics",
        suggestedBpm: 118,
        suggestedGroove: "metal-gallop",
      },
      {
        id: "ign-2",
        title: "2-String Legato Island",
        cue: "Hammer-ons & pull-offs on strings 2 & 3 (frets 5–9) only.",
        minutes: 2,
        bucket: "mechanics",
        suggestedBpm: 110,
        suggestedGroove: "metal-double-kick",
      },
      {
        id: "ign-3",
        title: "7th-to-5th String Skipping",
        cue: "Pedal open low A (str 7) against A minor frets 5–7–8–10 on str 5.",
        minutes: 2,
        bucket: "mechanics",
        suggestedBpm: 108,
        suggestedGroove: "metal-thrash",
      },
      {
        id: "ign-4",
        title: "Phrygian Riff Jam",
        cue: "Crush 0–1–3–6 rhythms over the half-time breakdown — pure groove.",
        minutes: 2,
        bucket: "freeplay",
        suggestedBpm: 105,
        suggestedGroove: "metal-breakdown",
      },
    ],
  },
  {
    id: "speed-burst-blitz",
    name: "6-Min Speed-Burst Blitz",
    subtitle: "3 × 2-min high-adrenaline alternate picking & burst blocks",
    blocks: [
      {
        id: "spd-1",
        title: "3NPS Alternate Picking (Pos 5)",
        cue: "Strict down-up on 5-7-8 (str 7-6-5) into 5-7-9 (str 4-3).",
        minutes: 2,
        bucket: "mechanics",
        suggestedBpm: 108,
        suggestedGroove: "metal-thrash",
      },
      {
        id: "spd-2",
        title: "Speed-Burst (+25 BPM) Sprints",
        cue: "Relax for 2 bars, explode into +25 BPM burst for 1 bar, repeat!",
        minutes: 2,
        bucket: "mechanics",
        suggestedBpm: 115,
        suggestedGroove: "metal-double-kick",
        enableBurst: true,
      },
      {
        id: "spd-3",
        title: "Syncopated Breakdown Mutes",
        cue: "Choke the rests dead-silent with both hands between low A slams.",
        minutes: 2,
        bucket: "repertoire",
        suggestedBpm: 100,
        suggestedGroove: "metal-breakdown",
      },
    ],
  },
  {
    id: "neck-ear-reset",
    name: "6-Min Neck & Ear Reset",
    subtitle: "3 × 2-min fretboard geography & phrasing blocks",
    blocks: [
      {
        id: "rst-1",
        title: "Root A Anchor Sweep",
        cue: "Hit every A (7:0, 6:5, 5:0, 4:7, 3:2, 2:10, 1:5) cleanly in time.",
        minutes: 2,
        bucket: "theory",
        suggestedBpm: 95,
        suggestedGroove: "rock-pocket",
      },
      {
        id: "rst-2",
        title: "Harmonic Minor Color Targets",
        cue: "Bend fret 11 (G♯) up into 12 (A), leave half-second rests.",
        minutes: 2,
        bucket: "theory",
        suggestedBpm: 105,
        suggestedGroove: "metal-double-kick",
      },
      {
        id: "rst-3",
        title: "One-Finger Drop A Barre Riffs",
        cue: "Jam 0→8→10→7 and 0→1→3→1 across strings 7–6–5.",
        minutes: 2,
        bucket: "freeplay",
        suggestedBpm: 116,
        suggestedGroove: "metal-gallop",
      },
    ],
  },
] as const;

export function getCircuitById(id: string): MicroSprintCircuit {
  return (
    MICRO_SPRINT_CIRCUITS.find((c) => c.id === id) ?? MICRO_SPRINT_CIRCUITS[0]
  );
}

export function getCircuitTotalMinutes(circuit: MicroSprintCircuit): number {
  return circuit.blocks.reduce((sum, b) => sum + b.minutes, 0);
}

function toVoiceClipId(id: string): VoiceClipId | null {
  return id in VOICE_CLIPS ? (id as VoiceClipId) : null;
}

export function getSprintStartClipId(circuitId: string): VoiceClipId | null {
  return toVoiceClipId(`sprint-start-${circuitId}`);
}

export function getSprintSwitchClipId(blockId: string): VoiceClipId | null {
  return toVoiceClipId(`sprint-switch-${blockId}`);
}

export function getSprintSkipClipId(blockId: string): VoiceClipId | null {
  return toVoiceClipId(`sprint-skip-${blockId}`);
}

export function getSprintCompleteClipId(circuitId: string): VoiceClipId | null {
  return toVoiceClipId(`sprint-complete-${circuitId}`);
}

export function prefetchCircuitVoiceClips(circuit: MicroSprintCircuit): void {
  const ids: VoiceClipId[] = [];
  const startId = getSprintStartClipId(circuit.id);
  if (startId) ids.push(startId);
  const completeId = getSprintCompleteClipId(circuit.id);
  if (completeId) ids.push(completeId);
  for (const block of circuit.blocks.slice(1)) {
    const switchId = getSprintSwitchClipId(block.id);
    if (switchId) ids.push(switchId);
    const skipId = getSprintSkipClipId(block.id);
    if (skipId) ids.push(skipId);
  }
  prefetchVoiceClips(ids);
}

export function unlockSprintVoice(): void {
  unlockVoiceCoach();
}

export function stopSprintVoice(): void {
  stopVoiceCoach();
}

export function speakSprintTransition(
  text: string,
  options?: { clipId?: VoiceClipId | null; volume?: number },
): void {
  const volume = options?.volume ?? 0.9;
  if (options?.clipId) {
    speakVoiceClip(options.clipId, {
      volume,
      fallbackText: text,
    });
    return;
  }
  speakVoiceClips([], {
    volume,
    fallbackText: text,
  });
}
