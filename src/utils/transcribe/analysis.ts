/**
 * The Transcribe pipeline, independent of how the two networks are run:
 * beats → bars/meter/tempo, tuning → CQT → chord heads → HMM → chord per bar,
 * and key. The caller supplies the model runners (ONNX Runtime Web in the
 * worker, or a test harness).
 */
import {
  POWER_CHORD_AMBIGUITY,
  barChords,
  rangeChroma,
  thirdAmbiguity,
  type BarChords,
} from "./barChords";
import {
  CHORD_HOP_SECONDS,
  CHORD_LABELS,
  averagePosterior,
  buildBeatArray,
  chordObservations,
  decodeChordPath,
  parseChordLabel,
  pathToSegments,
  type ChordSegment,
} from "./chordDecoder";
import { runChordModel, type ChordModelCheck, type ChordRunner } from "./chordModel";
import { CQT_SAMPLE_RATE, computeCqt, estimateTuning } from "./cqt";
import {
  estimateKey,
  estimateKeySections,
  type BarKeyEvidence,
  type KeyCandidate,
  type KeySection,
} from "./key";
import {
  analyzeRhythm,
  checkMeter,
  fillMissedBeats,
  foldHalfTime,
  type MeterCheck,
  type RhythmAnalysis,
} from "./rhythm";

export const ANALYZER_VERSION = "spike-0";

export type AnalysisStage =
  | "beats"
  | "tuning"
  | "cqt"
  | "chord-model"
  | "meter"
  | "chord-decode"
  | "key"
  | "bars";

export interface TranscriptionAnalysis {
  analyzerVersion: string;
  durationSec: number;
  tuning: { cents: number; referenceHz: number };
  /** The tracker's beats, with dropped beats and half-time beats put back */
  beats: number[];
  beatFixes: { missedBeatsFilled: number; halfTimeBeatsAdded: number };
  /** The beat tracker's own downbeats; rhythm uses these unless meterCheck.applied */
  downbeats: number[];
  meterCheck: MeterCheck | null;
  /** Per-beat downbeat evidence (0–1) the bars were counted from, for tuning */
  meterEvidence: number[];
  rhythm: RhythmAnalysis;
  chordModelCheck: ChordModelCheck;
  /** Beat-aware decode (changes only on beats) — used for the bars */
  chordSegments: ChordSegment[];
  /** Upstream default decode (changes anywhere), for comparison */
  chordSegmentsFree: ChordSegment[];
  bars: BarChords[];
  /** Whole-song key, best first */
  keys: KeyCandidate[];
  /** Key per stretch of bars; one section when the key doesn't change */
  keySections: KeySection[];
  chromaProfile: number[];
  timingsMs: Partial<Record<AnalysisStage, number>>;
}

export interface AnalysisDeps {
  runBeats: (samples: Float32Array) => Promise<{
    beats: number[];
    downbeats: number[];
    /** Per-frame downbeat probability at 50 frames per second */
    downbeatActivation?: ArrayLike<number>;
  }>;
  /** Runs the chord network on one window of CQT frames */
  runChords: ChordRunner;
  /** Runs a window again (on the CPU) when runChords returns values that aren't probabilities */
  runChordsFallback?: ChordRunner;
  onStage?: (stage: AnalysisStage, detail?: { done: number; total: number }) => void;
}

