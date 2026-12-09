import { getMetalNoiseBuffer } from "./metalAudioDsp";

/**
 * Synthesized Web Audio metal drum grooves shared by Scale Player (Play) and Tempo Engine (Practice).
 *
 * Uses punchy triggered kick drums (with 3.2 kHz beater click so fast double-kick stays crisp
 * on laptop/phone speakers), tight crack snare, closed hi-hat, and trashy china cymbal accents.
 */

export type MetalGrooveId =
  | "metal-double-kick"
  | "metal-breakdown"
  | "metal-gallop"
  | "metal-thrash";

export interface MetalGrooveMeta {
  id: MetalGrooveId;
  label: string;
  shortLabel: string;
  description: string;
}

export const METAL_GROOVES: readonly MetalGrooveMeta[] = [
  {
    id: "metal-double-kick",
    label: "Double-Kick 4/4",
    shortLabel: "Double-Kick",
    description: "Driving 16th double-bass with snare on 2 & 4",
  },
  {
    id: "metal-breakdown",
    label: "Breakdown 4/4",
    shortLabel: "Breakdown",
    description: "Half-time china-crash groove with syncopated chug kicks",
  },
  {
    id: "metal-gallop",
    label: "Gallop 4/4",
    shortLabel: "Gallop",
    description: "Classic 8th + two 16ths gallop kick pattern",
  },
  {
    id: "metal-thrash",
    label: "Thrash 4/4",
    shortLabel: "Thrash",
    description: "Fast kick-snare skank beat for alternate picking",
  },
] as const;

export function isMetalGrooveId(id: string): id is MetalGrooveId {
  return (
    id === "metal-double-kick" ||
    id === "metal-breakdown" ||
    id === "metal-gallop" ||
    id === "metal-thrash"
  );
}

function scheduleMetalKick(
  ctx: AudioContext,
  destination: AudioNode,
  time: number,
  velocity = 1,
): void {
  // Tight sub punch
  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = "sine";
  body.frequency.setValueAtTime(165, time);
  body.frequency.exponentialRampToValueAtTime(46, time + 0.085);

  bodyGain.gain.setValueAtTime(0.0001, time);
  bodyGain.gain.linearRampToValueAtTime(0.82 * velocity, time + 0.003);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);

  body.connect(bodyGain);
  bodyGain.connect(destination);
  body.start(time);
  body.stop(time + 0.15);

  // Modern metal triggered beater click (~3.2 kHz)
  const click = ctx.createBufferSource();
  click.buffer = getMetalNoiseBuffer(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(3200, time);
  bp.Q.setValueAtTime(1.8, time);

  const clickGain = ctx.createGain();
  clickGain.gain.setValueAtTime(0.0001, time);
  clickGain.gain.linearRampToValueAtTime(0.36 * velocity, time + 0.0015);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.018);

  click.connect(bp);
  bp.connect(clickGain);
  clickGain.connect(destination);
  click.start(time);
  click.stop(time + 0.025);
}

function scheduleMetalSnare(
  ctx: AudioContext,
  destination: AudioNode,
  time: number,
  velocity = 1,
): void {
  // Tight high-crack snare wires
  const noise = ctx.createBufferSource();
  noise.buffer = getMetalNoiseBuffer(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(2400, time);
  bp.Q.setValueAtTime(0.95, time);

  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(0.0001, time);
  nGain.gain.linearRampToValueAtTime(0.48 * velocity, time + 0.002);
  nGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);

  noise.connect(bp);
  bp.connect(nGain);
  nGain.connect(destination);
  noise.start(time);
  noise.stop(time + 0.15);

  // Punchy snare shell crack
  const body = ctx.createOscillator();
  const bGain = ctx.createGain();
  body.type = "triangle";
  body.frequency.setValueAtTime(240, time);
  body.frequency.exponentialRampToValueAtTime(142, time + 0.065);

  bGain.gain.setValueAtTime(0.0001, time);
  bGain.gain.linearRampToValueAtTime(0.38 * velocity, time + 0.002);
  bGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.085);

  body.connect(bGain);
  bGain.connect(destination);
  body.start(time);
  body.stop(time + 0.095);
}

function scheduleMetalCymbal(
  ctx: AudioContext,
  destination: AudioNode,
  time: number,
  kind: "hat" | "china" | "ride",
  velocity = 0.7,
): void {
  const noise = ctx.createBufferSource();
  noise.buffer = getMetalNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  if (kind === "china") {
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(4800, time);
    filter.Q.setValueAtTime(0.75, time);
  } else if (kind === "ride") {
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(6400, time);
    filter.Q.setValueAtTime(1.4, time);
  } else {
    filter.type = "highpass";
    filter.frequency.setValueAtTime(7800, time);
  }

  const decay = kind === "china" ? 0.26 : kind === "ride" ? 0.11 : 0.038;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(
    (kind === "china" ? 0.34 : 0.24) * velocity,
    time + 0.002,
  );
  gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(destination);
  noise.start(time);
  noise.stop(time + decay + 0.02);
}

