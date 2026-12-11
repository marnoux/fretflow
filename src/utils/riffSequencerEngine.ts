import type {
  BeatSoundMode,
  PitchClass,
  RiffHarmonyDirection,
  RiffLabState,
  RiffPattern,
  RiffStep,
  RiffStepKind,
  RiffStringRole,
  RiffSubdivision,
  ScaleDefinition,
  TuningConfig,
} from "../types/scalePlayer";
import { createAudioContext } from "./audioSynth";
import { unlockAudioContext } from "./iosAudioSession";
import { triggerHighGainNote } from "./metalAudioDsp";
import {
  isMetalGrooveId,
  scheduleMetalGrooveEighthPair,
  type MetalGrooveId,
} from "./metalGrooves";
import { DROP_A_CORE_BY_ID, getDropMirrorPair } from "./dropAMetalTheory";
import {
  formatPitchClass,
  getScalePitchClasses,
  shouldUseFlats,
} from "./musicTheory";
import { midiToFrequency, midiToPitchClass } from "./tunings";
import { audioTimeToTimeline } from "./noteTimeline";

export interface ResolvedRiffNote {
  stringIndex: number;
  guitarNumber: number;
  fret: number;
  midi: number;
  noteName: string;
  palmMute: boolean;
  isChug: boolean;
}

export interface ResolvedHarmonyNote {
  stringIndex: number;
  guitarNumber: number;
  fret: number;
  midi: number;
  noteName: string;
  semitoneShift: number;
  intervalLabel: string;
  isDiatonic: boolean;
}

export interface ActiveRiffHighlight {
  stepIndex: number;
  lead: ResolvedRiffNote | null;
  harmony: ResolvedHarmonyNote | null;
}

function chug(fret = 0, stringRole: RiffStringRole = "low"): RiffStep {
  return { kind: "chug", fret, stringRole, palmMute: true };
}

function note(
  fret: number,
  stringRole: RiffStringRole = "mid",
  palmMute = false,
): RiffStep {
  return { kind: "note", fret, stringRole, palmMute };
}

function rest(): RiffStep {
  return { kind: "rest", fret: 0, stringRole: "low", palmMute: true };
}

/**
 * Built-in Drop A pedal-point metal riff starter templates (16 steps each).
 */
export const STARTER_RIFF_PATTERNS: readonly RiffPattern[] = [
  {
    id: "melodeath-pedal",
    name: "Melodeath Pedal (3rds)",
    subdivision: "16th",
    steps: [
      chug(0, "low"),
      chug(0, "low"),
      note(7, "mid"),
      chug(0, "low"),
      chug(0, "low"),
      note(8, "mid"),
      chug(0, "low"),
      note(10, "mid"),
      chug(0, "low"),
      chug(0, "low"),
      note(8, "mid"),
      note(7, "mid"),
      chug(0, "low"),
      note(5, "mid"),
      note(7, "mid"),
      note(3, "mid"),
    ],
  },
  {
    id: "phrygian-gallop",
    name: "Phrygian Gallop",
    subdivision: "16th",
    steps: [
      chug(0, "low"),
      chug(0, "low"),
      chug(0, "low"),
      note(1, "low"),
      chug(0, "low"),
      chug(0, "low"),
      note(3, "low"),
      note(1, "low"),
      chug(0, "low"),
      chug(0, "low"),
      chug(0, "low"),
      note(6, "low"),
      chug(0, "low"),
      note(3, "low"),
      note(1, "low"),
      chug(0, "low"),
    ],
  },
  {
    id: "harmonic-pedal",
    name: "Gothic Harmonic Pedal",
    subdivision: "16th",
    steps: [
      chug(0, "low"),
      note(7, "mid"),
      chug(0, "low"),
      note(8, "mid"),
      chug(0, "low"),
      note(11, "mid"),
      chug(0, "low"),
      note(12, "mid"),
      chug(0, "low"),
      note(11, "mid"),
      chug(0, "low"),
      note(8, "mid"),
      chug(0, "low"),
      note(7, "mid"),
      note(8, "mid"),
      note(5, "mid"),
    ],
  },
  {
    id: "breakdown-sync",
    name: "Syncopated Breakdown",
    subdivision: "8th",
    steps: [
      chug(0, "low"),
      chug(0, "low"),
      rest(),
      chug(0, "low"),
      note(6, "low"),
      rest(),
      chug(0, "low"),
      chug(0, "low"),
      note(1, "low"),
      rest(),
      chug(0, "low"),
      chug(0, "low"),
      chug(0, "low"),
      note(1, "low"),
      note(3, "low"),
      rest(),
    ],
  },
] as const;

