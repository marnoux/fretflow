import { midiToFrequency } from "./tunings";

/**
 * Shared Web Audio high-gain metal guitar DSP (100% offline, zero external assets).
 *
 * Uses asymmetric tube-style soft/hard clipping via WaveShaperNode followed by a
 * tight guitar speaker cabinet EQ chain so low Drop A fundamentals (A1 = 55 Hz)
 * stay punchy and articulate instead of turning muddy on laptop or phone speakers.
 */

const distortionCurveCache = new Map<number, Float32Array<ArrayBuffer>>();
const metalNoiseCache = new WeakMap<AudioContext, AudioBuffer>();

export function getMetalNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const cached = metalNoiseCache.get(ctx);
  if (cached) {
    return cached;
  }
  const length = Math.floor(ctx.sampleRate * 0.5);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  metalNoiseCache.set(ctx, buffer);
  return buffer;
}

/**
 * Generates a cached asymmetric waveshaper transfer curve for warm, tight high-gain saturation.
 * @param drive 1..100 (default 42 for modern tight metal rhythm/lead)
 */
export function createDistortionCurve(drive = 42): Float32Array<ArrayBuffer> {
  const key = Math.max(1, Math.min(100, Math.round(drive)));
  const cached = distortionCurveCache.get(key);
  if (cached) {
    return cached;
  }

  const samples = 2048;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const k = key * 1.45;

  for (let i = 0; i < samples; i += 1) {
    const x = (i * 2) / samples - 1;
    // Slight asymmetry introduces musical even harmonics alongside aggressive odd harmonics
    const shaped =
      x >= 0
        ? Math.tanh(x * (1 + k * 0.14))
        : Math.tanh(x * (1 + k * 0.115)) * 0.96;
    curve[i] = shaped;
  }

  distortionCurveCache.set(key, curve);
  return curve;
}

export interface GuitarCabinetChain {
  input: AudioNode;
  output: AudioNode;
  disconnect: () => void;
}

/**
 * Builds a tight 4x12 metal guitar cabinet + pre-tightening EQ chain:
 * - High-pass at 75 Hz (cleans sub-mud below low A1 while keeping harmonic weight)
 * - Waveshaper saturation
 * - Subtle modern mid-cut around 680 Hz + presence lift around 2.6 kHz
 * - Speaker cab low-pass at ~3.8 kHz to eliminate digital fizz
 */
export function createGuitarCabinetChain(
  ctx: AudioContext,
  destination: AudioNode,
  options?: {
    drive?: number;
    cabCutoffHz?: number;
    outputGain?: number;
  },
): GuitarCabinetChain {
  const now = ctx.currentTime;
  const drive = options?.drive ?? 46;
  const cabCutoffHz = options?.cabCutoffHz ?? 3800;
  const outputGainValue = options?.outputGain ?? 0.58;

  const preHpf = ctx.createBiquadFilter();
  preHpf.type = "highpass";
  preHpf.frequency.setValueAtTime(75, now);
  preHpf.Q.setValueAtTime(0.7, now);

  const preBoost = ctx.createBiquadFilter();
  preBoost.type = "peaking";
  preBoost.frequency.setValueAtTime(1250, now);
  preBoost.Q.setValueAtTime(1.1, now);
  preBoost.gain.setValueAtTime(4.5, now);

  const shaper = ctx.createWaveShaper();
  shaper.curve = createDistortionCurve(drive);
  shaper.oversample = "2x";

  const midScoop = ctx.createBiquadFilter();
  midScoop.type = "peaking";
  midScoop.frequency.setValueAtTime(680, now);
  midScoop.Q.setValueAtTime(1.2, now);
  midScoop.gain.setValueAtTime(-3.2, now);

  const presence = ctx.createBiquadFilter();
  presence.type = "peaking";
  presence.frequency.setValueAtTime(2550, now);
  presence.Q.setValueAtTime(1.3, now);
  presence.gain.setValueAtTime(2.6, now);

  const cabLpf = ctx.createBiquadFilter();
  cabLpf.type = "lowpass";
  cabLpf.frequency.setValueAtTime(cabCutoffHz, now);
  cabLpf.Q.setValueAtTime(1.3, now);

  const outGain = ctx.createGain();
  outGain.gain.setValueAtTime(outputGainValue, now);

  preHpf.connect(preBoost);
  preBoost.connect(shaper);
  shaper.connect(midScoop);
  midScoop.connect(presence);
  presence.connect(cabLpf);
  cabLpf.connect(outGain);
  outGain.connect(destination);

  return {
    input: preHpf,
    output: outGain,
    disconnect: () => {
      try {
        preHpf.disconnect();
        preBoost.disconnect();
        shaper.disconnect();
        midScoop.disconnect();
        presence.disconnect();
        cabLpf.disconnect();
        outGain.disconnect();
      } catch {
        // Ignore already disconnected nodes
      }
    },
  };
}

