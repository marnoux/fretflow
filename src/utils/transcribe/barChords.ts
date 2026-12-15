/**
 * Chord per bar: snaps decoded chord segments to the bar grid, adds a
 * confidence and runner-up alternatives, and relabels triads whose third the
 * model can't settle as power chords (the network has no power-chord class).
 */
import type { ChordQuality, PitchClass } from "../../types/scalePlayer";
import { CHORD_QUALITY_SUFFIX } from "../musicTheory";
import { FLAT_NAMES, SHARP_NAMES } from "../tunings";
import {
  CHORD_HOP_SECONDS,
  CHORD_LABELS,
  averagePosterior,
  parseChordLabel,
  type ChordSegment,
} from "./chordDecoder";
import { CQT_BINS, CQT_FMIN, CQT_BINS_PER_OCTAVE, type CqtResult } from "./cqt";
import calibration from "./cqtCalibration.json";
import type { BarInfo } from "./rhythm";

/**
 * The network has no power-chord class, and a distorted fifth reads as major
 * (the sum tone of root and fifth lands on the major third). When the major-
 * and minor-third readings of the same root are this close, the third is
 * treated as absent and the chord is shown as a power chord.
 */
export const POWER_CHORD_AMBIGUITY = 0.25;

const MINOR_THIRD_QUALITIES = new Set<ChordQuality>(["min", "min7", "min7b5", "dim", "dim7"]);
const MAJOR_THIRD_QUALITIES = new Set<ChordQuality>(["maj", "dom7", "maj7", "aug"]);

export interface BarChordPart {
  label: string;
  symbol: string;
  rootPc: PitchClass | null;
  quality: ChordQuality | null;
  bassPc: PitchClass | null;
  /** Beat (0-based) within the bar where this chord starts */
  startBeat: number;
  beats: number;
  confidence: number;
  /**
   * Weaker / stronger of the same root's minor- and major-third probability;
   * at or above POWER_CHORD_AMBIGUITY the chord is shown as a power chord
   */
  thirdAmbiguity: number | null;
  alternatives: { symbol: string; label: string; probability: number }[];
}

export interface BarChords {
  bar: number;
  parts: BarChordPart[];
}

export function chordSymbol(
  rootPc: PitchClass | null,
  quality: ChordQuality | null,
  bassPc: PitchClass | null,
  preferFlats: boolean,
): string {
  if (rootPc === null || quality === null) return "N.C.";
  const names = preferFlats ? FLAT_NAMES : SHARP_NAMES;
  const base = `${names[rootPc]}${CHORD_QUALITY_SUFFIX[quality]}`;
  return bassPc !== null && bassPc !== rootPc ? `${base}/${names[bassPc]}` : base;
}

/** Linear-amplitude chroma between C2 and C7 for frames [first, last) */
export function rangeChroma(cqt: CqtResult, first: number, last: number): number[] {
  const gains = calibration.gains as number[];
  const lo = Math.ceil(CQT_BINS_PER_OCTAVE * Math.log2(65.41 / CQT_FMIN));
  const hi = Math.floor(CQT_BINS_PER_OCTAVE * Math.log2(2093 / CQT_FMIN));
  const chroma = new Array<number>(12).fill(0);
  for (let t = Math.max(0, first); t < Math.min(cqt.frames, last); t++) {
    const row = t * CQT_BINS;
    for (let k = lo; k <= hi; k++) {
      const pc = (Math.round(k / 3) + 6) % 12;
      chroma[pc] += cqt.data[row + k] / gains[k];
    }
  }
  return chroma;
}

