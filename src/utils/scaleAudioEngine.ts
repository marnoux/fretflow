import type {
  BassMode,
  BeatSoundMode,
  ChordSoundPreset,
  DiatonicChord,
  FretboardSoundPreset,
  MixerState,
  PlayTimeSignature,
} from "../types/scalePlayer";
import { TIME_SIGNATURE_SPECS } from "./musicTheory";
import { midiToFrequency } from "./tunings";
import { createAudioContext, scheduleClickSound } from "./audioSynth";
import { unlockAudioContext } from "./iosAudioSession";
import {
  triggerDropAPowerChord,
  triggerHighGainChord,
  triggerHighGainNote,
} from "./metalAudioDsp";
import {
  isMetalGrooveId,
  scheduleMetalGrooveEighthPair,
} from "./metalGrooves";

export function dbToGain(db: number): number {
  if (db <= -36) {
    return 0;
  }
  return Math.pow(10, db / 20);
}

/**
 * Generates a smooth stereo algorithmic reverb impulse response buffer.
 */
function createReverbImpulse(
  ctx: AudioContext,
  decaySeconds: number,
): AudioBuffer {
  const safeDecay = Math.max(0.3, Math.min(4.0, decaySeconds));
  const length = Math.floor(ctx.sampleRate * safeDecay);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let ch = 0; ch < 2; ch += 1) {
    const channelData = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i += 1) {
      const t = i / length;
      const env = Math.pow(1 - t, 2.6);
      const white = Math.random() * 2 - 1;
      // Gentle one-pole lowpass for warm room tail
      lp = lp * 0.65 + white * 0.35;
      channelData[i] = lp * env;
    }
  }
  return impulse;
}

function createNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 0.45);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