export interface HighGainNoteOptions {
  time?: number;
  duration?: number;
  velocity?: number;
  palmMute?: boolean;
  drive?: number;
}

/**
 * Triggers a single high-gain electric guitar note (lead sustain or tight palm-muted chug).
 * Returns scheduled source nodes so callers can stop them cleanly if interrupted.
 */
export function triggerHighGainNote(
  ctx: AudioContext,
  destination: AudioNode,
  freq: number,
  options?: HighGainNoteOptions,
): AudioScheduledSourceNode[] {
  const time = options?.time ?? ctx.currentTime + 0.004;
  const palmMute = Boolean(options?.palmMute);
  const duration = palmMute
    ? Math.min(0.24, options?.duration ?? 0.16)
    : (options?.duration ?? 1.15);
  const velocity = Math.max(0.05, Math.min(1.2, options?.velocity ?? 0.85));
  const drive = options?.drive ?? (palmMute ? 58 : 46);

  const cab = createGuitarCabinetChain(ctx, destination, {
    drive,
    cabCutoffHz: palmMute ? 2350 : 3900,
    outputGain: palmMute ? 0.56 : 0.46,
  });

  // Slightly detuned saw + square blend emulates double-tracked humbucker harmonics
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  osc1.type = "sawtooth";
  osc2.type = "sawtooth";
  osc1.frequency.setValueAtTime(freq, time);
  osc2.frequency.setValueAtTime(freq, time);
  osc1.detune.setValueAtTime(-4, time);
  osc2.detune.setValueAtTime(4.5, time);

  // Subtle upper-octave grit for low 7-string definition on small speakers
  const harmOsc = ctx.createOscillator();
  const harmGain = ctx.createGain();
  harmOsc.type = "triangle";
  harmOsc.frequency.setValueAtTime(freq * 2, time);
  harmGain.gain.setValueAtTime(freq < 110 ? 0.32 : 0.16, time);
  harmGain.gain.exponentialRampToValueAtTime(
    0.015,
    time + Math.min(0.55, duration),
  );

  // String damping filter before amp stage (crucial for authentic palm-mute "chug")
  const dampFilter = ctx.createBiquadFilter();
  dampFilter.type = "lowpass";
  if (palmMute) {
    dampFilter.frequency.setValueAtTime(Math.max(950, freq * 6.5), time);
    dampFilter.frequency.exponentialRampToValueAtTime(
      Math.max(190, freq * 2.0),
      time + duration * 0.85,
    );
    dampFilter.Q.setValueAtTime(2.1, time);
  } else {
    dampFilter.frequency.setValueAtTime(Math.min(5800, Math.max(1800, freq * 11)), time);
    dampFilter.frequency.exponentialRampToValueAtTime(
      Math.max(520, freq * 3.1),
      time + Math.min(1.1, duration * 0.85),
    );
    dampFilter.Q.setValueAtTime(0.9, time);
  }

  const envGain = ctx.createGain();
  envGain.gain.setValueAtTime(0.0001, time);
  envGain.gain.linearRampToValueAtTime(velocity * 0.95, time + 0.004);
  if (palmMute) {
    envGain.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, velocity * 0.2),
      time + duration * 0.45,
    );
    envGain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.04);
  } else {
    envGain.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, velocity * 0.52),
      time + duration * 0.55,
    );
    envGain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.16);
  }

  osc1.connect(dampFilter);
  osc2.connect(dampFilter);
  harmOsc.connect(harmGain);
  harmGain.connect(dampFilter);
  dampFilter.connect(envGain);
  envGain.connect(cab.input);

  const stopAt = time + duration + (palmMute ? 0.07 : 0.22);
  osc1.start(time);
  osc2.start(time);
  harmOsc.start(time);
  osc1.stop(stopAt);
  osc2.stop(stopAt);
  harmOsc.stop(stopAt);

  const nodes: AudioScheduledSourceNode[] = [osc1, osc2, harmOsc];

  // Crisp pick-scrape attack transient
  const pick = ctx.createBufferSource();
  pick.buffer = getMetalNoiseBuffer(ctx);
  const pickBp = ctx.createBiquadFilter();
  pickBp.type = "bandpass";
  pickBp.frequency.setValueAtTime(palmMute ? 1850 : 2900, time);
  pickBp.Q.setValueAtTime(1.6, time);
  const pickGain = ctx.createGain();
  pickGain.gain.setValueAtTime(velocity * (palmMute ? 0.45 : 0.28), time);
  pickGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.022);

  pick.connect(pickBp);
  pickBp.connect(pickGain);
  pickGain.connect(cab.input);
  pick.start(time);
  pick.stop(time + 0.028);
  nodes.push(pick);

  const cleanupMs = Math.max(120, (stopAt - ctx.currentTime + 0.12) * 1000);
  window.setTimeout(() => {
    cab.disconnect();
    try {
      dampFilter.disconnect();
      envGain.disconnect();
    } catch {
      // ignore
    }
  }, cleanupMs);

  return nodes;
}

