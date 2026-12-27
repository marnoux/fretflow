import type { ClickMode, TimeSignature } from "../types/practice";
import {
  ensurePlaybackAudioSession,
  registerAudioContext,
} from "./iosAudioSession";

/**
 * Pure Web Audio API synthesis for zero-latency, 100% offline click and drum groove.
 * Reuses a cached white-noise AudioBuffer per AudioContext to prevent GC hiccups.
 */
const noiseBufferCache = new WeakMap<AudioContext, AudioBuffer>();

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const cached = noiseBufferCache.get(ctx);
  if (cached) {
    return cached;
  }

  const length = Math.floor(ctx.sampleRate * 0.5);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBufferCache.set(ctx, buffer);
  return buffer;
}

export function createAudioContext(): AudioContext | null {
  if (typeof window === "undefined") {
    return null;
  }
  const Ctor =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) {
    return null;
  }
  // Declare playback session before instantiating AudioContext so iOS WebKit
  // binds it to AVAudioSessionCategoryPlayback instead of silent-switch-muted Ambient.
  ensurePlaybackAudioSession();
  return registerAudioContext(new Ctor());
}

/**
 * Synthesizes a warm, woodblock-inspired metronome click that remains
 * non-fatiguing across long practice sessions.
 */
export function scheduleClickSound(
  ctx: AudioContext,
  destination: AudioNode,
  time: number,
  accent: "downbeat" | "beat" | "subdivision",
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = accent === "downbeat" ? "triangle" : "sine";

  const startFreq =
    accent === "downbeat" ? 1180 : accent === "beat" ? 780 : 540;
  const endFreq = accent === "downbeat" ? 880 : accent === "beat" ? 580 : 440;
  const peakGain =
    accent === "downbeat" ? 0.55 : accent === "beat" ? 0.36 : 0.16;
  const duration = accent === "downbeat" ? 0.055 : 0.04;

  osc.frequency.setValueAtTime(startFreq, time);
  osc.frequency.exponentialRampToValueAtTime(endFreq, time + duration);

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(peakGain, time + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  osc.connect(gain);
  gain.connect(destination);

  osc.start(time);
  osc.stop(time + duration + 0.01);
}

/**
 * Synthesized Kick: low sine sweep + brief upper-mid punch harmonic so it stays
 * audible even on compact mobile phone speakers.
 */
function scheduleKick(
  ctx: AudioContext,
  destination: AudioNode,
  time: number,
  velocity = 1,
): void {
  const bodyOsc = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  bodyOsc.type = "sine";
  bodyOsc.frequency.setValueAtTime(150, time);
  bodyOsc.frequency.exponentialRampToValueAtTime(48, time + 0.11);

  bodyGain.gain.setValueAtTime(0.0001, time);
  bodyGain.gain.linearRampToValueAtTime(0.85 * velocity, time + 0.004);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);

  bodyOsc.connect(bodyGain);
  bodyGain.connect(destination);
  bodyOsc.start(time);
  bodyOsc.stop(time + 0.2);

  // Subtle click transient for phone speaker presence
  const clickOsc = ctx.createOscillator();
  const clickGain = ctx.createGain();
  clickOsc.type = "triangle";
  clickOsc.frequency.setValueAtTime(240, time);
  clickOsc.frequency.exponentialRampToValueAtTime(95, time + 0.02);

  clickGain.gain.setValueAtTime(0.0001, time);
  clickGain.gain.linearRampToValueAtTime(0.28 * velocity, time + 0.002);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.025);

  clickOsc.connect(clickGain);
  clickGain.connect(destination);
  clickOsc.start(time);
  clickOsc.stop(time + 0.03);
}

/**
 * Synthesized Snare: filtered noise crack + damped drum-shell body tone.
 */
function scheduleSnare(
  ctx: AudioContext,
  destination: AudioNode,
  time: number,
  velocity = 1,
): void {
  // Snare wire noise
  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(1900, time);
  filter.Q.setValueAtTime(0.85, time);

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.0001, time);
  noiseGain.gain.linearRampToValueAtTime(0.42 * velocity, time + 0.003);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);

  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(destination);
  noise.start(time);
  noise.stop(time + 0.16);

  // Shell body
  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = "triangle";
  body.frequency.setValueAtTime(205, time);
  body.frequency.exponentialRampToValueAtTime(132, time + 0.075);

  bodyGain.gain.setValueAtTime(0.0001, time);
  bodyGain.gain.linearRampToValueAtTime(0.32 * velocity, time + 0.002);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.085);

  body.connect(bodyGain);
  bodyGain.connect(destination);
  body.start(time);
  body.stop(time + 0.1);
}

/**
 * Synthesized Closed/Accent Hi-Hat: high-pass noise burst with crisp decay.
 */
function scheduleHiHat(
  ctx: AudioContext,
  destination: AudioNode,
  time: number,
  velocity = 0.65,
  open = false,
): void {
  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);

  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.setValueAtTime(7600, time);

  const gain = ctx.createGain();
  const decay = open ? 0.12 : 0.036;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(0.24 * velocity, time + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

  noise.connect(hp);
  hp.connect(gain);
  gain.connect(destination);
  noise.start(time);
  noise.stop(time + decay + 0.015);
}

/**
 * Returns total eighth-note steps in one measure for the selected time signature.
 */
export function getStepsPerMeasure(timeSignature: TimeSignature): number {
  switch (timeSignature) {
    case "4/4":
      return 8;
    case "3/4":
      return 6;
    case "6/8":
      return 6;
  }
}

/**
 * Returns number of primary visual beat indicators for a time signature.
 */