export class ScaleAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private chordsGain: GainNode | null = null;
  private fretboardGain: GainNode | null = null;
  private beatGain: GainNode | null = null;

  private dryBus: GainNode | null = null;
  private wetBus: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastReverbDecay = 1.6;

  private activeChordCleanups: Set<() => void> = new Set();
  private activeScalePreviewCleanups: Set<() => void> = new Set();
  private mixer: MixerState;

  constructor(initialMixer: MixerState) {
    this.mixer = initialMixer;
  }

  public getContext(): AudioContext | null {
    return this.ctx;
  }

  public unlock(): AudioContext | null {
    if (!this.ctx) {
      const ctx = createAudioContext();
      if (!ctx) {
        return null;
      }

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-12, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(4, ctx.currentTime);
      compressor.attack.setValueAtTime(0.005, ctx.currentTime);
      compressor.release.setValueAtTime(0.18, ctx.currentTime);

      const masterGain = ctx.createGain();
      const chordsGain = ctx.createGain();
      const fretboardGain = ctx.createGain();
      const beatGain = ctx.createGain();

      const dryBus = ctx.createGain();
      const wetBus = ctx.createGain();
      const convolver = ctx.createConvolver();
      convolver.buffer = createReverbImpulse(ctx, this.mixer.reverbDecay);
      this.lastReverbDecay = this.mixer.reverbDecay;

      // Chords & fretboard route through dry + reverb send; beat stays punchy & dry
      chordsGain.connect(dryBus);
      chordsGain.connect(convolver);
      fretboardGain.connect(dryBus);
      fretboardGain.connect(convolver);

      convolver.connect(wetBus);
      dryBus.connect(masterGain);
      wetBus.connect(masterGain);
      beatGain.connect(masterGain);

      masterGain.connect(compressor);
      compressor.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.chordsGain = chordsGain;
      this.fretboardGain = fretboardGain;
      this.beatGain = beatGain;
      this.dryBus = dryBus;
      this.wetBus = wetBus;
      this.convolver = convolver;
      this.noiseBuffer = createNoiseBuffer(ctx);

      this.applyMixer(this.mixer, 1);
    }

    return unlockAudioContext(this.ctx);
  }

  public applyMixer(mixer: MixerState, globalMasterVolume = 1): void {
    this.mixer = mixer;
    if (
      !this.ctx ||
      !this.masterGain ||
      !this.chordsGain ||
      !this.fretboardGain ||
      !this.beatGain ||
      !this.dryBus ||
      !this.wetBus ||
      !this.convolver
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const masterLinear = mixer.masterMuted
      ? 0
      : Math.min(1.6, dbToGain(mixer.masterDb) * Math.max(0, globalMasterVolume));
    const chordsLinear = mixer.chordsMuted ? 0 : dbToGain(mixer.chordsDb);
    const fretboardLinear = mixer.fretboardMuted
      ? 0
      : dbToGain(mixer.fretboardDb);
    const beatLinear = mixer.beatMuted ? 0 : dbToGain(mixer.beatDb);

    this.masterGain.gain.setTargetAtTime(masterLinear, now, 0.015);
    this.chordsGain.gain.setTargetAtTime(chordsLinear, now, 0.015);
    this.fretboardGain.gain.setTargetAtTime(fretboardLinear, now, 0.015);
    this.beatGain.gain.setTargetAtTime(beatLinear, now, 0.015);

    const wetAmount = Math.max(0, Math.min(1, mixer.reverbMix / 100));
    this.dryBus.gain.setTargetAtTime(1 - wetAmount * 0.3, now, 0.02);
    this.wetBus.gain.setTargetAtTime(wetAmount * 0.65, now, 0.02);

    if (Math.abs(mixer.reverbDecay - this.lastReverbDecay) > 0.08) {
      this.lastReverbDecay = mixer.reverbDecay;
      this.convolver.buffer = createReverbImpulse(this.ctx, mixer.reverbDecay);
    }
  }

  public stopAllChords(): void {
    this.activeChordCleanups.forEach((fn) => fn());
    this.activeChordCleanups.clear();
  }

  public stopScalePreviewAudio(): void {
    this.activeScalePreviewCleanups.forEach((fn) => fn());
    this.activeScalePreviewCleanups.clear();
  }

  /**
   * Plays a single fretboard note using either Piano or Guitar voice.
   */
  public playFretNote(
    midi: number,
    options?: {
      time?: number;
      duration?: number;
      velocity?: number;
      sound?: FretboardSoundPreset;
      trackForScalePreview?: boolean;
    },
  ): void {
    const ctx = this.unlock();
    if (!ctx || !this.fretboardGain) {
      return;
    }

    const startTime = options?.time ?? ctx.currentTime + 0.004;
    const duration = options?.duration ?? 1.15;
    const velocity = options?.velocity ?? 0.85;
    const sound = options?.sound ?? this.mixer.fretboardSound;
    const freq = midiToFrequency(midi);

    let dest: AudioNode = this.fretboardGain;
    let voiceGain: GainNode | null = null;
    if (options?.trackForScalePreview) {
      voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(1, startTime);
      voiceGain.connect(this.fretboardGain);
      dest = voiceGain;
    }

    const nodes =
      sound === "high-gain"
        ? triggerHighGainNote(ctx, dest, freq, {
            time: startTime,
            duration,
            velocity: velocity * 0.78,
          })
        : sound === "guitar"
          ? this.triggerPluckedGuitarVoice(
              ctx,
              dest,
              freq,
              startTime,
              duration,
              velocity * 0.42,
            )
          : this.triggerPianoVoice(
              ctx,
              dest,
              freq,
              startTime,
              duration,
              velocity * 0.44,
            );

    if (options?.trackForScalePreview && voiceGain) {
      const capturedGain = voiceGain;
      const cleanup = () => {
        try {
          const now = ctx.currentTime;
          capturedGain.gain.cancelScheduledValues(now);
          capturedGain.gain.setValueAtTime(
            Math.max(0.0001, capturedGain.gain.value),
            now,
          );
          capturedGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
          nodes.forEach((n) => {
            try {
              n.stop(now + 0.035);
            } catch {
              // ignore already stopped
            }
          });
          window.setTimeout(() => {
            try {
              capturedGain.disconnect();
            } catch {
              // ignore
            }
          }, 60);
        } catch {
          // ignore
        }
      };
      this.activeScalePreviewCleanups.add(cleanup);
      const cleanupDelayMs = Math.max(
        150,
        (startTime - ctx.currentTime + duration + 0.4) * 1000,
      );
      window.setTimeout(() => {
        this.activeScalePreviewCleanups.delete(cleanup);
        try {
          capturedGain.disconnect();
        } catch {
          // ignore
        }
      }, cleanupDelayMs);
    }
  }

  /**
   * Plays a full chord with optional bass voice, respecting Note Mixer & Chord Sound.
   */
  public playChord(
    chord: DiatonicChord,
    options: {
      bassMode: BassMode;
      scaleRootMidi: number;
      bassOctaveUp?: boolean;
      time?: number;
      duration?: number;
      stopPrevious?: boolean;
    },
  ): void {
    const ctx = this.unlock();
    if (!ctx || !this.chordsGain) {
      return;
    }

    if (options.stopPrevious !== false) {
      this.stopAllChords();
    }

    const startTime = options.time ?? ctx.currentTime + 0.005;
    const duration = options.duration ?? 2.2;
    const sound: ChordSoundPreset = this.mixer.chordSound;
    const nm = this.mixer.noteMixer;

    const noteWeights = [
      nm.root / 100,
      nm.third / 100,
      nm.fifth / 100,
      nm.seventh / 100,
    ];

    const voiceGroupGain = ctx.createGain();
    voiceGroupGain.gain.setValueAtTime(1, startTime);
    voiceGroupGain.connect(this.chordsGain);

    const stopNodes: AudioScheduledSourceNode[] = [];

    const cleanup = () => {
      try {
        const now = ctx.currentTime;
        voiceGroupGain.gain.cancelScheduledValues(now);
        voiceGroupGain.gain.setValueAtTime(
          Math.max(0.0001, voiceGroupGain.gain.value),
          now,
        );
        voiceGroupGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
        window.setTimeout(() => {
          stopNodes.forEach((n) => {
            try {
              n.stop();
            } catch {
              // already stopped
            }
          });
          try {
            voiceGroupGain.disconnect();
          } catch {
            // already disconnected
          }
        }, 90);
      } catch {
        // ignore cleanup race
      }
    };

    this.activeChordCleanups.add(cleanup);

    // 1. Bass / Drone voice
    if (options.bassMode !== "none" && nm.drone > 0) {
      let bassMidi =
        options.bassMode === "static"
          ? options.scaleRootMidi
          : chord.bassMidi;
      if (options.bassOctaveUp) {
        bassMidi += 12;
      }
      const bassFreq = midiToFrequency(bassMidi);
      const bassLevel = (nm.drone / 100) * 0.34;
      const nodes = this.triggerWarmBassVoice(
        ctx,
        voiceGroupGain,
        bassFreq,
        startTime,
        duration,
        bassLevel,
      );
      stopNodes.push(...nodes);
    }

    // 2. Chord tones (Drop A power chords & high-gain sum notes into amp/cab stage for crunch)
    const chordMidis = chord.voicedMidi;
    const useDropAPowerBarre =
      chord.quality === "power" && (sound === "high-gain" || sound === "default");

    if (useDropAPowerBarre) {
      const hgNodes = triggerDropAPowerChord(
        ctx,
        voiceGroupGain,
        chord.bassMidi,
        {
          time: startTime,
          duration,
          velocity: 0.78,
        },
      );
      stopNodes.push(...hgNodes);
    } else if (sound === "high-gain") {
      // Drop chord voicing down an octave into chunky Drop A rhythm register when appropriate
      const activeMidis = chordMidis
        .filter((_, idx) => (noteWeights[Math.min(idx, noteWeights.length - 1)] ?? 0.85) > 0.005)
        .map((m) => (m >= 57 ? m - 12 : m));
      const hgNodes = triggerHighGainChord(
        ctx,
        voiceGroupGain,
        activeMidis.length > 0 ? activeMidis : chordMidis,
        {
          time: startTime,
          duration,
          velocity: 0.72,
        },
      );
      stopNodes.push(...hgNodes);
    } else {
      const strumStep = sound === "guitar" ? 0.022 : sound === "piano" ? 0.008 : 0.004;
      const baseLevel =
        chordMidis.length === 1
          ? 0.24
          : Math.min(0.22, 0.56 / Math.sqrt(chordMidis.length));

      chordMidis.forEach((midi, idx) => {
        const degreeWeight = noteWeights[Math.min(idx, noteWeights.length - 1)] ?? 0.85;
        if (degreeWeight <= 0.005) {
          return;
        }
        const noteTime = startTime + idx * strumStep;
        const freq = midiToFrequency(midi);
        const gainLevel = baseLevel * degreeWeight;

        let nodes: AudioScheduledSourceNode[];
        switch (sound) {
          case "pad":
            nodes = this.triggerPadVoice(
              ctx,
              voiceGroupGain,
              freq,
              noteTime,
              duration,
              gainLevel,
            );
            break;
          case "piano":
            nodes = this.triggerPianoVoice(
              ctx,
              voiceGroupGain,
              freq,
              noteTime,
              duration,
              gainLevel * 1.15,
            );
            break;
          case "guitar":
            nodes = this.triggerPluckedGuitarVoice(
              ctx,
              voiceGroupGain,
              freq,
              noteTime,
              duration,
              gainLevel * 1.25,
            );
            break;
          case "default":
          default:
            nodes = this.triggerElectricPianoVoice(
              ctx,
              voiceGroupGain,
              freq,
              noteTime,
              duration,
              gainLevel * 1.1,
            );
            break;
        }
        stopNodes.push(...nodes);
      });
    }

    // Auto-remove cleanup callback once chord finishes naturally
    const cleanupDelayMs = Math.max(
      200,
      (startTime - ctx.currentTime + duration + 0.5) * 1000,
    );
    window.setTimeout(() => {
      this.activeChordCleanups.delete(cleanup);
      try {
        voiceGroupGain.disconnect();
      } catch {
        // ignore
      }
    }, cleanupDelayMs);
  }

  /**
   * Schedules a single beat or subdivision pulse for Click or Drum Groove.
   */
  public scheduleBeatPulse(
    time: number,
    beatIndexInBar: number,
    isSubdivisionHalf: boolean,
    timeSignature: PlayTimeSignature,
    beatSound: BeatSoundMode,
    halfBeatDurationSec = 0.22,
  ): void {
    const ctx = this.ctx;
    const dest = this.beatGain;
    if (!ctx || !dest) {
      return;
    }

    if (isMetalGrooveId(beatSound)) {
      const eighthStep = beatIndexInBar * 2 + (isSubdivisionHalf ? 1 : 0);
      scheduleMetalGrooveEighthPair(
        ctx,
        dest,
        time,
        eighthStep,
        halfBeatDurationSec,
        beatSound,
      );
      return;
    }

    if (beatSound === "click") {
      if (isSubdivisionHalf) {
        return;
      }
      const spec = TIME_SIGNATURE_SPECS[timeSignature];
      if (beatIndexInBar === 0) {
        scheduleClickSound(ctx, dest, time, "downbeat");
      } else if (spec.accentBeats.includes(beatIndexInBar)) {
        scheduleClickSound(ctx, dest, time, "beat");
      } else {
        scheduleClickSound(
          ctx,
          dest,
          time,
          spec.denominator === 8 ? "subdivision" : "beat",
        );
      }
      return;
    }

    // Groove modes use 8th-note steps (for /4 meters) or beat steps (for 6/8)
    if (beatSound === "groove-4-4") {
      const eighthStep = beatIndexInBar * 2 + (isSubdivisionHalf ? 1 : 0); // 0..7
      const isDownbeat = eighthStep === 0;
      const isQuarter = eighthStep % 2 === 0;
      this.scheduleHiHat(
        ctx,
        dest,
        time,
        isDownbeat ? 0.9 : isQuarter ? 0.65 : 0.42,
        eighthStep === 7,
      );
      if (eighthStep === 0 || eighthStep === 4) {
        this.scheduleKick(ctx, dest, time, eighthStep === 0 ? 1.0 : 0.88);
      }
      if (eighthStep === 2 || eighthStep === 6) {
        this.scheduleSnare(ctx, dest, time, 0.92);
      }
      return;
    }

    if (beatSound === "groove-6-8") {
      if (isSubdivisionHalf) {
        return;
      }
      const step = beatIndexInBar % 6;
      const isStrong = step === 0 || step === 3;
      this.scheduleHiHat(ctx, dest, time, isStrong ? 0.88 : 0.44, step === 5);
      if (step === 0) {
        this.scheduleKick(ctx, dest, time, 1.0);
      } else if (step === 2) {
        this.scheduleKick(ctx, dest, time, 0.55);
      }
      if (step === 3) {
        this.scheduleSnare(ctx, dest, time, 0.9);
      }
      return;
    }

    // groove-7-4: Progressive 7/4 groove (4 + 3 feel across 14 eighth-note steps)
    const eighthStep = beatIndexInBar * 2 + (isSubdivisionHalf ? 1 : 0); // 0..13
    const isStrongHat = eighthStep === 0 || eighthStep === 8;
    const isQuarter = eighthStep % 2 === 0;
    this.scheduleHiHat(
      ctx,
      dest,
      time,
      isStrongHat ? 0.92 : isQuarter ? 0.65 : 0.4,
      eighthStep === 13,
    );
    if (
      eighthStep === 0 ||
      eighthStep === 6 ||
      eighthStep === 8 ||
      eighthStep === 11
    ) {
      this.scheduleKick(
        ctx,
        dest,
        time,
        eighthStep === 0 || eighthStep === 8 ? 1.0 : 0.78,
      );
    }
    if (eighthStep === 4 || eighthStep === 10 || eighthStep === 12) {
      this.scheduleSnare(ctx, dest, time, eighthStep === 12 ? 0.72 : 0.92);
    }
  }

  // --- Synth Voices ---

  private triggerElectricPianoVoice(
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

    osc1.type = "sine";
    osc1.frequency.setValueAtTime(freq, time);
    osc2.type = "triangle";
    osc2.frequency.setValueAtTime(freq * 2, time);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.22, time);
    osc2Gain.gain.exponentialRampToValueAtTime(0.03, time + Math.min(0.6, duration));

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(5000, freq * 6), time);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(400, freq * 2.1),
      time + duration,
    );

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, level * 0.35),
      time + duration * 0.65,
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.25);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + duration + 0.3);
    osc2.stop(time + duration + 0.3);
    return [osc1, osc2];
  }

  private triggerPadVoice(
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
    osc2.type = "triangle";
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);
    osc1.detune.setValueAtTime(-6, time);
    osc2.detune.setValueAtTime(6, time);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.max(520, freq * 2.6), time);
    filter.Q.setValueAtTime(0.7, time);

    const attack = Math.min(0.28, duration * 0.22);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(level * 0.72, time + attack);
    gain.gain.setValueAtTime(level * 0.68, time + Math.max(attack, duration * 0.85));
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.45);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + duration + 0.5);
    osc2.stop(time + duration + 0.5);
    return [osc1, osc2];
  }

  private triggerPianoVoice(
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
    g2.gain.setValueAtTime(0.32, time);
    g2.gain.exponentialRampToValueAtTime(0.04, time + Math.min(0.5, duration));

    const g3 = ctx.createGain();
    g3.gain.setValueAtTime(0.14, time);
    g3.gain.exponentialRampToValueAtTime(0.01, time + Math.min(0.22, duration));

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(6800, freq * 8), time);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(480, freq * 2.2),
      time + duration,
    );

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.005);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, level * 0.25),
      time + duration * 0.55,
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.2);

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
    osc1.stop(time + duration + 0.25);
    osc2.stop(time + duration + 0.25);
    osc3.stop(time + duration + 0.25);
    return [osc1, osc2, osc3];
  }

  private triggerPluckedGuitarVoice(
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

    // Sawtooth + subtle octave-shifted triangle approximates plucked string harmonics cleanly even at low A1 (55Hz)
    osc1.type = "sawtooth";
    osc1.frequency.setValueAtTime(freq, time);

    osc2.type = "triangle";
    osc2.frequency.setValueAtTime(freq * 2, time);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.24, time);
    osc2Gain.gain.exponentialRampToValueAtTime(0.02, time + 0.35);

    filter.type = "lowpass";
    // Brighter initial pluck transient that damps naturally like a guitar string
    const startCutoff = Math.min(7200, Math.max(1400, freq * 9));
    const endCutoff = Math.max(260, freq * 2.2);
    filter.frequency.setValueAtTime(startCutoff, time);
    filter.frequency.exponentialRampToValueAtTime(
      endCutoff,
      time + Math.min(0.95, duration * 0.8),
    );
    filter.Q.setValueAtTime(1.1, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, level * 0.28),
      time + duration * 0.5,
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.16);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + duration + 0.2);
    osc2.stop(time + duration + 0.2);

    const nodes: AudioScheduledSourceNode[] = [osc1, osc2];

    // Tiny pick attack noise burst
    if (this.noiseBuffer) {
      const pick = ctx.createBufferSource();
      pick.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(2800, time);
      bp.Q.setValueAtTime(1.5, time);
      const pickGain = ctx.createGain();
      pickGain.gain.setValueAtTime(level * 0.28, time);
      pickGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.018);

      pick.connect(bp);
      bp.connect(pickGain);
      pickGain.connect(dest);
      pick.start(time);
      pick.stop(time + 0.025);
      nodes.push(pick);
    }

    return nodes;
  }

  private triggerWarmBassVoice(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    duration: number,
    level: number,
  ): AudioScheduledSourceNode[] {
    const sub = ctx.createOscillator();
    const warm = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    sub.type = "sine";
    sub.frequency.setValueAtTime(freq, time);
    warm.type = "triangle";
    warm.frequency.setValueAtTime(freq * 2, time);

    const warmGain = ctx.createGain();
    warmGain.gain.setValueAtTime(0.35, time);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.max(260, freq * 4), time);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(150, freq * 2),
      time + duration,
    );

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, level * 0.52),
      time + duration * 0.75,
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.25);

    sub.connect(filter);
    warm.connect(warmGain);
    warmGain.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    sub.start(time);
    warm.start(time);
    sub.stop(time + duration + 0.3);
    warm.stop(time + duration + 0.3);
    return [sub, warm];
  }

  // --- Drum Groove Voices ---

  private scheduleKick(
    ctx: AudioContext,
    dest: AudioNode,
    time: number,
    velocity = 1,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(148, time);
    osc.frequency.exponentialRampToValueAtTime(46, time + 0.11);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.75 * velocity, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.2);
  }

  private scheduleSnare(
    ctx: AudioContext,
    dest: AudioNode,
    time: number,
    velocity = 1,
  ): void {
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(1950, time);
      bp.Q.setValueAtTime(0.85, time);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.36 * velocity, time + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);

      noise.connect(bp);
      bp.connect(gain);
      gain.connect(dest);
      noise.start(time);
      noise.stop(time + 0.15);
    }

    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    body.type = "triangle";
    body.frequency.setValueAtTime(200, time);
    body.frequency.exponentialRampToValueAtTime(128, time + 0.07);
    bodyGain.gain.setValueAtTime(0.0001, time);
    bodyGain.gain.linearRampToValueAtTime(0.28 * velocity, time + 0.002);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.085);
    body.connect(bodyGain);
    bodyGain.connect(dest);
    body.start(time);
    body.stop(time + 0.1);
  }

  private scheduleHiHat(
    ctx: AudioContext,
    dest: AudioNode,
    time: number,
    velocity = 0.6,
    open = false,
  ): void {
    if (!this.noiseBuffer) {
      return;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(7600, time);
    const gain = ctx.createGain();
    const decay = open ? 0.11 : 0.035;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.2 * velocity, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

    noise.connect(hp);
    hp.connect(gain);
    gain.connect(dest);
    noise.start(time);
    noise.stop(time + decay + 0.015);
  }

  public dispose(): void {
    this.stopAllChords();
    this.stopScalePreviewAudio();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