/** Mono 22,050 Hz samples in, full analysis out */
export async function analyzeAudio(
  samples: Float32Array,
  deps: AnalysisDeps,
  options: {
    /** Keep the whole song in this many beats per bar instead of detecting it */
    beatsPerBar?: number;
  } = {},
): Promise<TranscriptionAnalysis> {
  const timings: Partial<Record<AnalysisStage, number>> = {};
  const timed = async <T,>(stage: AnalysisStage, fn: () => T | Promise<T>): Promise<T> => {
    deps.onStage?.(stage);
    const t0 = performance.now();
    const out = await fn();
    timings[stage] = Math.round(performance.now() - t0);
    return out;
  };
  const durationSec = samples.length / CQT_SAMPLE_RATE;

  const tracked = await timed("beats", () => deps.runBeats(samples));
  const { downbeats, downbeatActivation } = tracked;
  const filled = fillMissedBeats(tracked.beats);
  const beats = foldHalfTime(filled);
  const beatFixes = {
    missedBeatsFilled: filled.length - tracked.beats.length,
    halfTimeBeatsAdded: beats.length - filled.length,
  };

  // Semitone-resolution tuning (±50 ¢), applied to the CQT in 1/3-semitone bins.
  // librosa's own 36-bin estimate only covers ±16 ¢ and misreads songs tuned further off.
  const semitoneTuning = await timed("tuning", () => estimateTuning(samples, CQT_SAMPLE_RATE, 12));
  const cqt = await timed("cqt", () =>
    computeCqt(samples, {
      tuning: semitoneTuning * 3,
      onProgress: (done, total) => deps.onStage?.("cqt", { done, total }),
    }),
  );
  const { heads, check: chordModelCheck } = await timed("chord-model", () =>
    runChordModel(cqt.data, cqt.frames, deps.runChords, {
      fallback: deps.runChordsFallback,
      onProgress: (done, total) => deps.onStage?.("chord-model", { done, total }),
    }),
  );

  const observations = chordObservations(heads);

  const { rhythm, meterCheck, meterEvidence } = await timed("meter", () => {
    const evidence = downbeatEvidence(beats, downbeats, downbeatActivation, observations);
    const checked = checkMeter(beats, downbeats, evidence, options.beatsPerBar);
    return {
      rhythm: analyzeRhythm(beats, checked.downbeats, durationSec),
      meterCheck: checked.check,
      meterEvidence: evidence.map((e) => Math.round(e * 1000) / 1000),
    };
  });

  const { segments, freeSegments } = await timed("chord-decode", () => ({
    segments: pathToSegments(
      decodeChordPath(observations, heads.frames, buildBeatArray(heads.frames, rhythm.beats)),
    ),
    freeSegments: pathToSegments(decodeChordPath(observations, heads.frames)),
  }));

  const { keys, keySections, chromaProfile } = await timed("key", () => {
    const chroma = rangeChroma(cqt, 0, cqt.frames);
    const total = chroma.reduce((s, x) => s + x, 0) || 1;
    const profile = chroma.map((x) => x / total);
    const spans = segments.map((s) => {
      const p = parseChordLabel(s.label);
      let quality = p.quality;
      if (p.rootPc !== null && (p.extension === "maj" || p.extension === "min")) {
        const posterior = averagePosterior(
          observations,
          Math.round(s.start / CHORD_HOP_SECONDS),
          Math.round(s.end / CHORD_HOP_SECONDS),
        );
        if ((thirdAmbiguity(posterior, p.rootPc) ?? 0) >= POWER_CHORD_AMBIGUITY) quality = "power";
      }
      return { start: s.start, end: s.end, rootPc: p.rootPc, quality, duration: s.end - s.start };
    });
    const songKeys = estimateKey(profile, spans).slice(0, 5);
    const barEvidence: BarKeyEvidence[] = rhythm.bars.map((bar) => ({
      bar: bar.number,
      chroma: rangeChroma(
        cqt,
        Math.round(bar.start / CHORD_HOP_SECONDS),
        Math.round(bar.end / CHORD_HOP_SECONDS),
      ),
      chords: spans
        .map((s) => ({ ...s, duration: Math.min(bar.end, s.end) - Math.max(bar.start, s.start) }))
        .filter((s) => s.duration > 0),
      duration: bar.end - bar.start,
    }));
    return {
      keys: songKeys,
      keySections: estimateKeySections(barEvidence, songKeys),
      chromaProfile: profile,
    };
  });

  // Spell chords with flats in flat keys, section by section
  const flatBars = new Set<number>();
  for (const section of keySections) {
    if (section.key.accidentals >= 0) continue;
    for (let b = section.fromBar; b <= section.toBar; b++) flatBars.add(b);
  }
  const bars = await timed("bars", () =>
    barChords(rhythm.bars, segments, observations, (bar) => flatBars.has(bar)),
  );

  return {
    analyzerVersion: ANALYZER_VERSION,
    durationSec,
    tuning: {
      cents: Math.round(semitoneTuning * 100),
      referenceHz: Math.round(440 * 2 ** (semitoneTuning / 12) * 10) / 10,
    },
    beats,
    beatFixes,
    downbeats,
    meterCheck,
    meterEvidence,
    rhythm,
    chordModelCheck,
    chordSegments: segments,
    chordSegmentsFree: freeSegments,
    bars,
    keys,
    keySections,
    chromaProfile,
    timingsMs: timings,
  };
}

const BEAT_FRAME_RATE = 50;

/** Probability mass per root (index 0 = no chord, 1–12 = C…B) over frames [first, last) */
function rootMass(observations: Float32Array, first: number, last: number): number[] {
  const posterior = averagePosterior(observations, first, last);
  const mass = new Array<number>(13).fill(0);
  CHORD_ROOTS.forEach((root, v) => {
    mass[root === null ? 0 : root + 1] += posterior[v];
  });
  return mass;
}

const CHORD_ROOTS = CHORD_LABELS.map((label) => parseChordLabel(label).rootPc);

/**
 * Per-beat evidence that a bar starts there, 0–1: the beat tracker's downbeat
 * probability (or its picked downbeats) averaged with how much the chord root
 * changes across the beat (half a beat either side). A chord pushed onto the
 * "and" before the beat counts for the beat: rock and funk anticipate the
 * downbeat, and that change falls between the two halves either side.
 */
export function downbeatEvidence(
  beats: number[],
  downbeats: number[],
  activation: ArrayLike<number> | undefined,
  observations: Float32Array,
): number[] {
  const picked = new Set(downbeats.map((d) => Math.round(d * BEAT_FRAME_RATE)));
  return beats.map((time, i) => {
    const frame = Math.round(time * BEAT_FRAME_RATE);
    let down = 0;
    if (activation && activation.length > 0) {
      for (let k = -3; k <= 3; k++) {
        const f = Math.min(activation.length - 1, Math.max(0, frame + k));
        down = Math.max(down, activation[f]);
      }
    } else {
      for (let k = -2; k <= 2; k++) if (picked.has(frame + k)) down = 1;
    }
    const before = i > 0 ? time - beats[i - 1] : (beats[1] ?? time + 0.5) - time;
    const after = i + 1 < beats.length ? beats[i + 1] - time : before;
    const at = Math.round(time / CHORD_HOP_SECONDS);
    const halfBefore = Math.max(1, Math.round((0.5 * before) / CHORD_HOP_SECONDS));
    const halfAfter = Math.max(1, Math.round((0.5 * after) / CHORD_HOP_SECONDS));
    const distance = (a: number[], b: number[]) => 0.5 * a.reduce((s, p, r) => s + Math.abs(p - b[r]), 0);
    const onBeat = distance(rootMass(observations, at - halfBefore, at), rootMass(observations, at, at + halfAfter));
    const pushed = distance(
      rootMass(observations, at - 2 * halfBefore, at - halfBefore),
      rootMass(observations, at - halfBefore, at),
    );
    const change = i === 0 ? 1 : Math.max(onBeat, pushed);
    return 0.5 * down + 0.5 * change;
  });
}
