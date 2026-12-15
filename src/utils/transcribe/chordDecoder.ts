/**
 * TypeScript port of lv-chordia's XHMMDecoder (Music X Lab, ISMIR 2019, MIT):
 * turns the chord network's six softmax heads into chord segments with a
 * Viterbi pass over the "submission" chord vocabulary (301 chords).
 *
 * Optionally beat-aware, as upstream: chord changes are then only allowed on
 * beats, cheapest on downbeats.
 */
import type { ChordQuality, PitchClass } from "../../types/scalePlayer";
import vocabularyJson from "./chordVocabulary.json";

export const CHORD_HOP_SECONDS = 512 / 22050;

export const HEAD_SIZES = {
  triad: 73,
  bass: 13,
  seventh: 4,
  ninth: 4,
  eleventh: 3,
  thirteenth: 3,
} as const;
export type HeadName = keyof typeof HEAD_SIZES;
export type ChordHeads = Record<HeadName, Float32Array> & { frames: number };

type VocabRow = [string, number, number, number, number, number, number];
const VOCAB = vocabularyJson.chords as VocabRow[];
/** Head indices per chord: triad, bass, 7th, 9th, 11th, 13th */
const VOCAB_INDEX: number[][] = VOCAB.map((row) => row.slice(1) as number[]);
const CHANGE_PENALTY = vocabularyJson.penalties.change;
const BEAT_PENALTIES = vocabularyJson.penalties.beat; // downbeat, mid-bar, other beat

export const CHORD_LABELS: readonly string[] = VOCAB.map((row) => row[0]);

/** Per-frame log-likelihood of every vocabulary chord (frames × 301) */
/** log(1e-12): stands in for zero, NaN and other values that aren't probabilities */
const LOG_FLOOR = Math.log(1e-12);

/** Log that can't poison the Viterbi: one NaN would otherwise turn every later frame to "no chord" */
function safeLog(p: number): number {
  return p > 1e-12 ? Math.log(p) : LOG_FLOOR;
}

export function chordObservations(heads: ChordHeads): Float32Array {
  const T = heads.frames;
  const V = VOCAB.length;
  const obs = new Float32Array(T * V);
  const suffixHeads = [heads.seventh, heads.ninth, heads.eleventh, heads.thirteenth];
  const suffixSizes = [
    HEAD_SIZES.seventh,
    HEAD_SIZES.ninth,
    HEAD_SIZES.eleventh,
    HEAD_SIZES.thirteenth,
  ];
  for (let t = 0; t < T; t++) {
    for (let v = 0; v < V; v++) {
      const idx = VOCAB_INDEX[v];
      let lp = safeLog(heads.triad[t * HEAD_SIZES.triad + idx[0]]);
      const bass = idx[1] + 1; // upstream "bass adjust": -1 (none) → 0
      if (bass >= 0) lp += safeLog(heads.bass[t * HEAD_SIZES.bass + bass]);
      for (let i = 0; i < 4; i++) {
        const s = idx[2 + i];
        if (s >= 0) lp += safeLog(suffixHeads[i][t * suffixSizes[i] + s]);
      }
      obs[t * V + v] = lp;
    }
  }
  return obs;
}

/**
 * Transition codes per frame, as upstream's `__get_beat_arr`:
 * 0 = no change allowed, 1 = free (penalty 30), 2 = downbeat (15),
 * 3 = mid-bar beat in even meters (45), 4 = other beat (100).
 */
export function buildBeatArray(
  frames: number,
  beats: { time: number; beatInBar: number; beatsInBar: number }[],
): Int8Array {
  const arr = new Int8Array(frames).fill(1);
  const valid = beats
    .map((b) => ({ ...b, frame: Math.round(b.time / CHORD_HOP_SECONDS) }))
    .filter((b) => b.frame >= 0 && b.frame < frames);
  for (let i = 0; i + 1 < valid.length; i++) {
    for (let f = valid[i].frame + 1; f < valid[i + 1].frame; f++) arr[f] = 0;
  }
  for (const b of valid) {
    if (b.beatInBar === 1) arr[b.frame] = 2;
    else if (b.beatsInBar % 2 === 0 && b.beatInBar === b.beatsInBar / 2 + 1) arr[b.frame] = 3;
    else arr[b.frame] = 4;
  }
  return arr;
}

