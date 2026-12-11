/**
 * Picks where on the neck to play a run of pitches, so a scale played by pitch
 * alone ("Hear the scale") can be shown at exact string/fret positions.
 *
 * Viterbi search over every (string, fret) that produces each pitch: notes inside
 * the preferred hand position cost nothing, leaving it costs a lot, and moving
 * between notes costs per fret and per string crossed — which yields the compact,
 * box-shaped fingering a player would actually use.
 */

export interface FingeredNote {
  stringIndex: number;
  fret: number;
  midi: number;
}

interface Candidate {
  stringIndex: number;
  fret: number;
}

export function fingerMidiSequence(params: {
  midis: readonly number[];
  /** Open-string MIDI notes, lowest string first */
  openMidi: readonly number[];
  maxFret: number;
  /** First fret of the preferred ~5-fret hand position */
  positionStart: number;
}): FingeredNote[] | null {
  const { midis, openMidi, maxFret, positionStart } = params;
  if (midis.length === 0) return [];

  const windowLo = Math.max(0, positionStart - 1);
  const windowHi = positionStart + 4;

  const candidatesFor = (midi: number): Candidate[] => {
    const out: Candidate[] = [];
    openMidi.forEach((open, stringIndex) => {
      const fret = midi - open;
      if (fret >= 0 && fret <= maxFret) out.push({ stringIndex, fret });
    });
    return out;
  };

  const placeCost = (c: Candidate): number => {
    if (c.fret === 0) return positionStart <= 2 ? 0.2 : 4;
    if (c.fret < windowLo) return 3 * (windowLo - c.fret);
    if (c.fret > windowHi) return 3 * (c.fret - windowHi);
    return 0;
  };

  const moveCost = (a: Candidate, b: Candidate): number => {
    const fretMove = a.fret === 0 || b.fret === 0 ? 0.5 : Math.abs(a.fret - b.fret);
    const stringMove = Math.abs(a.stringIndex - b.stringIndex);
    return fretMove * 0.8 + stringMove * 0.6 + (stringMove === 0 && fretMove > 4 ? 2 : 0);
  };

  const layers = midis.map(candidatesFor);
  if (layers.some((l) => l.length === 0)) return null;

  let costs = layers[0].map(placeCost);
  const back: number[][] = [layers[0].map(() => -1)];
  for (let i = 1; i < layers.length; i += 1) {
    const layer = layers[i];
    const prevLayer = layers[i - 1];
    const nextCosts: number[] = [];
    const nextBack: number[] = [];
    for (const c of layer) {
      let best = Number.POSITIVE_INFINITY;
      let bestIdx = 0;
      prevLayer.forEach((p, pi) => {
        const total = costs[pi] + moveCost(p, c);
        if (total < best) {
          best = total;
          bestIdx = pi;
        }
      });
      nextCosts.push(best + placeCost(c));
      nextBack.push(bestIdx);
    }
    costs = nextCosts;
    back.push(nextBack);
  }

  let idx = costs.indexOf(Math.min(...costs));
  const path: FingeredNote[] = [];
  for (let i = layers.length - 1; i >= 0; i -= 1) {
    const c = layers[i][idx];
    path.push({ stringIndex: c.stringIndex, fret: c.fret, midi: midis[i] });
    idx = back[i][idx];
  }
  return path.reverse();
}
