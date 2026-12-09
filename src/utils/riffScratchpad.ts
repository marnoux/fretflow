import type { RiffScratchpadNote } from "../types/practice";
import { createAudioContext } from "./audioSynth";
import { unlockAudioContext } from "./iosAudioSession";
import { createGuitarCabinetChain, triggerHighGainNote } from "./metalAudioDsp";
import { midiToFrequency } from "./tunings";

export const SCRATCHPAD_FRET_TOKENS = [
  "0",
  "1",
  "2",
  "3",
  "5",
  "6",
  "7",
  "8",
  "10",
  "12",
] as const;

export const SCRATCHPAD_TECHNIQUE_TOKENS = [
  "Chug",
  "Bend",
  "Slide",
  "PM",
  "Rest",
  "|",
] as const;

export interface ParsedScratchpadEvent {
  tokenIndex: number;
  kind: "note" | "rest";
  midi: number;
  palmMute: boolean;
  bendSemitones: number;
  durationSteps: number; // in 8th-note steps (1 = eighth, 2 = quarter)
}

/**
 * Parses thumb-tapped Drop A scratchpad tokens (e.g. ["0", "Chug", "6", "1", "Bend", "|", "0", "8"])
 * into playable musical events anchored to Low A1 (MIDI 33) or Mid A2 (MIDI 45).
 */
export function parseScratchpadTokens(
  tokens: readonly string[],
  baseMidi = 33, // 7th string Low A1 in Drop A
): ParsedScratchpadEvent[] {
  const events: ParsedScratchpadEvent[] = [];
  let nextPalmMute = false;
  let nextSlide = false;

  for (let i = 0; i < tokens.length; i += 1) {
    const raw = tokens[i]?.trim();
    if (!raw) continue;

    if (raw === "|") {
      // Visual bar separator — no silent gap unless user tapped Rest
      continue;
    }

    if (raw === "PM") {
      nextPalmMute = true;
      continue;
    }

    if (raw === "Slide") {
      nextSlide = true;
      continue;
    }

    if (raw === "Bend") {
      const prev = events[events.length - 1];
      if (prev && prev.kind === "note") {
        // Half-step tension bend on fret 1/11, whole-step metal bend elsewhere
        const prevFret = prev.midi - baseMidi;
        prev.bendSemitones = prevFret === 1 || prevFret === 11 ? 1 : 2;
        prev.palmMute = false;
        prev.durationSteps = Math.max(prev.durationSteps, 2);
      } else {
        events.push({
          tokenIndex: i,
          kind: "note",
          midi: baseMidi + 7,
          palmMute: false,
          bendSemitones: 2,
          durationSteps: 2,
        });
      }
      nextPalmMute = false;
      nextSlide = false;
      continue;
    }

    if (raw === "Rest") {
      events.push({
        tokenIndex: i,
        kind: "rest",
        midi: baseMidi,
        palmMute: true,
        bendSemitones: 0,
        durationSteps: 1,
      });
      nextPalmMute = false;
      nextSlide = false;
      continue;
    }

    if (raw === "Chug") {
      events.push({
        tokenIndex: i,
        kind: "note",
        midi: baseMidi,
        palmMute: true,
        bendSemitones: 0,
        durationSteps: 1,
      });
      nextPalmMute = false;
      nextSlide = false;
      continue;
    }

    const parsedNum = Number(raw);
    if (Number.isInteger(parsedNum) && parsedNum >= 0 && parsedNum <= 24) {
      // Fret 0 defaults to tight palm-muted chug unless preceded by Slide; higher frets ring unless PM
      const isPm = nextPalmMute || (parsedNum === 0 && !nextSlide);
      events.push({
        tokenIndex: i,
        kind: "note",
        midi: baseMidi + parsedNum,
        palmMute: isPm,
        bendSemitones: 0,
        durationSteps: isPm ? 1 : 1.35,
      });
      nextPalmMute = false;
      nextSlide = false;
    }
  }

  return events;
}

export function sanitizeRiffScratchpads(raw: unknown): RiffScratchpadNote[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: RiffScratchpadNote[] = [];
  for (const item of raw.slice(0, 24)) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.id !== "string" || !obj.id) continue;
    const tokens = Array.isArray(obj.tokens)
      ? obj.tokens
          .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
          .slice(0, 64)
      : [];
    if (tokens.length === 0) continue;
    const bpmNum =
      typeof obj.bpm === "number" && Number.isFinite(obj.bpm)
        ? Math.max(50, Math.min(220, Math.round(obj.bpm)))
        : 120;
    out.push({
      id: obj.id,
      title:
        typeof obj.title === "string" && obj.title.trim()
          ? obj.title.trim().slice(0, 64)
          : "Drop A Riff Idea",
      tokens,
      bpm: bpmNum,
      projectId: typeof obj.projectId === "string" ? obj.projectId : null,
      linkedClipId:
        typeof obj.linkedClipId === "string" ? obj.linkedClipId : null,
      createdAt:
        typeof obj.createdAt === "string"
          ? obj.createdAt
          : new Date().toISOString(),
    });
  }
  return out;
}

