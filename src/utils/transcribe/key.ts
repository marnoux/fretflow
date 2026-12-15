/**
 * Key estimate from chroma (Krumhansl–Kessler profiles) and from the chord
 * sequence (diatonic function weights), combined, with a tie-break for the
 * key whose tonic chord opens or closes the song.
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

export function estimateKey(
  chromaProfile: number[],
  chords: ChordSpan[],
): KeyCandidate[] {
  const chordTotal = chords.reduce((s, c) => s + (c.rootPc === null ? 0 : c.duration), 0) || 1;
  const framing = chords.filter((c) => c.rootPc !== null && c.duration >= FRAME_CHORD_SECONDS);
  const opening = framing[0];
  const closing = framing.at(-1);
  const candidates: KeyCandidate[] = [];
  for (let tonic = 0; tonic < 12; tonic++) {
    for (const mode of ["major", "minor"] as const) {
      const profile = mode === "major" ? KK_MAJOR : KK_MINOR;
      const rotated = profile.map((_, i) => profile[(i - tonic + 12) % 12]);
      const chromaScore = pearson(chromaProfile, rotated);
      const functions = mode === "major" ? MAJOR_FUNCTIONS : MINOR_FUNCTIONS;
      let chordScore = 0;
      for (const c of chords) {
        if (c.rootPc === null || !c.quality) continue;
        const interval = (c.rootPc - tonic + 12) % 12;
        const weight =
          c.quality === "power"
            ? Math.max(
                functions[`${interval}:maj`] ?? 0,
                functions[`${interval}:min`] ?? 0,
              )
            : functions[`${interval}:${c.quality}`] ??
              (c.quality === "maj" || c.quality === "min" ? 0 : 0.15);
        chordScore += weight * c.duration;
      }
      chordScore /= chordTotal;
      const framingBonus =
        (opening && isTonicChord(opening, tonic, mode) ? OPENING_TONIC_BONUS : 0) +
        (closing && isTonicChord(closing, tonic, mode) ? CLOSING_TONIC_BONUS : 0);
      const pc = tonic as PitchClass;
      candidates.push({
        tonicPc: pc,
        mode,
        name: keyName(pc, mode),
        accidentals: keyAccidentals(pc, mode),
        chromaScore,
        chordScore,
        framingBonus,
        score: CHROMA_WEIGHT * chromaScore + (1 - CHROMA_WEIGHT) * chordScore + framingBonus,
      });
    }
  }
  return candidates.sort((a, b) => b.score - a.score);
}
