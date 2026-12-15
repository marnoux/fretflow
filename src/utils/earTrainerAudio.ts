import type { PitchClass } from "../types/scalePlayer";
import type {
  DroneMode,
  EarTrainerInstrument,
  EarTrainerTuning,
  ScaleDegreeSemitone,
} from "../types/earTrainer";
import { createAudioContext } from "./audioSynth";
import { unlockAudioContext } from "./iosAudioSession";
import {
  createGuitarCabinetChain,
  triggerHighGainNote,
  type GuitarCabinetChain,
} from "./metalAudioDsp";
import {
  degreeToFrequency,
  getCleanDroneMidi,
  getCleanPromptBaseMidi,
  getResolutionPath,
  type GeneratedPromptNote,
} from "./earTrainerTheory";
import { midiToFrequency } from "./tunings";

function createSoftReverbImpulse(
  ctx: AudioContext,
  decaySeconds = 1.9,
): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * decaySeconds);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i += 1) {
      const t = i / length;
      const env = Math.pow(1 - t, 2.8);
      const white = Math.random() * 2 - 1;
      lp = lp * 0.72 + white * 0.28;
      data[i] = lp * env;
    }
  }
  return impulse;
}

function createNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 0.6);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

interface ActiveDroneHandle {
  rootPc: PitchClass;
  droneMode: DroneMode;
  tuning: EarTrainerTuning;
  groupGain: GainNode;
  stopNodes: AudioScheduledSourceNode[];
  cab?: GuitarCabinetChain;
}

