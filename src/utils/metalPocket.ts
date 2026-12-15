import type { PitchClass } from "../types/scalePlayer";
import type {
  MetalPocketBucketId,
  MetalPocketSettings,
} from "../types/earTrainer";
import { ALL_METAL_POCKET_BUCKETS } from "./earTrainerDefaults";
import { getKeyMeta, getNoteNameForDegree } from "./earTrainerTheory";
import {
  METAL_BUCKET_BY_ID,
  METAL_INTERVAL_BY_FRET,
  type MetalIntervalMeta,
} from "./metalEarBuckets";
import type { VoiceClipId } from "./voiceCoach";

const SPOKEN_BUCKET_NAME: Record<MetalPocketBucketId, string> = {
  power: "Power bucket",
  tension: "Evil tension bucket",
  melody: "Melody bucket",
  connectors: "Connector",
};

function toSpokenNoteName(noteName: string): string {
  return noteName.replace(/♭/g, " flat").replace(/♯/g, " sharp");
}

/**
 * Returns the sorted unique frets (1..12) belonging to the selected buckets.
 * Falls back to all 12 frets if `buckets` is somehow empty.
 */
export function getFretsForMetalBuckets(
  buckets: readonly MetalPocketBucketId[],
): number[] {
  const effective = buckets.length > 0 ? buckets : ALL_METAL_POCKET_BUCKETS;
  const set = new Set<number>();
  for (const id of effective) {
    const meta = METAL_BUCKET_BY_ID[id];
    if (!meta) continue;
    for (const fret of meta.frets) {
      set.add(fret);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

/**
 * Toggles an Emotional Bucket in the pocket pool while ensuring at least one
 * bucket always stays selected.
 */
export function toggleMetalPocketBucket(
  current: readonly MetalPocketBucketId[],
  bucketId: MetalPocketBucketId,
): MetalPocketBucketId[] {
  const has = current.includes(bucketId);
  if (has) {
    if (current.length <= 1) {
      return [...current];
    }
    return current.filter((b) => b !== bucketId);
  }
  const next = new Set<MetalPocketBucketId>([...current, bucketId]);
  return ALL_METAL_POCKET_BUCKETS.filter((b) => next.has(b));
}

/**
 * Builds a Fisher-Yates shuffled bag of frets from the selected buckets so
 * every interval is drilled evenly before repeating. Avoids immediate repeat
 * of `lastFret` at the bag boundary when the pool has 2+ frets.
 */
export function buildMetalPocketBag(
  buckets: readonly MetalPocketBucketId[],
  lastFret: number | null = null,
): number[] {
  const bag = getFretsForMetalBuckets(buckets);
  for (let i = bag.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = bag[i];
    bag[i] = bag[j];
    bag[j] = tmp;
  }

  if (bag.length > 1 && lastFret !== null && bag[0] === lastFret) {
    const swapIdx = 1 + Math.floor(Math.random() * (bag.length - 1));
    const tmp = bag[0];
    bag[0] = bag[swapIdx];
    bag[swapIdx] = tmp;
  }

  return bag;
}

/**
 * Short human-readable label for the selected bucket pool.
 */
export function describeMetalPocketPool(
  buckets: readonly MetalPocketBucketId[],
): string {
  if (buckets.length === 0 || buckets.length >= ALL_METAL_POCKET_BUCKETS.length) {
    return "All 12";
  }
  return buckets.map((id) => METAL_BUCKET_BY_ID[id].shortName).join(" + ");
}

/**
 * Builds the lock-screen / MediaSession album subtitle. Never reveals the
 * target interval until `revealedMeta` is explicitly provided after guessing.
 */
export function describeMetalPocketMediaSubtitle(
  rootPc: PitchClass,
  settings: MetalPocketSettings,
  revealedMeta: MetalIntervalMeta | null = null,
): string {
  const keyLabel = getKeyMeta(rootPc).label;
  if (revealedMeta) {
    const bucket = METAL_BUCKET_BY_ID[revealedMeta.bucketId];
    return `Fret ${revealedMeta.fret} · ${revealedMeta.intervalName} (${bucket.shortName}) · Open ${keyLabel}`;
  }
  const poolLabel = describeMetalPocketPool(settings.buckets);
  return `Open ${keyLabel} · ${poolLabel} · ${settings.thinkSeconds}s`;
}

export interface MetalPocketSpeechPayload {
  /** Bundled Kokoro clip IDs (empty array triggers Web Speech TTS fallback) */
  clipIds: VoiceClipId[];
  /** Natural spoken text used by Full Callout mode or offline Web Speech fallback */
  fallbackText: string;
}

/**
 * Builds the spoken reveal payload for a Metal Sandbox interval.
 *
 * - `"kokoro"` mode uses the pre-generated offline `.m4a` clips (`ear-deg-*`
 *   plus optional `viz-rand-note-*`) so playback runs through Web Audio and
 *   keeps working reliably on locked iOS screens.
 * - `"full-tts"` mode speaks the idiomatic Metal Sandbox callout
 *   ("Tritone. Fret 6. Evil tension bucket.") via device speech synthesis,
 *   including an explicit "Correct!" prefix when the user tapped right on screen.
 */
export function getMetalPocketAnswerSpeech(params: {
  rootPc: PitchClass;
  fret: number;
  settings: MetalPocketSettings;
  userGuessFret?: number | null;
}): MetalPocketSpeechPayload {
  const { rootPc, fret, settings, userGuessFret = null } = params;
  const meta = METAL_INTERVAL_BY_FRET[fret] ?? METAL_INTERVAL_BY_FRET[7];
  const notePc = (((rootPc + meta.semitone) % 12) + 12) % 12;
  const noteLabel = getNoteNameForDegree(rootPc, meta.semitone);
  const spokenNote = toSpokenNoteName(noteLabel);
  const bucketPhrase = SPOKEN_BUCKET_NAME[meta.bucketId];

  const isScreenCorrect = userGuessFret !== null && userGuessFret === meta.fret;
  const isScreenMiss = userGuessFret !== null && userGuessFret !== meta.fret;

  const fullCalloutParts: string[] = [];
  if (isScreenCorrect) {
    fullCalloutParts.push("Correct!");
  } else if (isScreenMiss) {
    fullCalloutParts.push("That was");
  }
  fullCalloutParts.push(`${meta.intervalName}.`);
  fullCalloutParts.push(`Fret ${meta.fret}.`);
  fullCalloutParts.push(`${bucketPhrase}.`);
  if (settings.speakNoteName) {
    fullCalloutParts.push(`Note ${spokenNote}.`);
  }
  const fullCalloutText = fullCalloutParts.join(" ");

  if (settings.voiceMode === "full-tts") {
    return {
      clipIds: [],
      fallbackText: fullCalloutText,
    };
  }

  // Kokoro lock-screen-safe clip chain
  const clipIds: VoiceClipId[] = [`ear-deg-${meta.semitone}` as VoiceClipId];
  if (settings.speakNoteName) {
    clipIds.push(`viz-rand-note-${notePc}` as VoiceClipId);
  }

  return {
    clipIds,
    fallbackText: fullCalloutText,
  };
}

/**
 * Returns the exact Kokoro voice clips needed for the active pool so they can
 * be decoded into memory up front for zero-latency background playback.
 */
export function getMetalPocketPrefetchClips(
  rootPc: PitchClass,
  settings: MetalPocketSettings,
): VoiceClipId[] {
  if (settings.voiceMode !== "kokoro") {
    return [];
  }
  const frets = getFretsForMetalBuckets(settings.buckets);
  const clips = new Set<VoiceClipId>();
  for (const fret of frets) {
    const meta = METAL_INTERVAL_BY_FRET[fret];
    if (!meta) continue;
    clips.add(`ear-deg-${meta.semitone}` as VoiceClipId);
    if (settings.speakNoteName) {
      const notePc = (((rootPc + meta.semitone) % 12) + 12) % 12;
      clips.add(`viz-rand-note-${notePc}` as VoiceClipId);
    }
  }
  return Array.from(clips);
}