/**
 * Schedules a single 16th-note step (0..15 in a 4/4 bar) for any MetalGrooveId.
 */
export function scheduleMetalGroove16th(
  ctx: AudioContext,
  destination: AudioNode,
  time: number,
  step16: number,
  grooveId: MetalGrooveId,
): void {
  const s = ((step16 % 16) + 16) % 16;

  switch (grooveId) {
    case "metal-double-kick": {
      // Continuous 16th double-kick (stronger downbeats, slightly lighter off-16ths)
      const kickVel = s % 4 === 0 ? 0.96 : s % 2 === 0 ? 0.8 : 0.68;
      scheduleMetalKick(ctx, destination, time, kickVel);

      // Snare on beats 2 (4) and 4 (12)
      if (s === 4 || s === 12) {
        scheduleMetalSnare(ctx, destination, time, 0.96);
      }

      // Ride / hi-hat on 8ths, china accent on beat 1
      if (s === 0) {
        scheduleMetalCymbal(ctx, destination, time, "china", 0.78);
      } else if (s % 2 === 0) {
        scheduleMetalCymbal(
          ctx,
          destination,
          time,
          "ride",
          s % 4 === 0 ? 0.75 : 0.5,
        );
      }
      return;
    }

    case "metal-breakdown": {
      // Half-time breakdown: china on every quarter note (0, 4, 8, 12), massive snare on beat 3 (8)
      if (s % 4 === 0) {
        scheduleMetalCymbal(
          ctx,
          destination,
          time,
          "china",
          s === 0 || s === 8 ? 0.86 : 0.62,
        );
      }
      if (s === 8) {
        scheduleMetalSnare(ctx, destination, time, 1.0);
      }
      // Djent/metalcore syncopated chug kicks: 0, 2, 3, 6, 10, 11, 14
      if (
        s === 0 ||
        s === 2 ||
        s === 3 ||
        s === 6 ||
        s === 10 ||
        s === 11 ||
        s === 14
      ) {
        scheduleMetalKick(
          ctx,
          destination,
          time,
          s === 0 || s === 6 || s === 14 ? 1.0 : 0.82,
        );
      }
      return;
    }

    case "metal-gallop": {
      // Gallop per quarter-note beat: 8th + two 16ths -> 16th indices (0, 2, 3) repeating each beat
      const beatSub = s % 4;
      if (beatSub === 0 || beatSub === 2 || beatSub === 3) {
        scheduleMetalKick(
          ctx,
          destination,
          time,
          beatSub === 0 ? 0.98 : beatSub === 2 ? 0.76 : 0.84,
        );
      }
      // Snare on beats 2 & 4
      if (s === 4 || s === 12) {
        scheduleMetalSnare(ctx, destination, time, 0.94);
      }
      // Tight 8th hi-hats with accent on beat 1
      if (s === 0) {
        scheduleMetalCymbal(ctx, destination, time, "china", 0.65);
      } else if (s % 2 === 0) {
        scheduleMetalCymbal(ctx, destination, time, "hat", beatSub === 0 ? 0.82 : 0.52);
      }
      return;
    }

    case "metal-thrash": {
      // Thrash skank beat: kick on every down-quarter (0, 4, 8, 12) + double on 10, snare on off-8ths (2, 6, 10, 14)
      if (s % 4 === 0 || s === 11) {
        scheduleMetalKick(ctx, destination, time, s % 4 === 0 ? 0.96 : 0.78);
      }
      if (s % 4 === 2) {
        scheduleMetalSnare(ctx, destination, time, 0.92);
      }
      if (s === 0) {
        scheduleMetalCymbal(ctx, destination, time, "china", 0.72);
      } else if (s % 2 === 0) {
        scheduleMetalCymbal(ctx, destination, time, "hat", s % 4 === 0 ? 0.8 : 0.6);
      }
      return;
    }
  }
}

/**
 * Adapter for half-beat (8th-note) schedulers like ScaleAudioEngine & TempoEngine:
 * schedules the primary 8th-note step at `time` and its companion 16th subdivision at `time + eighthDurationSec / 2`.
 */
export function scheduleMetalGrooveEighthPair(
  ctx: AudioContext,
  destination: AudioNode,
  time: number,
  eighthStepIn44: number,
  eighthDurationSec: number,
  grooveId: MetalGrooveId,
): void {
  const base16 = (((eighthStepIn44 % 8) + 8) % 8) * 2;
  scheduleMetalGroove16th(ctx, destination, time, base16, grooveId);
  scheduleMetalGroove16th(
    ctx,
    destination,
    time + eighthDurationSec * 0.5,
    base16 + 1,
    grooveId,
  );
}