/** Minor-third / major-third ambiguity of one root's readings */
export function thirdAmbiguity(posterior: Float64Array, rootPc: number): number | null {
  let major = 0;
  let minor = 0;
  CHORD_LABELS.forEach((label, v) => {
    const parsed = parseChordLabel(label);
    if (parsed.rootPc !== rootPc || parsed.quality === null) return;
    if (MAJOR_THIRD_QUALITIES.has(parsed.quality)) major += posterior[v];
    else if (MINOR_THIRD_QUALITIES.has(parsed.quality)) minor += posterior[v];
  });
  const strong = Math.max(major, minor);
  return strong > 0 ? Math.min(major, minor) / strong : null;
}

export function barChords(
  bars: BarInfo[],
  segments: ChordSegment[],
  observations: Float32Array,
  /** Spell with flats: for the whole song, or bar by bar (key changes) */
  flats: boolean | ((barNumber: number) => boolean),
): BarChords[] {
  return bars.map((bar) => {
    const preferFlats = typeof flats === "function" ? flats(bar.number) : flats;
    const length = bar.end - bar.start;
    const overlaps = segments
      .map((s) => ({
        seg: s,
        overlap: Math.min(bar.end, s.end) - Math.max(bar.start, s.start),
      }))
      .filter((o) => o.overlap > 0)
      .sort((a, b) => b.overlap - a.overlap);

    // One chord, or two when a second one holds at least 30 % of the bar
    const picked = overlaps.slice(0, 1);
    const second = overlaps[1];
    if (second && second.overlap >= 0.3 * length && second.seg.label !== "N") {
      picked.push(second);
    }
    picked.sort((a, b) => a.seg.start - b.seg.start);

    const beatIndex = (time: number) => {
      let best = 0;
      bar.beatTimes.forEach((t, i) => {
        if (Math.abs(t - time) < Math.abs(bar.beatTimes[best] - time)) best = i;
      });
      return best;
    };
    const boundaries = picked.map((p, i) =>
      i === 0 ? 0 : beatIndex(p.seg.start),
    );
    const parts: BarChordPart[] = [];
    picked.forEach((p, i) => {
      const startBeat = boundaries[i];
      const endBeat = i + 1 < picked.length ? boundaries[i + 1] : bar.beatsInBar;
      if (endBeat <= startBeat) return;
      const t0 = i === 0 ? bar.start : bar.beatTimes[startBeat];
      const t1 = endBeat < bar.beatsInBar ? bar.beatTimes[endBeat] : bar.end;
      const f0 = Math.round(t0 / CHORD_HOP_SECONDS);
      const f1 = Math.max(f0 + 1, Math.round(t1 / CHORD_HOP_SECONDS));
      const posterior = averagePosterior(observations, f0, f1);
      const parsed = parseChordLabel(p.seg.label);
      let quality = parsed.quality;
      let ambiguity: number | null = null;
      if (parsed.rootPc !== null && (parsed.extension === "maj" || parsed.extension === "min")) {
        ambiguity = thirdAmbiguity(posterior, parsed.rootPc);
        if (ambiguity !== null && ambiguity >= POWER_CHORD_AMBIGUITY) quality = "power";
      }
      const chosen = CHORD_LABELS.indexOf(p.seg.label);
      const ranked = Array.from(posterior.keys())
        .sort((a, b) => posterior[b] - posterior[a])
        .filter((v) => v !== chosen)
        .slice(0, 3);
      parts.push({
        label: p.seg.label,
        symbol: chordSymbol(parsed.rootPc, quality, parsed.bassPc, preferFlats),
        rootPc: parsed.rootPc,
        quality,
        bassPc: parsed.bassPc,
        startBeat,
        beats: endBeat - startBeat,
        confidence: chosen >= 0 ? posterior[chosen] : 0,
        thirdAmbiguity: ambiguity,
        alternatives: ranked.map((v) => {
          const alt = parseChordLabel(CHORD_LABELS[v]);
          return {
            label: alt.label,
            symbol: chordSymbol(alt.rootPc, alt.quality, alt.bassPc, preferFlats),
            probability: posterior[v],
          };
        }),
      });
    });
    return { bar: bar.number, parts };
  });
}