/**
 * Auditions a scratchpad token sequence through Drop A high-gain Web Audio (with pitch bends!).
 * Returns a stop() function to abort playback cleanly.
 */
export function auditionScratchpadTokens(params: {
  tokens: readonly string[];
  bpm: number;
  masterVolume: number;
  baseMidi?: number;
  onHighlightToken?: (tokenIndex: number | null) => void;
  onFinished?: () => void;
}): () => void {
  const {
    tokens,
    bpm,
    masterVolume,
    baseMidi = 33,
    onHighlightToken,
    onFinished,
  } = params;

  const events = parseScratchpadTokens(tokens, baseMidi);
  if (events.length === 0) {
    onFinished?.();
    return () => {};
  }

  const rawCtx = createAudioContext();
  const ctx = rawCtx ? unlockAudioContext(rawCtx) : null;
  if (!ctx) {
    onFinished?.();
    return () => {};
  }

  const bus = ctx.createGain();
  bus.gain.setValueAtTime(
    Math.max(0.05, Math.min(1, masterVolume)) * 0.85,
    ctx.currentTime,
  );
  bus.connect(ctx.destination);

  const eighthSec = 60 / Math.max(50, Math.min(220, bpm)) / 2;
  const timers: number[] = [];
  const activeNodes: AudioScheduledSourceNode[] = [];
  let stopped = false;

  let cursor = ctx.currentTime + 0.03;

  for (const ev of events) {
    const durSec = ev.durationSteps * eighthSec;
    const delayMs = Math.max(0, (cursor - ctx.currentTime) * 1000);
    timers.push(
      window.setTimeout(() => {
        if (!stopped) onHighlightToken?.(ev.tokenIndex);
      }, delayMs),
    );

    if (ev.kind === "note") {
      const freq = midiToFrequency(ev.midi);
      if (ev.bendSemitones > 0) {
        // Real pitch-bend glide into target semitone through 4x12 cab chain!
        const cab = createGuitarCabinetChain(ctx, bus, {
          drive: 50,
          cabCutoffHz: 3900,
          outputGain: 0.48,
        });
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        osc1.type = "sawtooth";
        osc2.type = "sawtooth";
        const targetFreq = midiToFrequency(ev.midi + ev.bendSemitones);
        osc1.frequency.setValueAtTime(freq, cursor);
        osc2.frequency.setValueAtTime(freq, cursor);
        osc1.detune.setValueAtTime(-4, cursor);
        osc2.detune.setValueAtTime(4, cursor);
        osc1.frequency.exponentialRampToValueAtTime(
          targetFreq,
          cursor + Math.min(0.28, durSec * 0.65),
        );
        osc2.frequency.exponentialRampToValueAtTime(
          targetFreq,
          cursor + Math.min(0.28, durSec * 0.65),
        );

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, cursor);
        env.gain.linearRampToValueAtTime(0.85, cursor + 0.01);
        env.gain.exponentialRampToValueAtTime(0.0001, cursor + durSec + 0.14);

        osc1.connect(env);
        osc2.connect(env);
        env.connect(cab.input);

        osc1.start(cursor);
        osc2.start(cursor);
        osc1.stop(cursor + durSec + 0.18);
        osc2.stop(cursor + durSec + 0.18);
        activeNodes.push(osc1, osc2);
        timers.push(
          window.setTimeout(
            () => cab.disconnect(),
            Math.max(250, (cursor + durSec + 0.25 - ctx.currentTime) * 1000),
          ),
        );
      } else {
        const nodes = triggerHighGainNote(ctx, bus, freq, {
          time: cursor,
          duration: ev.palmMute
            ? Math.min(0.18, durSec * 0.8)
            : Math.max(0.22, durSec * 0.95),
          velocity: ev.palmMute ? 0.88 : 0.82,
          palmMute: ev.palmMute,
        });
        activeNodes.push(...nodes);
      }
    }

    cursor += durSec;
  }

  const endMs = Math.max(150, (cursor - ctx.currentTime + 0.2) * 1000);
  timers.push(
    window.setTimeout(() => {
      if (!stopped) {
        stopped = true;
        onHighlightToken?.(null);
        onFinished?.();
        ctx.close().catch(() => {});
      }
    }, endMs),
  );

  return () => {
    if (stopped) return;
    stopped = true;
    timers.forEach((t) => window.clearTimeout(t));
    activeNodes.forEach((n) => {
      try {
        n.stop();
      } catch {
        // ignore
      }
    });
    onHighlightToken?.(null);
    ctx.close().catch(() => {});
  };
}
