/**
 * Key estimate from chroma (Krumhansl–Kessler profiles) and from the chord
 * sequence (diatonic function weights), combined, with a tie-break for the
 * key whose tonic chord opens or closes the song. Key changes: the same
 * scores bar by bar, followed through the song with a cost for each change.
 */
import type { PitchClass } from "../../types/scalePlayer";
import { FLAT_NAMES, SHARP_NAMES } from "../tunings";

export type KeyMode = "major" | "minor";

export interface KeyCandidate {
  tonicPc: PitchClass;
  mode: KeyMode;
  name: string;
  /** Sharps (+) or flats (−) in the key signature */
  accidentals: number;
  score: number;
  chromaScore: number;
  chordScore: number;
  /** Bonus for starting or ending on this key's tonic chord */
  framingBonus: number;
}

const KK_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KK_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/** Weight of a chord (interval of its root above the tonic, quality) in a key */
const MAJOR_FUNCTIONS: Record<string, number> = {
  "0:maj": 1, "5:maj": 0.8, "7:maj": 0.9, "9:min": 0.7, "2:min": 0.6, "4:min": 0.5,
  "11:dim": 0.4, "7:dom7": 0.9, "0:maj7": 0.8, "5:maj7": 0.7, "2:min7": 0.6,
  "9:min7": 0.6, "4:min7": 0.5, "11:min7b5": 0.4,
};
const MINOR_FUNCTIONS: Record<string, number> = {
  "0:min": 1, "5:min": 0.8, "7:min": 0.6, "7:maj": 0.7, "7:dom7": 0.8, "8:maj": 0.7,
  "10:maj": 0.7, "3:maj": 0.6, "2:dim": 0.4, "0:min7": 0.8, "5:min7": 0.6,
  "8:maj7": 0.6, "3:maj7": 0.5, "2:min7b5": 0.4, "1:maj": 0.4, // ♭II (Phrygian)
};