export class EarTrainerAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private droneBus: GainNode | null = null;
  private noteBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private activeDrone: ActiveDroneHandle | null = null;
  private activeNoteCleanups: Set<() => void> = new Set();
  private sequenceTimers: Set<number> = new Set();
  private chugIntervalId: number | null = null;

  private globalMasterVolume = 0.75;
  private droneVolume = 0.55;
  private noteVolume = 0.85;
  private droneDuckFactor = 1.0;

  public unlock(): AudioContext | null {
    if (!this.ctx) {
      const ctx = createAudioContext();
      if (!ctx) {
        return null;
      }

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-14, ctx.currentTime);
      compressor.knee.setValueAtTime(20, ctx.currentTime);
      compressor.ratio.setValueAtTime(3.5, ctx.currentTime);
      compressor.attack.setValueAtTime(0.008, ctx.currentTime);
      compressor.release.setValueAtTime(0.22, ctx.currentTime);

      const masterGain = ctx.createGain();
      const droneBus = ctx.createGain();
      const noteBus = ctx.createGain();

      const dryBus = ctx.createGain();
      const wetBus = ctx.createGain();
      const convolver = ctx.createConvolver();
      convolver.buffer = createSoftReverbImpulse(ctx, 1.9);

      dryBus.gain.setValueAtTime(0.88, ctx.currentTime);
      wetBus.gain.setValueAtTime(0.24, ctx.currentTime);

      droneBus.connect(dryBus);
      droneBus.connect(convolver);
      noteBus.connect(dryBus);
      noteBus.connect(convolver);

      convolver.connect(wetBus);
      dryBus.connect(masterGain);
      wetBus.connect(masterGain);

      masterGain.connect(compressor);
      compressor.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.droneBus = droneBus;
      this.noteBus = noteBus;
      this.noiseBuffer = createNoiseBuffer(ctx);

      this.applyVolumes(this.droneVolume, this.noteVolume, this.globalMasterVolume);
    }

    return unlockAudioContext(this.ctx);
  }

  public applyVolumes(
    droneVolume: number,
    noteVolume: number,
    globalMasterVolume: number,
  ): void {
    this.droneVolume = Math.max(0, Math.min(1, droneVolume));
    this.noteVolume = Math.max(0, Math.min(1, noteVolume));
    this.globalMasterVolume = Math.max(0, Math.min(1, globalMasterVolume));

    if (!this.ctx || !this.masterGain || !this.droneBus || !this.noteBus) {
      return;
    }

    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(
      Math.max(0, this.globalMasterVolume * 1.15),
      now,
      0.025,
    );
    this.droneBus.gain.setTargetAtTime(
      this.droneVolume * 0.42 * this.droneDuckFactor,
      now,
      0.04,
    );
    this.noteBus.gain.setTargetAtTime(this.noteVolume * 0.92, now, 0.025);
  }

  /**
   * Smoothly lowers the tonic drone while spoken Pocket Mode answers play,
   * then restores full drone volume afterward.
   */
  public duckDrone(ducked: boolean): void {
    this.droneDuckFactor = ducked ? 0.34 : 1.0;
    if (!this.ctx || !this.droneBus) {
      return;
    }
    this.droneBus.gain.setTargetAtTime(
      this.droneVolume * 0.42 * this.droneDuckFactor,
      this.ctx.currentTime,
      0.06,
    );
  }

  public isDroneRunning(): boolean {
    return this.activeDrone !== null;
  }

  /**
   * Starts or smoothly crossfades the lush continuous tonic drone.
   */
  public startDrone(
    rootPc: PitchClass,
    droneMode: DroneMode,
    tuning: EarTrainerTuning,
  ): void {
    const ctx = this.unlock();
    if (!ctx || !this.droneBus) {
      return;
    }

    if (
      this.activeDrone &&
      this.activeDrone.rootPc === rootPc &&
      this.activeDrone.droneMode === droneMode &&
      this.activeDrone.tuning === tuning
    ) {
      return;
    }

    // Smoothly fade out any previous drone before crossfading in the new key
    this.fadeOutDrone(0.32);

    const now = ctx.currentTime;

    if (droneMode === "distorted-a") {
      // High-gain Drop A sustained amp drone (low A1 = MIDI 33, plus A2 harmonic weight)
      const lowMidi = rootPc >= 7 ? 24 + rootPc : 36 + rootPc; // G1(31)..F#2(42); A -> 33 (55Hz)
      const lowFreq = midiToFrequency(lowMidi);

      const groupGain = ctx.createGain();
      groupGain.gain.setValueAtTime(0.0001, now);
      groupGain.gain.linearRampToValueAtTime(0.95, now + 0.35);
      groupGain.connect(this.droneBus);

      const cab = createGuitarCabinetChain(ctx, groupGain, {
        drive: 42,
        cabCutoffHz: 2500,
        outputGain: 0.42,
      });

      const breatheLpf = ctx.createBiquadFilter();
      breatheLpf.type = "lowpass";
      breatheLpf.frequency.setValueAtTime(920, now);
      breatheLpf.Q.setValueAtTime(0.8, now);
      breatheLpf.connect(cab.input);

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = "sine";
      lfo.frequency.setValueAtTime(0.18, now);
      lfoGain.gain.setValueAtTime(140, now);
      lfo.connect(lfoGain);
      lfoGain.connect(breatheLpf.frequency);

      const sawLowA = ctx.createOscillator();
      const sawLowB = ctx.createOscillator();
      const octSaw = ctx.createOscillator();
      const subSine = ctx.createOscillator();

      sawLowA.type = "sawtooth";
      sawLowB.type = "sawtooth";
      octSaw.type = "sawtooth";
      subSine.type = "sine";

      sawLowA.frequency.setValueAtTime(lowFreq, now);
      sawLowB.frequency.setValueAtTime(lowFreq, now);
      sawLowA.detune.setValueAtTime(-5, now);
      sawLowB.detune.setValueAtTime(5, now);
      octSaw.frequency.setValueAtTime(lowFreq * 2, now);
      subSine.frequency.setValueAtTime(lowFreq, now);

      const lowMix = ctx.createGain();
      lowMix.gain.setValueAtTime(0.55, now);
      const octMix = ctx.createGain();
      octMix.gain.setValueAtTime(0.32, now);
      const subMix = ctx.createGain();
      subMix.gain.setValueAtTime(0.34, now);

      sawLowA.connect(lowMix);
      sawLowB.connect(lowMix);
      lowMix.connect(breatheLpf);

      octSaw.connect(octMix);
      octMix.connect(breatheLpf);

      subSine.connect(subMix);
      subMix.connect(groupGain);

      const stopNodes: AudioScheduledSourceNode[] = [
        lfo,
        sawLowA,
        sawLowB,
        octSaw,
        subSine,
      ];
      stopNodes.forEach((n) => n.start(now));

      this.activeDrone = {
        rootPc,
        droneMode,
        tuning,
        groupGain,
        stopNodes,
        cab,
      };
      return;
    }

    const droneMidi = getCleanDroneMidi(rootPc);
    const rootFreq = midiToFrequency(droneMidi);

    const groupGain = ctx.createGain();
    groupGain.gain.setValueAtTime(0.0001, now);
    groupGain.gain.linearRampToValueAtTime(1.0, now + 0.42);
    groupGain.connect(this.droneBus);

    // Master lowpass with slow organic breathing LFO so the drone never fatigues the ear
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.max(380, rootFreq * 3.4), now);
    filter.Q.setValueAtTime(0.65, now);
    filter.connect(groupGain);

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = "sine";
    lfo.frequency.setValueAtTime(0.11, now);
    lfoGain.gain.setValueAtTime(Math.max(40, rootFreq * 0.55), now);
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    const stopNodes: AudioScheduledSourceNode[] = [lfo];

    // Layer 1: Grounding sub-octave sine (gentle warmth)
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = "sine";
    subOsc.frequency.setValueAtTime(rootFreq * 0.5, now);
    subGain.gain.setValueAtTime(0.24, now);
    subOsc.connect(subGain);
    subGain.connect(groupGain);
    stopNodes.push(subOsc);

    // Layer 2: Primary tonic triangle
    const rootTri = ctx.createOscillator();
    const rootTriGain = ctx.createGain();
    rootTri.type = "triangle";
    rootTri.frequency.setValueAtTime(rootFreq, now);
    rootTriGain.gain.setValueAtTime(0.42, now);
    rootTri.connect(rootTriGain);
    rootTriGain.connect(filter);
    stopNodes.push(rootTri);

    // Layer 3: Gently detuned cello/tanpura saw pair
    const sawA = ctx.createOscillator();
    const sawB = ctx.createOscillator();
    const sawGain = ctx.createGain();
    sawA.type = "sawtooth";
    sawB.type = "sawtooth";
    sawA.frequency.setValueAtTime(rootFreq, now);
    sawB.frequency.setValueAtTime(rootFreq, now);
    sawA.detune.setValueAtTime(-4.5, now);
    sawB.detune.setValueAtTime(4.5, now);
    sawGain.gain.setValueAtTime(0.14, now);
    sawA.connect(sawGain);
    sawB.connect(sawGain);
    sawGain.connect(filter);
    stopNodes.push(sawA, sawB);

    // Layer 4: Soft upper octave shimmer (very subtle clarity on phone speakers)
    const octSine = ctx.createOscillator();
    const octGain = ctx.createGain();
    octSine.type = "sine";
    octSine.frequency.setValueAtTime(rootFreq * 2, now);
    octGain.gain.setValueAtTime(0.09, now);
    octSine.connect(octGain);
    octGain.connect(filter);
    stopNodes.push(octSine);

    // Layer 5: Optional Pure Fifth layer for lush tanpura-like openness
    if (droneMode === "root-fifth") {
      const fifthFreq =
        tuning === "just" ? rootFreq * 1.5 : midiToFrequency(droneMidi + 7);
      const fifthOsc = ctx.createOscillator();
      const fifthGain = ctx.createGain();
      fifthOsc.type = "triangle";
      fifthOsc.frequency.setValueAtTime(fifthFreq, now);
      fifthGain.gain.setValueAtTime(0.16, now);
      fifthOsc.connect(fifthGain);
      fifthGain.connect(filter);
      stopNodes.push(fifthOsc);
    }

    stopNodes.forEach((n) => n.start(now));

    this.activeDrone = {
      rootPc,
      droneMode,
      tuning,
      groupGain,
      stopNodes,
    };
  }

  public stopDrone(fadeSeconds = 0.25): void {
    this.fadeOutDrone(fadeSeconds);
  }

  private fadeOutDrone(fadeSeconds: number): void {
    const drone = this.activeDrone;
    const ctx = this.ctx;
    this.activeDrone = null;
    if (!drone || !ctx) {
      return;
    }

    try {
      const now = ctx.currentTime;
      drone.groupGain.gain.cancelScheduledValues(now);
      drone.groupGain.gain.setValueAtTime(
        Math.max(0.0001, drone.groupGain.gain.value),
        now,
      );
      drone.groupGain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + fadeSeconds,
      );
      window.setTimeout(() => {
        drone.stopNodes.forEach((n) => {
          try {
            n.stop();
          } catch {
            // ignore
          }
        });
        drone.cab?.disconnect();
        try {
          drone.groupGain.disconnect();
        } catch {
          // ignore
        }
      }, Math.ceil((fadeSeconds + 0.08) * 1000));
    } catch {
      // ignore cleanup race
    }
  }

  public stopActiveNotes(): void {
    this.sequenceTimers.forEach((id) => window.clearTimeout(id));
    this.sequenceTimers.clear();
    this.activeNoteCleanups.forEach((fn) => fn());
    this.activeNoteCleanups.clear();
  }

  /**
   * Plays a single scale degree over the current key using the selected instrument & tuning.
   */
  public playDegree(
    rootPc: PitchClass,
    semitone: ScaleDegreeSemitone,
    options?: {
      octaveOffset?: number;
      instrument?: EarTrainerInstrument;
      tuning?: EarTrainerTuning;
      duration?: number;
      velocity?: number;
      time?: number;
      stopPrevious?: boolean;
    },
  ): void {
    const ctx = this.unlock();
    if (!ctx || !this.noteBus) {
      return;
    }

    if (options?.stopPrevious) {
      this.stopActiveNotes();
    }

    const baseMidi = getCleanPromptBaseMidi(rootPc);
    const octaveOffset = options?.octaveOffset ?? 0;
    const tuning = options?.tuning ?? "equal";
    const instrument = options?.instrument ?? "warm";
    const duration = options?.duration ?? 1.45;
    const velocity = options?.velocity ?? 0.85;
    const startTime = options?.time ?? ctx.currentTime + 0.006;

    const freq = degreeToFrequency(baseMidi, semitone, octaveOffset, tuning);

    const voiceGain = ctx.createGain();
    voiceGain.gain.setValueAtTime(1, startTime);
    voiceGain.connect(this.noteBus);

    let nodes: AudioScheduledSourceNode[];
    switch (instrument) {
      case "piano":
        nodes = this.triggerPiano(ctx, voiceGain, freq, startTime, duration, velocity * 0.44);
        break;
      case "guitar":
        nodes = this.triggerGuitar(ctx, voiceGain, freq, startTime, duration, velocity * 0.42);
        break;
      case "high-gain":
        nodes = triggerHighGainNote(ctx, voiceGain, freq, {
          time: startTime,
          duration,
          velocity: velocity * 0.78,
        });
        break;
      case "flute":
        nodes = this.triggerFlute(ctx, voiceGain, freq, startTime, duration, velocity * 0.38);
        break;
      case "strings":
        nodes = this.triggerStrings(ctx, voiceGain, freq, startTime, duration, velocity * 0.32);
        break;
      case "choir":
        nodes = this.triggerChoir(ctx, voiceGain, freq, startTime, duration, velocity * 0.45);
        break;
      case "warm":
      default:
        nodes = this.triggerWarmSynth(ctx, voiceGain, freq, startTime, duration, velocity * 0.44);
        break;
    }

    const cleanup = () => {
      try {
        const now = ctx.currentTime;
        voiceGain.gain.cancelScheduledValues(now);
        voiceGain.gain.setValueAtTime(
          Math.max(0.0001, voiceGain.gain.value),
          now,
        );
        voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
        nodes.forEach((n) => {
          try {
            n.stop(now + 0.055);
          } catch {
            // already stopped
          }
        });
        window.setTimeout(() => {
          try {
            voiceGain.disconnect();
          } catch {
            // ignore
          }
        }, 80);
      } catch {
        // ignore
      }
    };

    this.activeNoteCleanups.add(cleanup);
    const cleanupMs = Math.max(
      200,
      (startTime - ctx.currentTime + duration + 0.65) * 1000,
    );
    const timerId = window.setTimeout(() => {
      this.sequenceTimers.delete(timerId);
      this.activeNoteCleanups.delete(cleanup);
      try {
        voiceGain.disconnect();
      } catch {
        // ignore
      }
    }, cleanupMs);
    this.sequenceTimers.add(timerId);
  }

  /**
   * Plays a multi-note melodic sequence over the tonic drone with optional synced visual callbacks.
   */
  public playMelody(
    rootPc: PitchClass,
    notes: readonly GeneratedPromptNote[],
    options?: {
      instrument?: EarTrainerInstrument;
      tuning?: EarTrainerTuning;
      tempoBpm?: number;
      stopPrevious?: boolean;
      onStep?: (index: number) => void;
      onComplete?: () => void;
    },
  ): number {
    const ctx = this.unlock();
    if (!ctx || notes.length === 0) {
      return 0;
    }

    if (options?.stopPrevious !== false) {
      this.stopActiveNotes();
    }

    const bpm = Math.max(60, Math.min(160, options?.tempoBpm ?? 96));
    const stepSec = 60 / bpm;
    const startAt = ctx.currentTime + 0.04;

    notes.forEach((note, idx) => {
      const noteTime = startAt + idx * stepSec;
      const isLast = idx === notes.length - 1;
      this.playDegree(rootPc, note.semitone, {
        octaveOffset: note.octaveOffset,
        instrument: options?.instrument,
        tuning: options?.tuning,
        time: noteTime,
        duration: isLast ? Math.max(1.25, stepSec * 1.9) : stepSec * 1.18,
        velocity: isLast ? 0.88 : 0.82,
        stopPrevious: false,
      });

      if (options?.onStep) {
        const delayMs = Math.max(0, (noteTime - ctx.currentTime) * 1000);
        const tId = window.setTimeout(() => {
          this.sequenceTimers.delete(tId);
          options.onStep?.(idx);
        }, delayMs);
        this.sequenceTimers.add(tId);
      }
    });

    const totalSec = notes.length * stepSec + 0.35;
    if (options?.onComplete) {
      const endMs = Math.max(100, (startAt + totalSec - ctx.currentTime) * 1000);
      const endId = window.setTimeout(() => {
        this.sequenceTimers.delete(endId);
        options.onComplete?.();
      }, endMs);
      this.sequenceTimers.add(endId);
    }

    return Math.round(totalSec * 1000);
  }

  /**
   * Plays a degree resolving step-by-step back home to the tonic (1).
   */
  public playResolution(
    rootPc: PitchClass,
    semitone: ScaleDegreeSemitone,
    options?: {
      octaveOffset?: number;
      instrument?: EarTrainerInstrument;
      tuning?: EarTrainerTuning;
      onStep?: (semitone: ScaleDegreeSemitone) => void;
      onComplete?: () => void;
    },
  ): void {
    const baseOct = options?.octaveOffset ?? 0;
    const path = getResolutionPath(semitone).map((step) => ({
      semitone: step.semitone,
      octaveOffset: baseOct + step.octaveOffset,
    }));
    this.playMelody(rootPc, path, {
      instrument: options?.instrument,
      tuning: options?.tuning,
      tempoBpm: 112,
      stopPrevious: true,
      onStep: (idx) => {
        const step = path[idx];
        if (step) {
          options?.onStep?.(step.semitone);
        }
      },
      onComplete: options?.onComplete,
    });
  }

  /**
   * Brief warm tonic anchor cadence (1 -> 5 -> 1) when establishing a new key.
   */
  public playTonicCadence(
    rootPc: PitchClass,
    options?: {
      instrument?: EarTrainerInstrument;
      tuning?: EarTrainerTuning;
    },
  ): void {
    const ctx = this.unlock();
    if (!ctx) return;
    const notes: GeneratedPromptNote[] = [
      { semitone: 0, octaveOffset: 0 },
      { semitone: 7, octaveOffset: 0 },
      { semitone: 0, octaveOffset: 1 },
    ];
    this.playMelody(rootPc, notes, {
      instrument: options?.instrument ?? "warm",
      tuning: options?.tuning ?? "equal",
      tempoBpm: 138,
      stopPrevious: false,
    });
  }

  // --- 6 Expressive Instrument Voices ---

  private triggerWarmSynth(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    duration: number,
    level: number,
  ): AudioScheduledSourceNode[] {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const osc3 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = "sine";
    osc1.frequency.setValueAtTime(freq, time);
    osc2.type = "triangle";
    osc2.frequency.setValueAtTime(freq * 2, time);
    osc3.type = "sine";
    osc3.frequency.setValueAtTime(freq * 3, time);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.18, time);
    g2.gain.exponentialRampToValueAtTime(0.025, time + Math.min(0.75, duration));

    const g3 = ctx.createGain();
    g3.gain.setValueAtTime(0.06, time);
    g3.gain.exponentialRampToValueAtTime(0.005, time + Math.min(0.32, duration));

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(5400, freq * 6.5), time);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(460, freq * 2.2),
      time + duration,
    );

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.014);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, level * 0.42),
      time + duration * 0.68,
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.3);

    osc1.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    osc3.connect(g3);
    g3.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc1.start(time);
    osc2.start(time);
    osc3.start(time);
    osc1.stop(time + duration + 0.35);
    osc2.stop(time + duration + 0.35);
    osc3.stop(time + duration + 0.35);
    return [osc1, osc2, osc3];
  }

  private triggerPiano(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    duration: number,
    level: number,
  ): AudioScheduledSourceNode[] {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const osc3 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = "triangle";
    osc2.type = "sine";
    osc3.type = "sine";
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 2, time);
    osc3.frequency.setValueAtTime(freq * 3, time);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.34, time);
    g2.gain.exponentialRampToValueAtTime(0.04, time + Math.min(0.55, duration));

    const g3 = ctx.createGain();
    g3.gain.setValueAtTime(0.15, time);
    g3.gain.exponentialRampToValueAtTime(0.01, time + Math.min(0.24, duration));

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(7200, freq * 8.5), time);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(480, freq * 2.1),
      time + duration,
    );

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.005);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, level * 0.24),
      time + duration * 0.58,
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.25);

    osc1.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    osc3.connect(g3);
    g3.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc1.start(time);
    osc2.start(time);
    osc3.start(time);
    osc1.stop(time + duration + 0.3);
    osc2.stop(time + duration + 0.3);
    osc3.stop(time + duration + 0.3);
    return [osc1, osc2, osc3];
  }

  private triggerGuitar(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    duration: number,
    level: number,
  ): AudioScheduledSourceNode[] {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = "sawtooth";
    osc1.frequency.setValueAtTime(freq, time);
    osc2.type = "triangle";
    osc2.frequency.setValueAtTime(freq * 2, time);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.22, time);
    g2.gain.exponentialRampToValueAtTime(0.02, time + 0.35);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(6800, Math.max(1500, freq * 9)), time);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(300, freq * 2.1),
      time + Math.min(1.0, duration * 0.8),
    );
    filter.Q.setValueAtTime(1.1, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, level * 0.28),
      time + duration * 0.55,
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.2);

    osc1.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + duration + 0.25);
    osc2.stop(time + duration + 0.25);

    const nodes: AudioScheduledSourceNode[] = [osc1, osc2];

    if (this.noiseBuffer) {
      const pick = ctx.createBufferSource();
      pick.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(2700, time);
      bp.Q.setValueAtTime(1.4, time);
      const pg = ctx.createGain();
      pg.gain.setValueAtTime(level * 0.25, time);
      pg.gain.exponentialRampToValueAtTime(0.0001, time + 0.018);

      pick.connect(bp);
      bp.connect(pg);
      pg.connect(dest);
      pick.start(time);
      pick.stop(time + 0.025);
      nodes.push(pick);
    }
    return nodes;
  }

  private triggerFlute(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    duration: number,
    level: number,
  ): AudioScheduledSourceNode[] {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    const gain = ctx.createGain();

    osc1.type = "sine";
    osc1.frequency.setValueAtTime(freq, time);
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(freq * 2, time);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.11, time);

    // Expressive gentle vibrato blooming after initial onset
    vib.type = "sine";
    vib.frequency.setValueAtTime(5.1, time);
    vibGain.gain.setValueAtTime(0.0001, time);
    vibGain.gain.linearRampToValueAtTime(freq * 0.0055, time + Math.min(0.45, duration * 0.45));
    vib.connect(vibGain);
    vibGain.connect(osc1.frequency);

    const attack = Math.min(0.11, duration * 0.16);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(level, time + attack);
    gain.gain.setValueAtTime(level * 0.88, time + Math.max(attack, duration * 0.82));
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.25);

    osc1.connect(gain);
    osc2.connect(g2);
    g2.connect(gain);
    gain.connect(dest);

    osc1.start(time);
    osc2.start(time);
    vib.start(time);
    osc1.stop(time + duration + 0.3);
    osc2.stop(time + duration + 0.3);
    vib.stop(time + duration + 0.3);

    const nodes: AudioScheduledSourceNode[] = [osc1, osc2, vib];

    // Subtle breath chiff at attack
    if (this.noiseBuffer) {
      const breath = ctx.createBufferSource();
      breath.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(Math.min(4200, freq * 3.5), time);
      bp.Q.setValueAtTime(2.5, time);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.0001, time);
      bg.gain.linearRampToValueAtTime(level * 0.09, time + 0.04);
      bg.gain.exponentialRampToValueAtTime(0.0001, time + Math.min(0.28, duration * 0.4));

      breath.connect(bp);
      bp.connect(bg);
      bg.connect(dest);
      breath.start(time);
      breath.stop(time + 0.32);
      nodes.push(breath);
    }

    return nodes;
  }

  private triggerStrings(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    duration: number,
    level: number,
  ): AudioScheduledSourceNode[] {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const osc3 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = "sawtooth";
    osc2.type = "sawtooth";
    osc3.type = "triangle";
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);
    osc3.frequency.setValueAtTime(freq, time);
    osc1.detune.setValueAtTime(-7, time);
    osc2.detune.setValueAtTime(7, time);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(3400, freq * 4.2), time);
    filter.Q.setValueAtTime(0.9, time);

    const attack = Math.min(0.22, duration * 0.25);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(level, time + attack);
    gain.gain.setValueAtTime(level * 0.92, time + Math.max(attack, duration * 0.8));
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.38);

    osc1.connect(filter);
    osc2.connect(filter);
    osc3.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc1.start(time);
    osc2.start(time);
    osc3.start(time);
    osc1.stop(time + duration + 0.42);
    osc2.stop(time + duration + 0.42);
    osc3.stop(time + duration + 0.42);
    return [osc1, osc2, osc3];
  }

  private triggerChoir(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    duration: number,
    level: number,
  ): AudioScheduledSourceNode[] {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const f1 = ctx.createBiquadFilter();
    const f2 = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = "sawtooth";
    osc2.type = "triangle";
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);
    osc1.detune.setValueAtTime(-5, time);
    osc2.detune.setValueAtTime(5, time);

    // Parallel warm vocal "Ooh/Aah" formants
    f1.type = "bandpass";
    f1.frequency.setValueAtTime(460, time);
    f1.Q.setValueAtTime(3.2, time);

    f2.type = "bandpass";
    f2.frequency.setValueAtTime(980, time);
    f2.Q.setValueAtTime(4.0, time);

    const f1Gain = ctx.createGain();
    f1Gain.gain.setValueAtTime(1.2, time);
    const f2Gain = ctx.createGain();
    f2Gain.gain.setValueAtTime(0.65, time);

    // Subtle pure sine fundamental keeps pitch crystal-clear
    const fund = ctx.createOscillator();
    const fundGain = ctx.createGain();
    fund.type = "sine";
    fund.frequency.setValueAtTime(freq, time);
    fundGain.gain.setValueAtTime(0.32, time);

    const attack = Math.min(0.24, duration * 0.25);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(level, time + attack);
    gain.gain.setValueAtTime(level * 0.9, time + Math.max(attack, duration * 0.8));
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.42);

    osc1.connect(f1);
    osc2.connect(f1);
    osc1.connect(f2);
    osc2.connect(f2);
    f1.connect(f1Gain);
    f2.connect(f2Gain);
    f1Gain.connect(gain);
    f2Gain.connect(gain);

    fund.connect(fundGain);
    fundGain.connect(gain);
    gain.connect(dest);

    osc1.start(time);
    osc2.start(time);
    fund.start(time);
    osc1.stop(time + duration + 0.46);
    osc2.stop(time + duration + 0.46);
    fund.stop(time + duration + 0.46);
    return [osc1, osc2, fund];
  }

  /**
   * Plays a single high-gain metal fret (0..12) on an open tonic string
   * (defaults to Drop A: A1=33 for chug/low 7th, A2=45 for articulate 5th-string intervals).
   */
  public playMetalFretNote(
    rootPc: PitchClass,
    fret: number,
    options?: {
      register?: "low-7th" | "mid-5th";
      palmMute?: boolean;
      duration?: number;
      velocity?: number;
      time?: number;
      stopPrevious?: boolean;
    },
  ): void {
    const ctx = this.unlock();
    if (!ctx || !this.noteBus) {
      return;
    }
    if (options?.stopPrevious) {
      this.stopActiveNotes();
    }

    const lowRootMidi = rootPc >= 7 ? 24 + rootPc : 36 + rootPc; // A -> 33 (A1)
    const baseMidi =
      options?.register === "low-7th" ? lowRootMidi : lowRootMidi + 12; // A2 = 45
    const midi = baseMidi + fret;
    const freq = midiToFrequency(midi);
    const startTime = options?.time ?? ctx.currentTime + 0.005;
    const palmMute = Boolean(options?.palmMute);
    const duration = palmMute
      ? (options?.duration ?? 0.16)
      : (options?.duration ?? 1.45);
    const velocity = options?.velocity ?? 0.86;

    const voiceGain = ctx.createGain();
    voiceGain.gain.setValueAtTime(1, startTime);
    voiceGain.connect(this.noteBus);

    const nodes = triggerHighGainNote(ctx, voiceGain, freq, {
      time: startTime,
      duration,
      velocity,
      palmMute,
    });

    const cleanup = () => {
      try {
        const now = ctx.currentTime;
        voiceGain.gain.cancelScheduledValues(now);
        voiceGain.gain.setValueAtTime(
          Math.max(0.0001, voiceGain.gain.value),
          now,
        );
        voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
        nodes.forEach((n) => {
          try {
            n.stop(now + 0.05);
          } catch {
            // ignore
          }
        });
        window.setTimeout(() => {
          try {
            voiceGain.disconnect();
          } catch {
            // ignore
          }
        }, 70);
      } catch {
        // ignore
      }
    };

    this.activeNoteCleanups.add(cleanup);
    const cleanupMs = Math.max(
      180,
      (startTime - ctx.currentTime + duration + 0.45) * 1000,
    );
    const timerId = window.setTimeout(() => {
      this.sequenceTimers.delete(timerId);
      this.activeNoteCleanups.delete(cleanup);
      try {
        voiceGain.disconnect();
      } catch {
        // ignore
      }
    }, cleanupMs);
    this.sequenceTimers.add(timerId);
  }

  /**
   * Starts a steady palm-muted open-string 8th-note chug pulse for testing intervals
   * in a realistic metal riff context.
   */
  public startChugPulse(
    rootPc: PitchClass,
    bpm = 120,
    onChug?: (pulseIdx: number) => void,
  ): void {
    this.stopChugPulse();
    const ctx = this.unlock();
    if (!ctx || !this.droneBus) {
      return;
    }

    const safeBpm = Math.max(70, Math.min(200, bpm));
    const eighthMs = (60 / safeBpm / 2) * 1000;
    const lowRootMidi = rootPc >= 7 ? 24 + rootPc : 36 + rootPc; // A1 = 33
    const lowFreq = midiToFrequency(lowRootMidi);
    let idx = 0;

    const fireChug = () => {
      const activeCtx = this.ctx;
      const dest = this.droneBus;
      if (!activeCtx || !dest) return;
      const accent = idx % 4 === 0 ? 0.92 : idx % 2 === 0 ? 0.72 : 0.58;
      triggerHighGainNote(activeCtx, dest, lowFreq, {
        time: activeCtx.currentTime + 0.01,
        duration: Math.min(0.18, eighthMs / 1000 * 0.72),
        velocity: accent,
        palmMute: true,
        drive: 56,
      });
      onChug?.(idx);
      idx += 1;
    };

    fireChug();
    this.chugIntervalId = window.setInterval(fireChug, eighthMs);
  }

  public stopChugPulse(): void {
    if (this.chugIntervalId !== null) {
      window.clearInterval(this.chugIntervalId);
      this.chugIntervalId = null;
    }
  }

  /**
   * Plays a Mood-Switch Riff Roulette pattern (alternating low open palm-muted chugs
   * and ringing fretted bucket notes) with synced step callbacks.
   */
  public playRiffRouletteSequence(
    rootPc: PitchClass,
    events: readonly {
      fret: number;
      palmMute: boolean;
      stepIndex: number | null;
    }[],
    options?: {
      bpm?: number;
      register?: "low-7th" | "mid-5th";
      onEventStep?: (eventIdx: number) => void;
      onComplete?: () => void;
    },
  ): void {
    const ctx = this.unlock();
    if (!ctx || events.length === 0) {
      return;
    }
    this.stopActiveNotes();

    const bpm = Math.max(75, Math.min(180, options?.bpm ?? 126));
    const eighthSec = 60 / bpm / 2;
    const startAt = ctx.currentTime + 0.04;
    let cursor = startAt;

    events.forEach((ev, idx) => {
      const evDur = ev.palmMute ? eighthSec : eighthSec * 2;
      this.playMetalFretNote(rootPc, ev.fret, {
        register: ev.palmMute ? "low-7th" : (options?.register ?? "mid-5th"),
        palmMute: ev.palmMute,
        time: cursor,
        duration: ev.palmMute ? eighthSec * 0.72 : evDur * 1.15,
        velocity: ev.palmMute ? 0.8 : 0.9,
        stopPrevious: false,
      });

      if (options?.onEventStep) {
        const delayMs = Math.max(0, (cursor - ctx.currentTime) * 1000);
        const tId = window.setTimeout(() => {
          this.sequenceTimers.delete(tId);
          options.onEventStep?.(idx);
        }, delayMs);
        this.sequenceTimers.add(tId);
      }

      cursor += evDur;
    });

    if (options?.onComplete) {
      const endMs = Math.max(120, (cursor - ctx.currentTime + 0.22) * 1000);
      const endId = window.setTimeout(() => {
        this.sequenceTimers.delete(endId);
        options.onComplete?.();
      }, endMs);
      this.sequenceTimers.add(endId);
    }
  }

  /**
   * Plays a sample-accurate Open-A Metal Pocket Mode interval prompt
   * (`0-0 → fret` palm-mute chug cue, `0 → fret` open anchor, or ringing
   * `fret` directly over a continuous distorted drone).
   */
  public playMetalPocketCue(
    rootPc: PitchClass,
    fret: number,
    options?: {
      backing?: "chug" | "drone" | "root-note";
      register?: "low-7th" | "mid-5th";
      onAnchorHit?: () => void;
      onTargetHit?: () => void;
    },
  ): { noteOnsetMs: number; durationMs: number } {
    const ctx = this.unlock();
    if (!ctx || !this.noteBus) {
      return { noteOnsetMs: 0, durationMs: 900 };
    }
    this.stopActiveNotes();

    const backing = options?.backing ?? "chug";
    const register = options?.register ?? "mid-5th";
    const startAt = ctx.currentTime + 0.035;
    let targetTime = startAt;

    if (backing === "chug") {
      // Two tight 132 BPM 8th-note palm-muted Open-A chugs leading into the interval
      const eighthSec = 60 / 132 / 2; // ~0.227s
      this.playMetalFretNote(rootPc, 0, {
        register: "low-7th",
        palmMute: true,
        time: startAt,
        duration: eighthSec * 0.72,
        velocity: 0.88,
        stopPrevious: false,
      });
      this.playMetalFretNote(rootPc, 0, {
        register: "low-7th",
        palmMute: true,
        time: startAt + eighthSec,
        duration: eighthSec * 0.72,
        velocity: 0.76,
        stopPrevious: false,
      });
      if (options?.onAnchorHit) {
        const a1 = window.setTimeout(() => {
          this.sequenceTimers.delete(a1);
          options.onAnchorHit?.();
        }, Math.max(0, Math.round((startAt - ctx.currentTime) * 1000)));
        const a2 = window.setTimeout(() => {
          this.sequenceTimers.delete(a2);
          options.onAnchorHit?.();
        }, Math.max(0, Math.round((startAt + eighthSec - ctx.currentTime) * 1000)));
        this.sequenceTimers.add(a1);
        this.sequenceTimers.add(a2);
      }
      targetTime = startAt + eighthSec * 2;
    } else if (backing === "root-note") {
      // Clean ringing open anchor followed by the target interval
      this.playMetalFretNote(rootPc, 0, {
        register: "low-7th",
        palmMute: false,
        time: startAt,
        duration: 0.44,
        velocity: 0.84,
        stopPrevious: false,
      });
      if (options?.onAnchorHit) {
        const a1 = window.setTimeout(() => {
          this.sequenceTimers.delete(a1);
          options.onAnchorHit?.();
        }, Math.max(0, Math.round((startAt - ctx.currentTime) * 1000)));
        this.sequenceTimers.add(a1);
      }
      targetTime = startAt + 0.5;
    }

    const noteDuration = 1.45;
    this.playMetalFretNote(rootPc, fret, {
      register,
      palmMute: false,
      time: targetTime,
      duration: noteDuration,
      velocity: 0.92,
      stopPrevious: false,
    });

    const noteOnsetMs = Math.max(0, Math.round((targetTime - ctx.currentTime) * 1000));
    if (options?.onTargetHit) {
      const hitId = window.setTimeout(() => {
        this.sequenceTimers.delete(hitId);
        options.onTargetHit?.();
      }, noteOnsetMs);
      this.sequenceTimers.add(hitId);
    }

    const durationMs = Math.max(
      700,
      Math.round((targetTime + noteDuration - ctx.currentTime) * 1000),
    );
    return { noteOnsetMs, durationMs };
  }

  /**
   * Replays a revealed Metal Sandbox interval and optionally resolves it back
   * home to Open 0 (frets 1..7) or Octave 12 (frets 8..11).
   */
  public playMetalPocketReveal(
    rootPc: PitchClass,
    fret: number,
    options?: {
      register?: "low-7th" | "mid-5th";
      resolve?: boolean;
      onStep?: (playedFret: number) => void;
    },
  ): number {
    const ctx = this.unlock();
    if (!ctx || !this.noteBus) {
      return 900;
    }
    this.stopActiveNotes();

    const register = options?.register ?? "mid-5th";
    const shouldResolve = Boolean(options?.resolve) && fret !== 12;
    const startAt = ctx.currentTime + 0.03;

    this.playMetalFretNote(rootPc, fret, {
      register,
      palmMute: false,
      time: startAt,
      duration: shouldResolve ? 0.72 : 1.15,
      velocity: 0.9,
      stopPrevious: false,
    });

    if (options?.onStep) {
      const firstMs = Math.max(0, (startAt - ctx.currentTime) * 1000);
      const t1 = window.setTimeout(() => {
        this.sequenceTimers.delete(t1);
        options.onStep?.(fret);
      }, firstMs);
      this.sequenceTimers.add(t1);
    }

    if (!shouldResolve) {
      return 1180;
    }

    const resolveFret = fret >= 8 ? 12 : 0;
    const resolveAt = startAt + 0.62;
    this.playMetalFretNote(rootPc, resolveFret, {
      register: resolveFret === 0 ? "low-7th" : register,
      palmMute: resolveFret === 0,
      time: resolveAt,
      duration: resolveFret === 0 ? 0.24 : 0.95,
      velocity: 0.88,
      stopPrevious: false,
    });

    if (options?.onStep) {
      const secondMs = Math.max(0, (resolveAt - ctx.currentTime) * 1000);
      const t2 = window.setTimeout(() => {
        this.sequenceTimers.delete(t2);
        options.onStep?.(resolveFret);
      }, secondMs);
      this.sequenceTimers.add(t2);
    }

    return resolveFret === 0 ? 1120 : 1480;
  }

  /**
   * Soft non-harsh confirmation cue when the user taps a fret on screen during
   * Metal Pocket Mode.
   */
  public playPocketFeedbackChime(isCorrect: boolean): void {
    const ctx = this.unlock();
    if (!ctx || !this.noteBus) {
      return;
    }
    const now = ctx.currentTime + 0.005;
    const freqs = isCorrect ? [880, 1318.51] : [293.66, 246.94];
    const step = isCorrect ? 0.065 : 0.08;

    freqs.forEach((freq, idx) => {
      const t = now + idx * step;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isCorrect ? "sine" : "triangle";
      osc.frequency.setValueAtTime(freq, t);

      const peak = isCorrect ? 0.14 : 0.11;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);

      osc.connect(gain);
      gain.connect(this.noteBus!);
      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // ignore
        }
      };
      osc.start(t);
      osc.stop(t + 0.21);
    });
  }

  public dispose(): void {
    this.stopChugPulse();
    this.stopActiveNotes();
    this.fadeOutDrone(0.08);
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
