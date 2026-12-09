import { createAudioContext, scheduleClickSound } from "./audioSynth";
import { midiToFrequency } from "./tunings";

interface MetronomeCallbacks {
  onBeat: (beatIndex: number, audioTime: number) => void;
}

/**
 * Dedicated zero-latency Web Audio engine for the Fretboard Note Trainer:
 * - Drift-free lookahead metronome (20–300 BPM)
 * - Warm plucked guitar reference tone for any MIDI note (down to 7/8-string lows)
 * - Subtle confirmation & miss feedback cues
 */
export class NoteTrainerAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private globalMasterVolume = 0.75;

  private isRunning = false;
  private bpm = 90;
  private beatsPerItem = 4;
  private clickEnabled = true;
  private nextNoteTime = 0;
  private currentBeat = 0;
  private schedulerTimer: number | null = null;
  private uiTimers: Set<number> = new Set();
  private callbacks: MetronomeCallbacks | null = null;

  public unlock(): AudioContext | null {
    if (!this.ctx) {
      const ctx = createAudioContext();
      if (!ctx) return null;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(3.0, ctx.currentTime);
      compressor.attack.setValueAtTime(0.006, ctx.currentTime);
      compressor.release.setValueAtTime(0.18, ctx.currentTime);

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(
        Math.max(0, this.globalMasterVolume),
        ctx.currentTime,
      );

      masterGain.connect(compressor);
      compressor.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = masterGain;
    }

    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMasterVolume(volume: number): void {
    this.globalMasterVolume = Math.max(0, Math.min(1, volume));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        this.globalMasterVolume,
        this.ctx.currentTime,
        0.02,
      );
    }
  }

  public setConfig(params: {
    bpm: number;
    beatsPerItem: number;
    clickEnabled: boolean;
  }): void {
    this.bpm = Math.max(20, Math.min(300, params.bpm));
    this.beatsPerItem = Math.max(1, params.beatsPerItem);
    this.clickEnabled = params.clickEnabled;
  }

  public startMetronome(callbacks: MetronomeCallbacks): void {
    const ctx = this.unlock();
    if (!ctx) return;

    this.stopMetronome();
    this.callbacks = callbacks;
    this.isRunning = true;
    this.currentBeat = 0;
    this.nextNoteTime = ctx.currentTime + 0.04;

    const scheduleAheadTime = 0.12;
    const lookaheadMs = 25;

    const scheduler = () => {
      if (!this.isRunning || !this.ctx || !this.masterGain) {
        return;
      }

      while (this.nextNoteTime < this.ctx.currentTime + scheduleAheadTime) {
        const beatIndex = this.currentBeat;
        const beatTime = this.nextNoteTime;

        if (this.clickEnabled) {
          scheduleClickSound(
            this.ctx,
            this.masterGain,
            beatTime,
            beatIndex === 0 ? "downbeat" : "beat",
          );
        }

        const delayMs = Math.max(0, (beatTime - this.ctx.currentTime) * 1000);
        const timerId = window.setTimeout(() => {
          this.uiTimers.delete(timerId);
          if (this.isRunning) {
            this.callbacks?.onBeat(beatIndex, beatTime);
          }
        }, delayMs);
        this.uiTimers.add(timerId);

        const secondsPerBeat = 60 / this.bpm;
        this.nextNoteTime += secondsPerBeat;
        this.currentBeat = (this.currentBeat + 1) % this.beatsPerItem;
      }
    };

    scheduler();
    this.schedulerTimer = window.setInterval(scheduler, lookaheadMs);
  }

  public resetBeatPhase(): void {
    this.currentBeat = 0;
  }

  public stopMetronome(): void {
    this.isRunning = false;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.uiTimers.forEach((id) => window.clearTimeout(id));
    this.uiTimers.clear();
  }

  /**
   * Warm plucked clean guitar voice tuned to stay rich and clear even on low 7-string A1 (55 Hz).
   */
  public playGuitarMidi(midi: number, duration = 0.95, gainLevel = 0.34): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime + 0.005;
    const freq = midiToFrequency(midi);

    const oscBody = ctx.createOscillator();
    const oscHarm = ctx.createOscillator();
    const harmGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    oscBody.type = "triangle";
    oscBody.frequency.setValueAtTime(freq, now);

    // Sawtooth harmonic layer adds plucked string bite & helps low notes cut through laptop speakers
    oscHarm.type = "sawtooth";
    oscHarm.frequency.setValueAtTime(freq * 2, now);
    harmGain.gain.setValueAtTime(freq < 110 ? 0.42 : 0.24, now);
    harmGain.gain.exponentialRampToValueAtTime(0.03, now + duration * 0.65);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(5200, Math.max(900, freq * 8)), now);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(320, freq * 2.2),
      now + duration * 0.75,
    );
    filter.Q.setValueAtTime(0.9, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainLevel, now + 0.008);
    env.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, gainLevel * 0.28),
      now + duration * 0.55,
    );
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration + 0.08);

    oscBody.connect(filter);
    oscHarm.connect(harmGain);
    harmGain.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);

    oscBody.start(now);
    oscHarm.start(now);
    oscBody.stop(now + duration + 0.12);
    oscHarm.stop(now + duration + 0.12);
  }

  /**
   * Crisp pleasant harmonic ping when the player hits the target note.
   */
  public playCorrectCue(): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime + 0.005;
    const freqs = [783.99, 1046.5]; // G5 -> C6
    freqs.forEach((freq, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);

      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  /**
   * Soft non-jarring muted thud for a wrong fret tap.
   */
  public playMissCue(): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime + 0.005;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(125, now + 0.12);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public dispose(): void {
    this.stopMetronome();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