function pearson(a: number[], b: number[]): number {
  const n = a.length;
  const ma = a.reduce((s, x) => s + x, 0) / n;
  const mb = b.reduce((s, x) => s + x, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
}

export function keyAccidentals(tonicPc: PitchClass, mode: KeyMode): number {
  const majorPc = mode === "major" ? tonicPc : (tonicPc + 3) % 12;
  const sharps = (majorPc * 7) % 12; // circle-of-fifths position
  return sharps <= 6 ? sharps : sharps - 12; // F♯ keeps 6 sharps; D♭ is −5
}

export function keyName(tonicPc: PitchClass, mode: KeyMode): string {
  const flats = keyAccidentals(tonicPc, mode) < 0;
  const names = flats ? FLAT_NAMES : SHARP_NAMES;
  return `${names[tonicPc]} ${mode}`;
}

export interface ChordSpan {
  rootPc: PitchClass | null;
  /** FretFlow chord quality, or "power" when the third is missing */
  quality: string | null;
  duration: number;
}

/**
 * Chroma counts less than the chord sequence: distortion adds strong odd
 * harmonics (a low A's 7th harmonic is a G) that the chord network has
 * learned to look past.
 */
const CHROMA_WEIGHT = 0.4;

/**
 * Relative keys (C major / A minor) share notes and chords, so their chroma
 * and chord scores come out nearly equal. Songs usually start or end on the
 * tonic chord: that decides between them.
 */
const OPENING_TONIC_BONUS = 0.12;
const CLOSING_TONIC_BONUS = 0.06;
/** Chords shorter than this are passing chords, not the opening or closing chord */
const FRAME_CHORD_SECONDS = 0.5;

function isTonicChord(c: ChordSpan, tonic: number, mode: KeyMode): boolean {
  if (c.rootPc !== tonic) return false;
  if (c.quality === "power") return true;
  return mode === "major"
    ? c.quality === "maj" || c.quality === "maj7"
    : c.quality === "min" || c.quality === "min7";
}

/** How well a chord belongs in a key (0 = not at all, 1 = its tonic chord) */
function chordWeight(c: ChordSpan, tonic: number, mode: KeyMode): number {
  if (c.rootPc === null || !c.quality) return 0;
  const functions = mode === "major" ? MAJOR_FUNCTIONS : MINOR_FUNCTIONS;
  const interval = (c.rootPc - tonic + 12) % 12;
  return c.quality === "power"
    ? Math.max(functions[`${interval}:maj`] ?? 0, functions[`${interval}:min`] ?? 0)
    : functions[`${interval}:${c.quality}`] ??
        (c.quality === "maj" || c.quality === "min" ? 0 : 0.15);
}

interface KeyScore {
  tonic: number;
  mode: KeyMode;
  chromaScore: number;
  chordScore: number;
}

/** Chroma and chord-function scores of all 24 keys, in a fixed order */
function keyScores(chromaProfile: number[], chords: ChordSpan[]): KeyScore[] {
  const chordTotal = chords.reduce((s, c) => s + (c.rootPc === null ? 0 : c.duration), 0) || 1;
  const out: KeyScore[] = [];
  for (let tonic = 0; tonic < 12; tonic++) {
    for (const mode of ["major", "minor"] as const) {
      const profile = mode === "major" ? KK_MAJOR : KK_MINOR;
      const rotated = profile.map((_, i) => profile[(i - tonic + 12) % 12]);
      const chromaScore = pearson(chromaProfile, rotated);
      let chordScore = 0;
      for (const c of chords) chordScore += chordWeight(c, tonic, mode) * c.duration;
      out.push({ tonic, mode, chromaScore, chordScore: chordScore / chordTotal });
    }
  }
  return out;
}

export function estimateKey(
  chromaProfile: number[],
  chords: ChordSpan[],
): KeyCandidate[] {
  const framing = chords.filter((c) => c.rootPc !== null && c.duration >= FRAME_CHORD_SECONDS);
  const opening = framing[0];
  const closing = framing.at(-1);
  return keyScores(chromaProfile, chords)
    .map(({ tonic, mode, chromaScore, chordScore }) => {
      const framingBonus =
        (opening && isTonicChord(opening, tonic, mode) ? OPENING_TONIC_BONUS : 0) +
        (closing && isTonicChord(closing, tonic, mode) ? CLOSING_TONIC_BONUS : 0);
      const pc = tonic as PitchClass;
      return {
        tonicPc: pc,
        mode,
        name: keyName(pc, mode),
        accidentals: keyAccidentals(pc, mode),
        chromaScore,
        chordScore,
        framingBonus,
        score: CHROMA_WEIGHT * chromaScore + (1 - CHROMA_WEIGHT) * chordScore + framingBonus,
      };
    })
    .sort((a, b) => b.score - a.score);
}

/** What one bar contributes to the key: its notes and its chords */
export interface BarKeyEvidence {
  bar: number;
  /** Chroma summed over the bar (any scale) */
  chroma: number[];
  /** Chords in the bar, durations clipped to the bar */
  chords: ChordSpan[];
  /** Bar length in seconds */
  duration: number;
}

export interface KeySection {
  fromBar: number;
  toBar: number;
  key: KeyCandidate;
  /**
   * How far this key signature leads the next best over the section, per bar
   * (score units; 0 when the song has one key)
   */
  margin: number;
}

/**
 * Cost of a key change, in bars of evidence: a key has to fit clearly better
 * for several bars before the song is said to change key. A borrowed chord or
 * two (B♭ in C major) stays in the key; a chorus a semitone up changes it.
 */
export const KEY_CHANGE_PENALTY = 1.5;
/** A chord at least this much at home in the old key can still belong to it */
const PIVOT_WEIGHT = 0.5;

/** Key signature of a key, as the pitch class of its major tonic (C major and A minor: 0) */
export function keySignatureOf(tonicPc: number, mode: KeyMode): number {
  return mode === "major" ? tonicPc : (tonicPc + 3) % 12;
}

/**
 * Key sections: each bar scores every key signature (the better of its major
 * and its relative minor key, so a verse in A minor and a chorus in C major
 * are one key), and the best path through the song pays KEY_CHANGE_PENALTY
 * for each change. Each section is then named major or minor from its own
 * chords; a song with one section keeps the whole-song key.
 */
export function estimateKeySections(
  bars: BarKeyEvidence[],
  songKeys: KeyCandidate[],
  penalty = KEY_CHANGE_PENALTY,
): KeySection[] {
  if (bars.length === 0 || songKeys.length === 0) return [];
  // Per bar, per signature
  const barScores = bars.map((bar) => {
    const covered = bar.chords.reduce((s, c) => s + (c.rootPc === null ? 0 : c.duration), 0);
    const coverage = bar.duration > 0 ? Math.min(1, covered / bar.duration) : 0;
    const scores = new Float64Array(12).fill(-Infinity);
    for (const k of keyScores(bar.chroma, bar.chords)) {
      const value = coverage * (CHROMA_WEIGHT * k.chromaScore + (1 - CHROMA_WEIGHT) * k.chordScore);
      const sig = keySignatureOf(k.tonic, k.mode);
      scores[sig] = Math.max(scores[sig], value);
    }
    return scores;
  });

  // Best path (Viterbi); a change costs `penalty`, staying is free
  const back: Int8Array[] = [];
  let total = Float64Array.from(barScores[0]);
  for (let b = 1; b < bars.length; b++) {
    let bestPrev = 0;
    for (let s = 1; s < 12; s++) if (total[s] > total[bestPrev]) bestPrev = s;
    const from = new Int8Array(12);
    const next = new Float64Array(12);
    for (let s = 0; s < 12; s++) {
      const stay = total[s];
      const move = total[bestPrev] - penalty;
      from[s] = move > stay ? bestPrev : s;
      next[s] = Math.max(stay, move) + barScores[b][s];
    }
    back.push(from);
    total = next;
  }
  let sig = 0;
  for (let s = 1; s < 12; s++) if (total[s] > total[sig]) sig = s;
  const path = new Array<number>(bars.length);
  for (let b = bars.length - 1; b >= 0; b--) {
    path[b] = sig;
    if (b > 0) sig = back[b - 1][sig];
  }

  // Runs of one signature
  const runs: { first: number; last: number; sig: number }[] = [];
  path.forEach((s, b) => {
    const run = runs.at(-1);
    if (run && run.sig === s) run.last = b;
    else runs.push({ first: b, last: b, sig: s });
  });
  if (runs.length === 1) {
    return [{ fromBar: bars[0].bar, toBar: bars[bars.length - 1].bar, key: songKeys[0], margin: 0 }];
  }

  const nameRun = (first: number, last: number, sig: number): KeyCandidate => {
    const chroma = new Array<number>(12).fill(0);
    const chords: ChordSpan[] = [];
    for (let b = first; b <= last; b++) {
      bars[b].chroma.forEach((x, pc) => (chroma[pc] += x));
      chords.push(...bars[b].chords);
    }
    const ranked = estimateKey(chroma, chords);
    return ranked.find((k) => keySignatureOf(k.tonicPc, k.mode) === sig) ?? ranked[0];
  };
  let keys = runs.map((run) => nameRun(run.first, run.last, run.sig));

  // A chord both keys share (the E before a move from A minor to A major)
  // still belongs to the old key: the new key starts with a chord of its own,
  // or with its tonic chord
  for (let r = 1; r < runs.length; r++) {
    const old = keys[r - 1];
    const next = keys[r];
    while (runs[r].first < runs[r].last) {
      const chords = bars[runs[r].first].chords.filter((c) => c.rootPc !== null);
      const shared =
        chords.length > 0 &&
        chords.every(
          (c) =>
            chordWeight(c, old.tonicPc, old.mode) >= PIVOT_WEIGHT &&
            !isTonicChord(c, next.tonicPc, next.mode),
        );
      if (!shared) break;
      runs[r - 1].last++;
      runs[r].first++;
    }
  }
  keys = runs.map((run) => nameRun(run.first, run.last, run.sig));

  return runs.map((run, r) => {
    // Lead over the best other signature across the whole section, per bar
    const sums = new Float64Array(12);
    for (let b = run.first; b <= run.last; b++) {
      for (let s = 0; s < 12; s++) sums[s] += barScores[b][s];
    }
    let other = -Infinity;
    for (let s = 0; s < 12; s++) if (s !== run.sig) other = Math.max(other, sums[s]);
    return {
      fromBar: bars[run.first].bar,
      toBar: bars[run.last].bar,
      key: keys[r],
      margin: (sums[run.sig] - other) / (run.last - run.first + 1),
    };
  });
}