/**
 * Triggers a tight high-gain Drop A 1-finger power chord (Root + P5 + Octave across strings 7-6-5)
 * or arbitrary chord MIDI list summed *before* the amp stage for authentic intermodulation crunch.
 */
export function triggerHighGainChord(
  ctx: AudioContext,
  destination: AudioNode,
  midiNotes: readonly number[],
  options?: HighGainNoteOptions,
): AudioScheduledSourceNode[] {
  if (midiNotes.length === 0) {
    return [];
  }

  const time = options?.time ?? ctx.currentTime + 0.005;
  const palmMute = Boolean(options?.palmMute);
  const duration = palmMute
    ? Math.min(0.28, options?.duration ?? 0.2)
    : (options?.duration ?? 2.0);
  const velocity = Math.max(0.05, Math.min(1.2, options?.velocity ?? 0.78));
  const drive = options?.drive ?? 50;

  const cab = createGuitarCabinetChain(ctx, destination, {
    drive,
    cabCutoffHz: palmMute ? 2300 : 3650,
    outputGain: palmMute ? 0.54 : 0.42,
  });

  const sumGain = ctx.createGain();
  const perNoteScale = Math.min(0.55, 1.05 / Math.sqrt(midiNotes.length));
  sumGain.gain.setValueAtTime(0.0001, time);
  sumGain.gain.linearRampToValueAtTime(velocity * perNoteScale, time + 0.006);
  if (palmMute) {
    sumGain.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, velocity * perNoteScale * 0.22),
      time + duration * 0.45,
    );
    sumGain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.05);
  } else {
    sumGain.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, velocity * perNoteScale * 0.56),
      time + duration * 0.6,
    );
    sumGain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.22);
  }

  const preLpf = ctx.createBiquadFilter();
  preLpf.type = "lowpass";
  preLpf.frequency.setValueAtTime(palmMute ? 1300 : 4200, time);
  preLpf.frequency.exponentialRampToValueAtTime(
    palmMute ? 280 : 1200,
    time + Math.min(1.2, duration * 0.85),
  );

  sumGain.connect(preLpf);
  preLpf.connect(cab.input);

  const stopAt = time + duration + (palmMute ? 0.08 : 0.28);
  const nodes: AudioScheduledSourceNode[] = [];

  midiNotes.forEach((midi, idx) => {
    const noteStart = time + idx * 0.009;
    const freq = midiToFrequency(midi);
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, noteStart);
    osc.detune.setValueAtTime(idx % 2 === 0 ? -3.5 : 3.5, noteStart);
    osc.connect(sumGain);
    osc.start(noteStart);
    osc.stop(stopAt);
    nodes.push(osc);
  });

  // Pick attack across strings
  const pick = ctx.createBufferSource();
  pick.buffer = getMetalNoiseBuffer(ctx);
  const pickBp = ctx.createBiquadFilter();
  pickBp.type = "bandpass";
  pickBp.frequency.setValueAtTime(2200, time);
  pickBp.Q.setValueAtTime(1.4, time);
  const pickGain = ctx.createGain();
  pickGain.gain.setValueAtTime(velocity * 0.34, time);
  pickGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.024);

  pick.connect(pickBp);
  pickBp.connect(pickGain);
  pickGain.connect(cab.input);
  pick.start(time);
  pick.stop(time + 0.03);
  nodes.push(pick);

  const cleanupMs = Math.max(150, (stopAt - ctx.currentTime + 0.15) * 1000);
  window.setTimeout(() => {
    cab.disconnect();
    try {
      sumGain.disconnect();
      preLpf.disconnect();
    } catch {
      // ignore
    }
  }, cleanupMs);

  return nodes;
}

/**
 * Convenience helper for Drop A 1-finger power chord barre (7th-6th-5th strings: Root + P5 + Octave).
 */
export function triggerDropAPowerChord(
  ctx: AudioContext,
  destination: AudioNode,
  rootMidi: number,
  options?: HighGainNoteOptions,
): AudioScheduledSourceNode[] {
  return triggerHighGainChord(
    ctx,
    destination,
    [rootMidi, rootMidi + 7, rootMidi + 12],
    options,
  );
}