/** Viterbi over the vocabulary; returns a chord index per frame */
export function decodeChordPath(
  obs: Float32Array,
  frames: number,
  beatArray?: Int8Array,
): Int32Array {
  const V = VOCAB.length;
  const T = frames;
  const pre = new Int32Array(T * V);
  let prev = new Float64Array(V).fill(-Infinity);
  let cur = new Float64Array(V);
  prev[0] = obs[0]; // start in "N", as upstream
  let prevBest = 0;
  for (let v = 1; v < V; v++) if (prev[v] > prev[prevBest]) prevBest = v;
  for (let t = 1; t < T; t++) {
    const code = beatArray ? beatArray[t] : 1;
    const row = t * V;
    if (code) {
      const penalty = code === 1 ? CHANGE_PENALTY : BEAT_PENALTIES[code - 2];
      const change = prev[prevBest] - penalty;
      for (let v = 0; v < V; v++) {
        if (prev[v] > change) {
          cur[v] = prev[v] + obs[row + v];
          pre[row + v] = v;
        } else {
          cur[v] = change + obs[row + v];
          pre[row + v] = prevBest;
        }
      }
    } else {
      for (let v = 0; v < V; v++) {
        cur[v] = prev[v] + obs[row + v];
        pre[row + v] = v;
      }
    }
    let best = 0;
    for (let v = 1; v < V; v++) if (cur[v] > cur[best]) best = v;
    prevBest = best;
    const swap = prev;
    prev = cur;
    cur = swap;
  }
  const path = new Int32Array(T);
  path[T - 1] = prevBest;
  for (let t = T - 2; t >= 0; t--) path[t] = pre[(t + 1) * V + path[t + 1]];
  return path;
}

export interface ChordSegment {
  start: number;
  end: number;
  label: string;
}

export function pathToSegments(path: Int32Array): ChordSegment[] {
  const out: ChordSegment[] = [];
  let first = 0;
  for (let i = 0; i < path.length; i++) {
    if (i + 1 === path.length || path[i + 1] !== path[i]) {
      out.push({
        start: first * CHORD_HOP_SECONDS,
        end: (i + 1) * CHORD_HOP_SECONDS,
        label: CHORD_LABELS[path[i]],
      });
      first = i + 1;
    }
  }
  return out;
}

/** Frame posterior over the vocabulary, averaged over [first, last) */
export function averagePosterior(
  obs: Float32Array,
  first: number,
  last: number,
): Float64Array {
  const V = VOCAB.length;
  const acc = new Float64Array(V);
  const lo = Math.max(0, first);
  const hi = Math.min(obs.length / V, last);
  for (let t = lo; t < hi; t++) {
    const row = t * V;
    let max = -Infinity;
    for (let v = 0; v < V; v++) if (obs[row + v] > max) max = obs[row + v];
    let sum = 0;
    for (let v = 0; v < V; v++) sum += Math.exp(obs[row + v] - max);
    for (let v = 0; v < V; v++) acc[v] += Math.exp(obs[row + v] - max) / sum;
  }
  const n = Math.max(1, hi - lo);
  for (let v = 0; v < V; v++) acc[v] /= n;
  return acc;
}

// ---------------------------------------------------------------- labels

const ROOTS: Record<string, PitchClass> = {
  C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, F: 5, "F#": 6, Gb: 6,
  G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11,
};

/** lv-chordia quality → FretFlow chord quality (extensions folded to their 7th chord) */
const QUALITY_MAP: Record<string, ChordQuality> = {
  maj: "maj", min: "min", "7": "dom7", maj7: "maj7", min7: "min7", dim: "dim",
  aug: "aug", sus2: "sus2", sus4: "sus4", dim7: "dim7", hdim7: "min7b5",
  "9": "dom7", maj9: "maj7", min9: "min7", "11": "dom7", "13": "dom7",
  "sus4(b7)": "sus4", "5": "power",
};

const INTERVALS: Record<string, number> = {
  "1": 0, b2: 1, "2": 2, b3: 3, "3": 4, "4": 5, b5: 6, "5": 7, "#5": 8, b6: 8,
  "6": 9, bb7: 9, b7: 10, "7": 11,
};

export interface ParsedChord {
  label: string;
  rootPc: PitchClass | null;
  quality: ChordQuality | null;
  /** The model's own quality text, e.g. "min9", "sus4(b7)" */
  extension: string;
  bassPc: PitchClass | null;
}

export function parseChordLabel(label: string): ParsedChord {
  if (label === "N" || label === "X") {
    return { label, rootPc: null, quality: null, extension: "", bassPc: null };
  }
  const [rootName, rest = "maj"] = label.split(":");
  const rootPc = ROOTS[rootName] ?? 0;
  const [qualityText, bassText] = rest.split("/");
  const bassPc =
    bassText !== undefined
      ? (((rootPc + (INTERVALS[bassText] ?? 0)) % 12) as PitchClass)
      : null;
  return {
    label,
    rootPc,
    quality: QUALITY_MAP[qualityText] ?? "maj",
    extension: qualityText,
    bassPc,
  };
}
