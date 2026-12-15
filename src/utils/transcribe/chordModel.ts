/**
 * Runs the chord network over a song in overlapping windows and checks what
 * comes back.
 *
 * Windows: on WebGPU, one pass over a whole 4½-minute song (11,887 frames)
 * comes back as "no chord" almost everywhere, on a desktop GPU and on
 * Chrome's software adapter alike, while 3,840 frames match the CPU exactly.
 * Windows of ~70 s (plus ~9 s context each side) also bound memory on phones
 * (one whole pass needs 183 MB per activation buffer). On the test songs
 * windowing matched or beat one whole pass: the network's instance norm
 * adapts to each window.
 *
 * Check: every head must hold probabilities that sum to one, and a loud
 * window must not come back as almost nothing but "no chord". A window that
 * fails is run again on the fallback runner (the CPU) when there is one.
 */
import { HEAD_SIZES, type ChordHeads, type HeadName } from "./chordDecoder";
import { CQT_BINS } from "./cqt";

/** Frames per window kept in the result (~71 s at 512 / 22,050 s per frame) */
export const CHORD_WINDOW_FRAMES = 3072;
/** Extra context each side of a window, dropped from the result (~9 s) */
export const CHORD_OVERLAP_FRAMES = 384;

export type ChordRunner = (cqt: Float32Array, frames: number) => Promise<ChordHeads>;

export interface ChordModelCheck {
  windows: number;
  /** Windows whose output failed the check and were run again on the fallback */
  fallbackWindows: number;
  /** Frames still failing the check after any fallback (decoded as no chord) */
  badFrames: number;
}

/** A frame is loud when its CQT energy reaches this share of the song's median frame */
const LOUD_SHARE_OF_MEDIAN = 0.1;
/** A window is suspect when most of it is loud yet this share of its loud frames read "no chord" */
const NO_CHORD_SUSPECT_SHARE = 0.9;

const HEAD_NAMES = Object.keys(HEAD_SIZES) as HeadName[];

/** Frames where any head is not a probability distribution */
export function badHeadFrames(heads: ChordHeads): number {
  let bad = 0;
  for (let t = 0; t < heads.frames; t++) {
    const ok = HEAD_NAMES.every((name) => {
      const size = HEAD_SIZES[name];
      let sum = 0;
      for (let k = 0; k < size; k++) {
        const p = heads[name][t * size + k];
        if (!(p >= 0 && p <= 1.0001)) return false; // also catches NaN
        sum += p;
      }
      return Math.abs(sum - 1) <= 0.02;
    });
    if (!ok) bad++;
  }
  return bad;
}

/** CQT energy per frame */
function frameEnergy(cqt: Float32Array, frames: number): Float64Array {
  const energy = new Float64Array(frames);
  for (let t = 0; t < frames; t++) {
    let sum = 0;
    for (let k = 0; k < CQT_BINS; k++) sum += cqt[t * CQT_BINS + k];
    energy[t] = sum;
  }
  return energy;
}

/**
 * True when most of the window is loud yet nearly all of its loud frames read
 * "no chord" (triad class 0): output that is valid but wrong.
 */
function readsSilentWhileLoud(heads: ChordHeads, loud: (t: number) => boolean): boolean {
  let loudFrames = 0;
  let noChord = 0;
  const size = HEAD_SIZES.triad;
  for (let t = 0; t < heads.frames; t++) {
    if (!loud(t)) continue;
    loudFrames++;
    let best = 0;
    for (let k = 1; k < size; k++) if (heads.triad[t * size + k] > heads.triad[t * size + best]) best = k;
    if (best === 0) noChord++;
  }
  return loudFrames >= 0.5 * heads.frames && noChord >= NO_CHORD_SUSPECT_SHARE * loudFrames;
}

export async function runChordModel(
  cqt: Float32Array,
  frames: number,
  run: ChordRunner,
  options: {
    fallback?: ChordRunner;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<{ heads: ChordHeads; check: ChordModelCheck }> {
  const heads = { frames } as ChordHeads;
  for (const name of HEAD_NAMES) heads[name] = new Float32Array(frames * HEAD_SIZES[name]);
  const total = Math.max(1, Math.ceil(frames / CHORD_WINDOW_FRAMES));
  const check: ChordModelCheck = { windows: total, fallbackWindows: 0, badFrames: 0 };
  const energy = frameEnergy(cqt, frames);
  const sorted = Float64Array.from(energy).sort();
  const loudLevel = LOUD_SHARE_OF_MEDIAN * (sorted[sorted.length >> 1] ?? 0);

  for (let w = 0; w < total; w++) {
    options.onProgress?.(w, total);
    const start = w * CHORD_WINDOW_FRAMES;
    const keepEnd = Math.min(frames, start + CHORD_WINDOW_FRAMES);
    const lo = Math.max(0, start - CHORD_OVERLAP_FRAMES);
    const hi = Math.min(frames, keepEnd + CHORD_OVERLAP_FRAMES);
    const input = cqt.subarray(lo * CQT_BINS, hi * CQT_BINS);
    let out = await run(input, hi - lo);
    const suspect = () =>
      badHeadFrames(out) > 0 || readsSilentWhileLoud(out, (t) => energy[lo + t] > loudLevel);
    if (options.fallback && suspect()) {
      check.fallbackWindows++;
      out = await options.fallback(input, hi - lo);
    }
    for (const name of HEAD_NAMES) {
      const size = HEAD_SIZES[name];
      heads[name].set(
        out[name].subarray((start - lo) * size, (keepEnd - lo) * size),
        start * size,
      );
    }
  }
  options.onProgress?.(total, total);
  check.badFrames = badHeadFrames(heads);
  return { heads, check };
}