export function createDefaultRiffLabState(): RiffLabState {
  const starter = STARTER_RIFF_PATTERNS[0];
  return {
    subdivision: starter.subdivision,
    harmonizerEnabled: true,
    harmonyDirection: "above",
    withDrums: true,
    steps: starter.steps.map((s) => ({ ...s })),
    savedRiffs: [],
  };
}

const VALID_STEP_KINDS = new Set<RiffStepKind>(["chug", "note", "rest"]);
const VALID_STRING_ROLES = new Set<RiffStringRole>(["low", "mid"]);
const VALID_SUBDIVS = new Set<RiffSubdivision>(["8th", "16th"]);
const VALID_DIRECTIONS = new Set<RiffHarmonyDirection>(["above", "below"]);

function sanitizeRiffStep(raw: unknown): RiffStep {
  if (!raw || typeof raw !== "object") {
    return chug(0, "low");
  }
  const obj = raw as Record<string, unknown>;
  const kind: RiffStepKind = VALID_STEP_KINDS.has(obj.kind as RiffStepKind)
    ? (obj.kind as RiffStepKind)
    : "chug";
  const fretRaw = typeof obj.fret === "number" && Number.isFinite(obj.fret) ? Math.round(obj.fret) : 0;
  const fret = Math.max(0, Math.min(15, fretRaw));
  const stringRole: RiffStringRole = VALID_STRING_ROLES.has(obj.stringRole as RiffStringRole)
    ? (obj.stringRole as RiffStringRole)
    : kind === "chug"
      ? "low"
      : "mid";
  const palmMute = obj.palmMute !== undefined ? Boolean(obj.palmMute) : kind === "chug";
  return { kind, fret, stringRole, palmMute };
}