export function getVisualBeatCount(timeSignature: TimeSignature): number {
  switch (timeSignature) {
    case "4/4":
      return 4;
    case "3/4":
      return 3;
    case "6/8":
      return 6;
  }
}

/**
 * Duration in seconds of one eighth-note scheduler step at a given BPM.
 * - 4/4 & 3/4: BPM is quarter-note pulse (2 eighth-note steps per beat).
 * - 6/8: BPM is dotted-quarter / eighth-feel reference (each eighth = 60 / bpm / 2,
 *   giving a smooth natural compound feel).
 */
export function getStepDurationSeconds(
  bpm: number,
  timeSignature: TimeSignature,
): number {
  const safeBpm = Math.max(40, Math.min(240, bpm));
  if (timeSignature === "6/8") {
    // 6 eighth-notes per bar: treat BPM as eighth-note pair / 2 = comfortable practice range
    return 60 / safeBpm / 2;
  }
  return 60 / safeBpm / 2;
}

/**
 * Schedules a single groove step (kick, snare, hi-hat) on an 8th-note grid.
 */
export function scheduleDrumGrooveStep(
  ctx: AudioContext,
  destination: AudioNode,
  time: number,
  stepInMeasure: number,
  timeSignature: TimeSignature,
): void {
  if (timeSignature === "4/4") {
    // Classic pocket rock/pop groove on 8th-note grid (steps 0..7)
    const isDownbeat = stepInMeasure === 0;
    const isQuarter = stepInMeasure % 2 === 0;
    scheduleHiHat(
      ctx,
      destination,
      time,
      isDownbeat ? 0.9 : isQuarter ? 0.65 : 0.42,
      stepInMeasure === 7,
    );
    if (stepInMeasure === 0 || stepInMeasure === 4) {
      scheduleKick(ctx, destination, time, stepInMeasure === 0 ? 1.0 : 0.88);
    }
    if (stepInMeasure === 2 || stepInMeasure === 6) {
      scheduleSnare(ctx, destination, time, 0.92);
    }
    return;
  }

  if (timeSignature === "3/4") {
    // Waltz / 3/4 groove (steps 0..5)
    const isQuarter = stepInMeasure % 2 === 0;
    scheduleHiHat(ctx, destination, time, isQuarter ? 0.72 : 0.4, false);
    if (stepInMeasure === 0) {
      scheduleKick(ctx, destination, time, 1.0);
    } else if (stepInMeasure === 2) {
      scheduleSnare(ctx, destination, time, 0.7);
    } else if (stepInMeasure === 4) {
      scheduleSnare(ctx, destination, time, 0.85);
    }
    return;
  }

  // 6/8 compound feel (steps 0..5): Kick on 1, Snare on 4, accented hats on 1 & 4
  const isStrong = stepInMeasure === 0 || stepInMeasure === 3;
  scheduleHiHat(
    ctx,
    destination,
    time,
    isStrong ? 0.88 : 0.44,
    stepInMeasure === 5,
  );
  if (stepInMeasure === 0) {
    scheduleKick(ctx, destination, time, 1.0);
  }
  if (stepInMeasure === 3) {
    scheduleSnare(ctx, destination, time, 0.9);
  }
}

/**
 * Schedules a single step in Click mode.
 * When `clickMode === "continuous"`, all beats use the same unaccented click tone.
 */
export function scheduleClickStep(
  ctx: AudioContext,
  destination: AudioNode,
  time: number,
  stepInMeasure: number,
  timeSignature: TimeSignature,
  clickMode: ClickMode = "accented",
): void {
  const isContinuous = clickMode === "continuous";

  if (timeSignature === "6/8") {
    if (isContinuous) {
      scheduleClickSound(ctx, destination, time, "beat");
      return;
    }
    if (stepInMeasure === 0) {
      scheduleClickSound(ctx, destination, time, "downbeat");
    } else if (stepInMeasure === 3) {
      scheduleClickSound(ctx, destination, time, "beat");
    } else {
      scheduleClickSound(ctx, destination, time, "subdivision");
    }
    return;
  }

  // 4/4 and 3/4 play on quarter notes (even eighth-note steps)
  if (stepInMeasure % 2 !== 0) {
    return;
  }

  scheduleClickSound(
    ctx,
    destination,
    time,
    !isContinuous && stepInMeasure === 0 ? "downbeat" : "beat",
  );
}

/**
 * Subtle warm ascending fifth chime for BPM ladder level-ups (+step BPM).
 */
export function playLadderUpChime(
  ctx: AudioContext,
  destination: AudioNode,
  atTime?: number,
): void {
  const now = atTime !== undefined ? Math.max(ctx.currentTime, atTime) : ctx.currentTime + 0.01;
  const notes = [659.25, 987.77]; // E5 -> B5
  notes.forEach((freq, idx) => {
    const start = now + idx * 0.085;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.18, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);

    osc.connect(gain);
    gain.connect(destination);
    osc.start(start);
    osc.stop(start + 0.26);
  });
}

/**
 * Calm, non-startling marimba-like cadence when a practice sprint completes.
 */
export function playSprintCompleteChime(
  ctx: AudioContext,
  destination: AudioNode,
  atTime?: number,
): void {
  const now =
    atTime !== undefined ? Math.max(ctx.currentTime, atTime) : ctx.currentTime + 0.02;
  const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5
  notes.forEach((freq, idx) => {
    const start = now + idx * 0.14;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.2, start + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);

    osc.connect(gain);
    gain.connect(destination);
    osc.start(start);
    osc.stop(start + 0.48);
  });
}