export function sanitizeRiffLabState(raw: unknown): RiffLabState {
  const defaults = createDefaultRiffLabState();
  if (!raw || typeof raw !== "object") {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;

  const rawSteps = Array.isArray(obj.steps) ? obj.steps : [];
  const steps: RiffStep[] =
    rawSteps.length === 16
      ? rawSteps.map(sanitizeRiffStep)
      : defaults.steps;

  const savedRiffs: RiffPattern[] = [];
  if (Array.isArray(obj.savedRiffs)) {
    for (const item of obj.savedRiffs.slice(0, 8)) {
      if (!item || typeof item !== "object") continue;
      const r = item as Record<string, unknown>;
      if (typeof r.id !== "string" || typeof r.name !== "string") continue;
      if (!Array.isArray(r.steps) || r.steps.length !== 16) continue;
      savedRiffs.push({
        id: r.id,
        name: r.name.slice(0, 48),
        subdivision: VALID_SUBDIVS.has(r.subdivision as RiffSubdivision)
          ? (r.subdivision as RiffSubdivision)
          : "16th",
        steps: r.steps.map(sanitizeRiffStep),
      });
    }
  }

  return {
    subdivision: VALID_SUBDIVS.has(obj.subdivision as RiffSubdivision)
      ? (obj.subdivision as RiffSubdivision)
      : defaults.subdivision,
    harmonizerEnabled:
      obj.harmonizerEnabled !== undefined
        ? Boolean(obj.harmonizerEnabled)
        : defaults.harmonizerEnabled,
    harmonyDirection: VALID_DIRECTIONS.has(
      obj.harmonyDirection as RiffHarmonyDirection,
    )
      ? (obj.harmonyDirection as RiffHarmonyDirection)
      : defaults.harmonyDirection,
    withDrums:
      obj.withDrums !== undefined ? Boolean(obj.withDrums) : defaults.withDrums,
    steps,
    savedRiffs,
  };
}

/**
 * Resolves the physical string indices for "low" (7th string A1 in Drop A)
 * and "mid" (5th string A2 mirror string in Drop A).
 */
export function getRiffStringIndices(tuning: TuningConfig): {
  lowStringIdx: number;
  midStringIdx: number;
  lowGuitarNumber: number;
  midGuitarNumber: number;
} {
  const mirror = getDropMirrorPair(tuning);
  const lowStringIdx = mirror ? mirror.lowerStringIdx : 0;
  const midStringIdx = mirror
    ? mirror.upperStringIdx
    : Math.min(2, Math.max(0, tuning.stringCount - 1));

  return {
    lowStringIdx,
    midStringIdx,
    lowGuitarNumber: tuning.stringCount - lowStringIdx,
    midGuitarNumber: tuning.stringCount - midStringIdx,
  };
}

/**
 * Lists all frets 0..12 on a target string that belong to the active scale.
 */
export function getScaleFretsOnString(
  openMidi: number,
  rootPc: PitchClass,
  scale: ScaleDefinition,
  maxFret = 12,
): number[] {
  const scaleSet = new Set(getScalePitchClasses(rootPc, scale));
  const frets: number[] = [];
  for (let f = 0; f <= maxFret; f += 1) {
    if (scaleSet.has(midiToPitchClass(openMidi + f))) {
      frets.push(f);
    }
  }
  return frets;
}

/**
 * Resolves a single riff sequencer step into a physical fretboard position & MIDI pitch.
 */
export function resolveRiffStepLead(
  step: RiffStep,
  tuning: TuningConfig,
  rootPc: PitchClass,
  scale: ScaleDefinition,
): ResolvedRiffNote | null {
  if (step.kind === "rest") {
    return null;
  }
  const preferFlats = shouldUseFlats(rootPc, scale);
  const { lowStringIdx, midStringIdx } = getRiffStringIndices(tuning);
  const stringIndex = step.stringRole === "mid" ? midStringIdx : lowStringIdx;
  const openMidi = tuning.midiNotes[stringIndex] ?? tuning.midiNotes[0] ?? 33;
  const fret = Math.max(0, Math.min(15, step.fret));
  const midi = openMidi + fret;
  const pc = midiToPitchClass(midi);

  return {
    stringIndex,
    guitarNumber: tuning.stringCount - stringIndex,
    fret,
    midi,
    noteName: formatPitchClass(pc, preferFlats),
    palmMute: step.kind === "chug" || step.palmMute,
    isChug: step.kind === "chug",
  };
}

function formatHarmonyIntervalLabel(semitones: number): string {
  const abs = Math.abs(semitones);
  const sign = semitones >= 0 ? "+" : "-";
  if (abs === 3) return `${sign}m3`;
  if (abs === 4) return `${sign}M3`;
  if (abs === 2) return `${sign}M2`;
  if (abs === 5) return `${sign}P4`;
  return `${sign}${abs}st`;
}

/**
 * Computes the exact diatonic 3rd harmony (+2 or -2 scale steps) for a melody note
 * and maps it to the cleanest playable guitar string & fret in the active tuning.
 */
export function computeDiatonicThirdHarmony(params: {
  melodyMidi: number;
  melodyStringIndex: number;
  melodyFret: number;
  rootPc: PitchClass;
  scale: ScaleDefinition;
  tuning: TuningConfig;
  direction?: RiffHarmonyDirection;
  maxFrets?: number;
}): ResolvedHarmonyNote {
  const {
    melodyMidi,
    melodyStringIndex,
    melodyFret,
    rootPc,
    scale,
    tuning,
    direction = "above",
    maxFrets = 24,
  } = params;

  const preferFlats = shouldUseFlats(rootPc, scale);
  const relSemi = ((melodyMidi - rootPc) % 12 + 12) % 12;
  const degreeIdx = scale.intervals.indexOf(relSemi);
  const stepOffset = direction === "above" ? 2 : -2;

  let semitoneShift: number;
  let isDiatonic: boolean;

  if (degreeIdx !== -1 && scale.intervals.length >= 3) {
    const n = scale.intervals.length;
    const rawTarget = degreeIdx + stepOffset;
    const octaveDelta = Math.floor(rawTarget / n);
    const wrappedIdx = ((rawTarget % n) + n) % n;
    const targetInterval = scale.intervals[wrappedIdx] ?? 0;
    const sourceInterval = scale.intervals[degreeIdx] ?? 0;
    semitoneShift = targetInterval - sourceInterval + octaveDelta * 12;
    isDiatonic = true;
  } else {
    // Chromatic passing note fallback (e.g. fret 6 tritone outside Aeolian)
    semitoneShift = direction === "above" ? 3 : -3;
    isDiatonic = false;
  }

  const harmonyMidi = melodyMidi + semitoneShift;

  // Prefer keeping harmony on the same string when ergonomic (classic single-string twin-guitar TAB),
  // otherwise find the closest fret on an adjacent string within the visible neck.
  const sameOpen = tuning.midiNotes[melodyStringIndex] ?? 45;
  const sameFret = harmonyMidi - sameOpen;
  let bestStringIdx = melodyStringIndex;
  let bestFret = sameFret;

  if (sameFret < 0 || sameFret > Math.min(maxFrets, 17)) {
    let bestScore = Infinity;
    for (let sIdx = 0; sIdx < tuning.midiNotes.length; sIdx += 1) {
      const f = harmonyMidi - tuning.midiNotes[sIdx];
      if (f >= 0 && f <= maxFrets) {
        const stringDist = Math.abs(sIdx - melodyStringIndex);
        const fretDist = Math.abs(f - melodyFret);
        const score = stringDist * 3 + fretDist;
        if (score < bestScore) {
          bestScore = score;
          bestStringIdx = sIdx;
          bestFret = f;
        }
      }
    }
    if (!Number.isFinite(bestScore)) {
      bestStringIdx = melodyStringIndex;
      bestFret = Math.max(0, Math.min(maxFrets, sameFret));
    }
  }

  const harmonyPc = midiToPitchClass(harmonyMidi);
  return {
    stringIndex: bestStringIdx,
    guitarNumber: tuning.stringCount - bestStringIdx,
    fret: bestFret,
    midi: harmonyMidi,
    noteName: formatPitchClass(harmonyPc, preferFlats),
    semitoneShift,
    intervalLabel: formatHarmonyIntervalLabel(semitoneShift),
    isDiatonic,
  };
}

/**
 * Generates a fresh 16-step Drop A pedal-point metal riff tailored to the active scale.
 * Intersperses tight palm-muted open-7th chugs with melodic scale & color-note accents.
 */
export function generateRandomMetalRiff(params: {
  rootPc: PitchClass;
  scale: ScaleDefinition;
  tuning: TuningConfig;
  subdivision?: RiffSubdivision;
}): RiffStep[] {
  const { rootPc, scale, tuning } = params;
  const { midStringIdx } = getRiffStringIndices(tuning);
  const midOpenMidi = tuning.midiNotes[midStringIdx] ?? 45;
  const scaleFrets = getScaleFretsOnString(midOpenMidi, rootPc, scale, 12).filter(
    (f) => f > 0,
  );
  const melodicPool = scaleFrets.length > 0 ? scaleFrets : [3, 5, 7, 8, 10];

  // Weight scale color tension notes slightly higher for immediate metal character
  const coreMeta = DROP_A_CORE_BY_ID.get(scale.id);
  const weightedPool: number[] = [...melodicPool];
  if (coreMeta) {
    for (const c of coreMeta.colorIntervals) {
      const colorPc = ((rootPc + c.semitone) % 12) as PitchClass;
      for (const f of melodicPool) {
        if (midiToPitchClass(midOpenMidi + f) === colorPc) {
          weightedPool.push(f, f);
        }
      }
    }
  }

  // Rhythmic templates: "C" = pedal chug, "M" = melody note, "R" = rest
  const templates: readonly string[] = [
    "CCMC CMCM CCMM CMCM", // Classic Melodeath pedal
    "CCCM CCMM CCCM CMMC", // Galloping riff
    "CMCM CMCM CMCM CMMM", // Alternating pedal sprint
    "CCRC MRCC MRCC CMMC", // Syncopated djent/groove
  ];
  const chosenTemplate =
    templates[Math.floor(Math.random() * templates.length)]!.replace(/\s+/g, "");

  // Pick a coherent 3–5 note motif contour so the riff sounds intentional, not noisy
  const motifLen = 4;
  const motif: number[] = [];
  for (let i = 0; i < motifLen; i += 1) {
    const pick =
      weightedPool[Math.floor(Math.random() * weightedPool.length)] ??
      melodicPool[0]!;
    motif.push(pick);
  }

  let melodyCount = 0;
  const useLowForMelody = Math.random() < 0.28;
  const melodyRole: RiffStringRole = useLowForMelody ? "low" : "mid";

  return Array.from({ length: 16 }, (_, idx) => {
    const token = chosenTemplate[idx] ?? "C";
    if (token === "R") {
      return rest();
    }
    if (token === "C") {
      return chug(0, "low");
    }
    // Slight variation on the final bar turnaround
    const fret =
      idx >= 12 && Math.random() < 0.55
        ? weightedPool[Math.floor(Math.random() * weightedPool.length)] ??
          motif[melodyCount % motif.length]!
        : motif[melodyCount % motif.length]!;
    melodyCount += 1;
    return note(fret, melodyRole, false);
  });
}

export interface RiffSequencerConfig {
  bpm: number;
  subdivision: RiffSubdivision;
  steps: RiffStep[];
  harmonizerEnabled: boolean;
  harmonyDirection: RiffHarmonyDirection;
  withDrums: boolean;
  beatSound: BeatSoundMode;
  rootPc: PitchClass;
  scale: ScaleDefinition;
  tuning: TuningConfig;
  maxFrets: number;
  masterVolume: number;
}

const SCHEDULE_AHEAD_SEC = 0.11;
const LOOKAHEAD_MS = 25;
/** How many steps past the one just scheduled are projected for listeners */
const PROJECTED_STEPS = 4;

/** A step's resolved lead + optional harmony (pure; no audio) */
function resolveStepVoices(
  cfg: RiffSequencerConfig,
  step: RiffStep | undefined,
): { lead: ResolvedRiffNote | null; harmony: ResolvedHarmonyNote | null } {
  if (!step) return { lead: null, harmony: null };
  const lead = resolveRiffStepLead(step, cfg.tuning, cfg.rootPc, cfg.scale);
  if (!lead) return { lead: null, harmony: null };
  // Twin-Guitar 3rds: harmonize melodic steps; keep low pedal chugs tight & unison!
  const harmony =
    cfg.harmonizerEnabled && !lead.isChug
      ? computeDiatonicThirdHarmony({
          melodyMidi: lead.midi,
          melodyStringIndex: lead.stringIndex,
          melodyFret: lead.fret,
          rootPc: cfg.rootPc,
          scale: cfg.scale,
          tuning: cfg.tuning,
          direction: cfg.harmonyDirection,
          maxFrets: cfg.maxFrets,
        })
      : null;
  return { lead, harmony };
}

/** A step as reported to schedule listeners, on the note-timeline clock */
export interface RiffScheduledStep {
  /** Seconds on the note-timeline clock (when the step is heard) */
  time: number;
  lead: ResolvedRiffNote | null;
  harmony: ResolvedHarmonyNote | null;
  /** False for the step actually scheduled, true for look-ahead projections */
  projected: boolean;
}

export type RiffScheduleListener = (
  steps: RiffScheduledStep[],
  stepSec: number,
) => void;

/**
 * Sample-accurate Web Audio 16-step Drop A Pedal-Point + Twin-Guitar Stereo Harmonizer engine.
 */
export class RiffSequencerEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private leadPan: StereoPannerNode | GainNode | null = null;
  private harmonyPan: StereoPannerNode | GainNode | null = null;
  private drumGain: GainNode | null = null;

  private isRunning = false;
  private schedulerTimer: number | null = null;
  private visualTimers: Set<number> = new Set();
  private nextStepTime = 0;
  private stepCursor = 0;

  private config: RiffSequencerConfig;
  private onStepChange: (highlight: ActiveRiffHighlight | null) => void;
  private scheduleListener: RiffScheduleListener | null = null;

  constructor(
    initialConfig: RiffSequencerConfig,
    onStepChange: (highlight: ActiveRiffHighlight | null) => void,
  ) {
    this.config = initialConfig;
    this.onStepChange = onStepChange;
  }

  /**
   * Receives every scheduled step (plus a few projected next steps) ahead of
   * time, e.g. so the 3D board's ball can start its hop before the note sounds.
   */
  public setScheduleListener(listener: RiffScheduleListener | null): void {
    this.scheduleListener = listener;
  }

  public updateConfig(next: RiffSequencerConfig): void {
    this.config = next;
    this.applyPanAndVolume();
  }

  private ensureAudio(): AudioContext | null {
    if (!this.ctx) {
      const ctx = createAudioContext();
      if (!ctx) return null;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-12, ctx.currentTime);
      compressor.knee.setValueAtTime(16, ctx.currentTime);
      compressor.ratio.setValueAtTime(4, ctx.currentTime);
      compressor.attack.setValueAtTime(0.004, ctx.currentTime);
      compressor.release.setValueAtTime(0.15, ctx.currentTime);

      const masterGain = ctx.createGain();
      const drumGain = ctx.createGain();
      drumGain.gain.setValueAtTime(0.75, ctx.currentTime);

      const leadPan =
        typeof ctx.createStereoPanner === "function"
          ? ctx.createStereoPanner()
          : ctx.createGain();
      const harmonyPan =
        typeof ctx.createStereoPanner === "function"
          ? ctx.createStereoPanner()
          : ctx.createGain();

      leadPan.connect(masterGain);
      harmonyPan.connect(masterGain);
      drumGain.connect(masterGain);
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.leadPan = leadPan;
      this.harmonyPan = harmonyPan;
      this.drumGain = drumGain;
    }

    this.applyPanAndVolume();
    return unlockAudioContext(this.ctx);
  }

  private applyPanAndVolume(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0, Math.min(1.4, this.config.masterVolume));
    this.masterGain.gain.setTargetAtTime(vol * 0.9, now, 0.015);

    if (this.leadPan && "pan" in this.leadPan) {
      this.leadPan.pan.setTargetAtTime(
        this.config.harmonizerEnabled ? -0.46 : 0,
        now,
        0.02,
      );
    }
    if (this.harmonyPan && "pan" in this.harmonyPan) {
      this.harmonyPan.pan.setTargetAtTime(0.46, now, 0.02);
    }
  }

  /**
   * Auditions a single step immediately (including stereo diatonic 3rd harmony if enabled).
   */
  public previewStep(step: RiffStep): void {
    const ctx = this.ensureAudio();
    if (!ctx || !this.leadPan || !this.harmonyPan) return;
    const lead = resolveRiffStepLead(
      step,
      this.config.tuning,
      this.config.rootPc,
      this.config.scale,
    );
    if (!lead) return;

    const now = ctx.currentTime + 0.004;
    triggerHighGainNote(ctx, this.leadPan, midiToFrequency(lead.midi), {
      time: now,
      duration: lead.palmMute ? 0.16 : 0.45,
      velocity: lead.palmMute ? 0.88 : 0.85,
      palmMute: lead.palmMute,
    });

    if (this.config.harmonizerEnabled && !lead.isChug) {
      const harmony = computeDiatonicThirdHarmony({
        melodyMidi: lead.midi,
        melodyStringIndex: lead.stringIndex,
        melodyFret: lead.fret,
        rootPc: this.config.rootPc,
        scale: this.config.scale,
        tuning: this.config.tuning,
        direction: this.config.harmonyDirection,
        maxFrets: this.config.maxFrets,
      });
      triggerHighGainNote(ctx, this.harmonyPan, midiToFrequency(harmony.midi), {
        time: now + 0.004,
        duration: lead.palmMute ? 0.16 : 0.45,
        velocity: 0.72,
        palmMute: lead.palmMute,
      });
    }
  }

  public start(): void {
    const ctx = this.ensureAudio();
    if (!ctx) return;
    this.stop();
    this.isRunning = true;
    this.stepCursor = 0;
    this.nextStepTime = ctx.currentTime + 0.04;
    this.runLookahead();
  }

  public stop(): void {
    this.isRunning = false;
    if (this.schedulerTimer !== null) {
      window.clearTimeout(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.visualTimers.forEach((id) => window.clearTimeout(id));
    this.visualTimers.clear();
    this.onStepChange(null);
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.leadPan = null;
    this.harmonyPan = null;
    this.drumGain = null;
  }

  private getStepDurationSec(): number {
    const safeBpm = Math.max(40, Math.min(240, this.config.bpm));
    const quarterSec = 60 / safeBpm;
    return this.config.subdivision === "16th" ? quarterSec / 4 : quarterSec / 2;
  }

  private scheduleStep(stepIndex: number, scheduledTime: number): void {
    if (!this.ctx || !this.leadPan || !this.harmonyPan || !this.drumGain) {
      return;
    }

    const cfg = this.config;
    const step = cfg.steps[stepIndex % cfg.steps.length];
    const stepSec = this.getStepDurationSec();

    // 1. Optional Metal Drum Groove synchronized to the sequencer clock
    if (cfg.withDrums) {
      const grooveId: MetalGrooveId = isMetalGrooveId(cfg.beatSound)
        ? cfg.beatSound
        : "metal-double-kick";
      if (cfg.subdivision === "8th") {
        // Each step IS an 8th note (0..7 repeated across 2 bars)
        scheduleMetalGrooveEighthPair(
          this.ctx,
          this.drumGain,
          scheduledTime,
          stepIndex % 8,
          stepSec,
          grooveId,
        );
      } else if (stepIndex % 2 === 0) {
        // In 16th mode, every even step starts an 8th-note pair (which schedules two 16ths)
        scheduleMetalGrooveEighthPair(
          this.ctx,
          this.drumGain,
          scheduledTime,
          Math.floor(stepIndex / 2) % 8,
          stepSec * 2,
          grooveId,
        );
      }
    }

    // 2. Lead Guitar (Guitar 1) + Twin-Guitar Diatonic 3rd Harmony (Guitar 2)
    const { lead, harmony } = resolveStepVoices(cfg, step);

    if (lead) {
      const noteDur = lead.palmMute
        ? Math.min(0.18, stepSec * 0.78)
        : Math.max(0.16, stepSec * 1.15);

      triggerHighGainNote(this.ctx, this.leadPan, midiToFrequency(lead.midi), {
        time: scheduledTime,
        duration: noteDur,
        velocity: lead.isChug ? 0.86 : 0.88,
        palmMute: lead.palmMute,
      });

      if (harmony) {
        triggerHighGainNote(
          this.ctx,
          this.harmonyPan,
          midiToFrequency(harmony.midi),
          {
            time: scheduledTime + 0.003,
            duration: noteDur,
            velocity: 0.74,
            palmMute: lead.palmMute,
          },
        );
      }
    }

    if (this.scheduleListener) {
      this.reportSchedule(stepIndex, scheduledTime, stepSec, lead, harmony);
    }

    // 3. Audio-synced visual highlight callback
    const delayMs = Math.max(0, (scheduledTime - this.ctx.currentTime) * 1000);
    const highlight: ActiveRiffHighlight = {
      stepIndex: stepIndex % 16,
      lead,
      harmony,
    };
    const timerId = window.setTimeout(() => {
      this.visualTimers.delete(timerId);
      if (this.isRunning) {
        this.onStepChange(highlight);
      }
    }, delayMs);
    this.visualTimers.add(timerId);
  }

  private reportSchedule(
    stepIndex: number,
    scheduledTime: number,
    stepSec: number,
    lead: ResolvedRiffNote | null,
    harmony: ResolvedHarmonyNote | null,
  ): void {
    if (!this.ctx || !this.scheduleListener) return;
    const cfg = this.config;
    const perfTime = audioTimeToTimeline(this.ctx, scheduledTime);
    const steps: RiffScheduledStep[] = [
      { time: perfTime, lead, harmony, projected: false },
    ];
    if (cfg.steps.length > 0) {
      for (let k = 1; k <= PROJECTED_STEPS; k += 1) {
        const idx = (stepIndex + k) % 16;
        const voices = resolveStepVoices(cfg, cfg.steps[idx % cfg.steps.length]);
        steps.push({
          time: perfTime + k * stepSec,
          lead: voices.lead,
          harmony: voices.harmony,
          projected: true,
        });
      }
    }
    this.scheduleListener(steps, stepSec);
  }

  private runLookahead = (): void => {
    if (!this.isRunning || !this.ctx) return;

    if (this.nextStepTime < this.ctx.currentTime - 0.3) {
      this.nextStepTime = this.ctx.currentTime + 0.04;
    }

    while (this.nextStepTime < this.ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      this.scheduleStep(this.stepCursor % 16, this.nextStepTime);
      this.nextStepTime += this.getStepDurationSec();
      this.stepCursor = (this.stepCursor + 1) % 16;
    }

    this.schedulerTimer = window.setTimeout(this.runLookahead, LOOKAHEAD_MS);
  };
}
