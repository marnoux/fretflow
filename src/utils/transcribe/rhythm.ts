/**
 * Bars, time signature sections and tempo map from beat and downbeat times.
 */

export interface BarInfo {
  /** 1-based bar number */
  number: number;
  start: number;
  end: number;
  beatTimes: number[];
  beatsInBar: number;
  bpm: number;
  /** True for the final bar when it ends before a full bar's worth of beats */
  incomplete: boolean;
}

export interface MeterSection {
  fromBar: number;
  toBar: number;
  beatsPerBar: number;
  timeSignature: string;
}

export interface TempoSection {
  fromBar: number;
  toBar: number;
  bpm: number;
  /** Beat-to-beat spread within the section, as a fraction of the beat */
  spread: number;
}

export interface BeatPosition {
  time: number;
  beatInBar: number;
  beatsInBar: number;
}

export interface RhythmAnalysis {
  pickupBeats: number[];
  bars: BarInfo[];
  beats: BeatPosition[];
  meterSections: MeterSection[];
  tempoSections: TempoSection[];
  /** Most common beats per bar */
  beatsPerBar: number;
  timeSignature: string;
  /** Tempo of the whole song from the steady beat intervals */
  mainBpm: number;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : 0.5 * (s[m - 1] + s[m]);
}

/**
 * Beat period: the mean of the intervals within 15 % of the median. Beat
 * times come in 20 ms frames, so a lone median snaps 110 BPM (0.545 s) to
 * 0.54 s (111.1 BPM); averaging the intervals near it recovers the tempo.
 */
export function robustPeriod(ibis: number[]): number {
  const mid = median(ibis);
  if (mid <= 0) return 0;
  const near = ibis.filter((x) => Math.abs(x - mid) <= 0.15 * mid);
  return near.length > 0 ? near.reduce((s, x) => s + x, 0) / near.length : mid;
}

/** Longest beat-number gap whose slope beatPeriodOf uses */
const PERIOD_MAX_LAG = 16;

/**
 * Beat period of a run of beat times: the median of the slopes between pairs
 * of beats (Theil–Sen) up to 16 beats apart. Every beat counts, so 20 ms
 * frame steps and tracker jitter average out, and a stray beat only moves
 * a few of the slopes.
 */
export function beatPeriodOf(times: number[]): number {
  const slopes: number[] = [];
  for (let i = 0; i < times.length; i++) {
    for (
      let j = i + 1;
      j < Math.min(times.length, i + 1 + PERIOD_MAX_LAG);
      j++
    ) {
      slopes.push((times[j] - times[i]) / (j - i));
    }
  }
  return slopes.length > 0 ? median(slopes) : 0;
}

/**
 * Puts back beats the tracker dropped: a gap of about two beats, judged
 * against three steady intervals before it or three after it (so a missed
 * beat right at a tempo change is still found), gets a beat in the middle.
 */
export function fillMissedBeats(beatTimes: number[]): number[] {
  const beats = [...beatTimes].sort((a, b) => a - b);
  const ibis = beats.slice(1).map((t, i) => t - beats[i]);
  const out: number[] = beats.slice(0, 1);
  ibis.forEach((gap, i) => {
    // Only next to steady beats: inside erratic tracking a long gap means nothing
    const steadyPeriod = (side: number[]) => {
      const period = median(side);
      return side.length === 3 &&
        side.every((x) => Math.abs(x - period) <= 0.1 * period)
        ? period
        : 0;
    };
    const before = steadyPeriod(ibis.slice(Math.max(0, i - 3), i));
    const after = steadyPeriod(ibis.slice(i + 1, i + 4));
    const doubled = (period: number) =>
      period > 0 && gap >= 1.75 * period && gap <= 2.25 * period;
    if (doubled(before) || doubled(after)) out.push(beats[i] + gap / 2);
    out.push(beats[i + 1]);
  });
  return out;
}

/**
 * The beat tracker sometimes follows a half-time feel: beats twice as far
 * apart for a stretch of a song that keeps its pulse (bars 138–146 of a
 * 180 BPM song came out at 90). A run of at least four such intervals gets
 * the in-between beats back, so the song is counted at one tempo.
 */
export function foldHalfTime(beatTimes: number[]): number[] {
  const beats = [...beatTimes].sort((a, b) => a - b);
  const ibis = beats.slice(1).map((t, i) => t - beats[i]);
  const main = median(ibis);
  if (!(main > 0)) return beats;
  const isHalf = (x: number) => x >= 1.84 * main && x <= 2.16 * main;
  const out = beats.slice(0, 1);
  let k = 0;
  while (k < ibis.length) {
    let j = k;
    while (j < ibis.length && isHalf(ibis[j])) j++;
    const fold = j - k >= 4;
    if (j === k) j = k + 1; // not half time: copy this beat
    for (let m = k; m < j; m++) {
      if (fold) out.push(beats[m] + ibis[m] / 2);
      out.push(beats[m + 1]);
    }
    k = j;
  }
  return out;
}

/** A new tempo section needs the beat spacing to move by more than this, and stay */
const TEMPO_JUMP = 0.04;
/** Beats compared either side of a possible tempo change */
const TEMPO_WINDOW = 8;
/** Adjacent tempo sections closer than this are one section */
const SAME_TEMPO = 0.025;

/** Sum of absolute deviations from the median: the cost of calling these values one tempo */
function spreadCost(values: number[]): number {
  const m = median(values);
  return values.reduce((s, x) => s + Math.abs(x - m), 0);
}

/**
 * Indices of the beats where a new tempo starts: the beat period of the next
 * eight beats differs from the eight before by more than 4 %, placed where
 * splitting the spacing in two fits best. Neighbouring stretches that end up
 * within 2.5 % of each other are one tempo, so their break is dropped.
 */
export function tempoBreaks(beats: number[]): number[] {
  const ibis = beats.slice(1).map((t, i) => t - beats[i]);
  const logs = ibis.map((x) => Math.log(Math.max(1e-6, x)));
  const W = TEMPO_WINDOW;
  // Not the median interval: that moves in 20 ms steps, 6 % at a time at
  // 180 BPM, so tracker noise alone would look like tempo changes
  const jump = new Float64Array(ibis.length);
  for (let k = W; k + W <= ibis.length; k++) {
    const before = beatPeriodOf(beats.slice(k - W, k + 1));
    const after = beatPeriodOf(beats.slice(k, k + W + 1));
    jump[k] = before > 0 && after > 0 ? Math.abs(Math.log(after / before)) : 0;
  }
  const breaks: number[] = [];
  let k = W;
  while (k + W <= ibis.length) {
    if (jump[k] <= Math.log(1 + TEMPO_JUMP)) {
      k++;
      continue;
    }
    // Place the change where two flat stretches fit best: split one fixed span
    // around this point in two (a split with flat sides that misses the change
    // leaves the far side mixed)
    const lo = Math.max(0, k - W);
    const hi = Math.min(ibis.length, k + 2 * W);
    let best = k;
    let bestCost = Infinity;
    for (
      let j = Math.max(lo + 1, k - W / 2);
      j <= Math.min(hi - 1, k + W);
      j++
    ) {
      const cost =
        spreadCost(logs.slice(lo, j)) + spreadCost(logs.slice(j, hi));
      if (cost < bestCost) {
        bestCost = cost;
        best = j;
      }
    }
    if (breaks.length === 0 || best - breaks[breaks.length - 1] >= W)
      breaks.push(best);
    k = Math.max(k + 1, best + W);
  }
  return mergeSameTempo(beats, breaks);
}

/** Drops each break between two stretches whose beat periods are within 2.5 % */
function mergeSameTempo(beats: number[], breaks: number[]): number[] {
  const kept: number[] = [];
  let start = 0;
  breaks.forEach((k, n) => {
    const end = breaks[n + 1] ?? beats.length - 1;
    const before = beatPeriodOf(beats.slice(start, k + 1));
    const after = beatPeriodOf(beats.slice(k, end + 1));
    if (before > 0 && after > 0 && Math.abs(after / before - 1) < SAME_TEMPO)
      return;
    kept.push(k);
    start = k;
  });
  return kept;
}

/** Largest shift smoothing may make to a beat; more than this is real timing */
const MAX_SMOOTHING_SECONDS = 0.03;
/** Beats each side that the smoothing line is fitted through */
const SMOOTHING_REACH = 8;

/**
 * Beat times come in 20 ms steps: at 180 BPM that alone swings a bar's tempo
 * between 177 and 183, and makes a steady 110 BPM alternate 107/111 from
 * beat to beat in the MIDI tempo map. Each beat is moved onto a straight line
 * fitted through its neighbours (eight each side, never across a tempo
 * change), but never by more than 30 ms (a beat further off moves 30 ms
 * towards the line), so every beat stays on the music.
 */
export function smoothBeatTimes(
  times: number[],
  tempoStarts: Set<number>,
): number[] {
  const sectionOf: number[] = [];
  let section = 0;
  times.forEach((_, i) => {
    if (i > 0 && tempoStarts.has(i)) section++;
    sectionOf.push(section);
  });
  return times.map((time, i) => {
    let n = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let sxy = 0;
    for (
      let j = Math.max(0, i - SMOOTHING_REACH);
      j <= Math.min(times.length - 1, i + SMOOTHING_REACH);
      j++
    ) {
      if (sectionOf[j] !== sectionOf[i]) continue;
      n++;
      sx += j;
      sy += times[j];
      sxx += j * j;
      sxy += j * times[j];
    }
    const denominator = n * sxx - sx * sx;
    if (n < 3 || denominator === 0) return time;
    const slope = (n * sxy - sx * sy) / denominator;
    const fitted = (sy - slope * sx) / n + slope * i;
    const shift = Math.max(
      -MAX_SMOOTHING_SECONDS,
      Math.min(MAX_SMOOTHING_SECONDS, fitted - time),
    );
    return time + shift;
  });
}

export function timeSignatureFor(beatsPerBar: number): string {
  return `${beatsPerBar}/4`;
}

/** Indices of the beats nearest each downbeat (within 35 % of a beat), ascending */
export function snapDownbeats(
  beats: number[],
  downbeatTimes: number[],
): number[] {
  const ibis = beats.slice(1).map((t, i) => t - beats[i]);
  const beatPeriod = median(ibis) || 0.5;
  const downbeatIdx = new Set<number>();
  for (const d of downbeatTimes) {
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < beats.length; i++) {
      const dist = Math.abs(beats[i] - d);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    if (best >= 0 && bestDist < 0.35 * beatPeriod) downbeatIdx.add(best);
  }
  return [...downbeatIdx].sort((a, b) => a - b);
}

export interface MeterCheck {
  /** Share of the tracker's own bars (all but the last) with the most common length */
  regularity: number;
  /** Share of beat intervals within 15 % of the local (9-beat) median */
  steadiness: number;
  /** Main time signature: the best steady grid by the downbeat evidence, or the one asked for */
  beatsPerBar: number;
  /** Mean evidence on that grid's downbeats minus elsewhere */
  contrast: number;
  /** True when the bars were counted (always, now; the tracker's own downbeats are not used) */
  counted: boolean;
  /** True when the time signature was fixed by the caller */
  forced: boolean;
  /** Bar-length changes in the counted bars */
  meterChanges: number;
}

export function beatSteadiness(beats: number[]): number {
  const ibis = beats.slice(1).map((t, i) => t - beats[i]);
  if (ibis.length === 0) return 0;
  let steady = 0;
  ibis.forEach((x, i) => {
    const local = median(ibis.slice(Math.max(0, i - 4), i + 5));
    if (local > 0 && Math.abs(x - local) <= 0.15 * local) steady++;
  });
  return steady / ibis.length;
}

/** Small preference for common meters; 2 loses to 4 unless clearly better */
const METER_PRIOR: Record<number, number> = {
  2: -0.08,
  3: 0.02,
  4: 0.05,
  5: 0,
  6: -0.02,
  7: 0,
};

/** Bar lengths in beats the bar counter may use */
const BAR_LENGTHS = [2, 3, 4, 5, 6, 7, 8];
/**
 * Cost of changing bar length, in log-evidence units. A stray 2/4 bar inside
 * 4/4 costs two changes, so it needs the downbeats of the bars after it to
 * clearly move; one accented beat 4 never pays for it.
 */
export const METER_CHANGE_PENALTY = 6;
/** Largest score one beat can add or take away for starting a bar */
export const DOWNBEAT_SCORE_CAP = 2;
/**
 * Extra cost for each bar outside the main time signature. At least what one
 * beat can gain: otherwise a stretch with strong half-bar accents (chords
 * changing every two beats, a half-time backbeat) reads as 2/4, and bars with
 * a silent pushed downbeat merge into 8/4. A real section in another time
 * signature gains far more than this, because the main grid misplaces every
 * bar line in it.
 */
const OFF_METER_BAR_PENALTY = DOWNBEAT_SCORE_CAP;
/** Effectively forbids any change when the time signature is fixed */
const FORCED_CHANGE_PENALTY = 1e9;

/**
 * How much each beat looks like a downbeat, measured against this song's own
 * evidence: the typical evidence on the main grid's downbeats and on its other
 * beats (best phase), and a straight line between them (the log-likelihood
 * ratio of two normal distributions with one spread), capped at ±2.
 * Positive: more like a downbeat than an ordinary beat of this song.
 *
 * Raw log-probabilities can't be used: in a song where all evidence is weak
 * (below 0.5), every bar line would cost score, so longer bars would always
 * look better, and bars of 6–8 beats crept in wherever a change paid for
 * itself.
 */
export function downbeatScores(evidence: number[], mainBeatsPerBar: number): Float64Array {
  const n = evidence.length;
  const scores = new Float64Array(n);
  if (n < 2 * mainBeatsPerBar) return scores;
  let best = { contrast: -Infinity, phase: 0 };
  for (let phase = 0; phase < mainBeatsPerBar; phase++) {
    let on = 0;
    let onCount = 0;
    let off = 0;
    evidence.forEach((e, i) => {
      if ((i - phase) % mainBeatsPerBar === 0) {
        on += e;
        onCount++;
      } else off += e;
    });
    const contrast = on / Math.max(1, onCount) - off / Math.max(1, n - onCount);
    if (contrast > best.contrast) best = { contrast, phase };
  }
  let down = 0;
  let downCount = 0;
  let other = 0;
  evidence.forEach((e, i) => {
    if ((i - best.phase) % mainBeatsPerBar === 0) {
      down += e;
      downCount++;
    } else other += e;
  });
  const meanDown = down / Math.max(1, downCount);
  const meanOther = other / Math.max(1, n - downCount);
  if (!(meanDown > meanOther)) return scores; // no downbeat pattern at all: count evenly
  let squares = 0;
  evidence.forEach((e, i) => {
    const mean = (i - best.phase) % mainBeatsPerBar === 0 ? meanDown : meanOther;
    squares += (e - mean) ** 2;
  });
  const variance = Math.max(1e-4, squares / n);
  const middle = (meanDown + meanOther) / 2;
  const slope = (meanDown - meanOther) / variance;
  evidence.forEach((e, i) => {
    scores[i] = Math.max(-DOWNBEAT_SCORE_CAP, Math.min(DOWNBEAT_SCORE_CAP, slope * (e - middle)));
  });
  return scores;
}

/**
 * Counts bars over the beats (Viterbi over bar length × position in the bar).
 * It keeps counting in the main time signature, from whatever position the
 * first beat falls on (a pickup), and starts a bar of another length only
 * where the downbeat evidence of the beats that follow pays for the change.
 * Returns the indices of the beats that start a bar.
 */
export function countBars(
  evidence: number[],
  mainBeatsPerBar: number,
  changePenalty = METER_CHANGE_PENALTY,
): number[] {
  const n = evidence.length;
  if (n === 0) return [];
  const states: { len: number; pos: number }[] = [];
  for (const len of BAR_LENGTHS)
    for (let pos = 0; pos < len; pos++) states.push({ len, pos });
  const S = states.length;
  const barEnds = states.flatMap((st, k) => (st.pos === st.len - 1 ? [k] : []));
  const downbeat = downbeatScores(evidence, mainBeatsPerBar);
  const emit = (i: number, pos: number) => (pos === 0 ? downbeat[i] : 0);
  const lengthCost = (len: number) =>
    len === mainBeatsPerBar ? 0 : changePenalty;

  let score = Float64Array.from(
    states,
    (st) => emit(0, st.pos) - lengthCost(st.len),
  );
  const back = new Int16Array(n * S);
  for (let i = 1; i < n; i++) {
    const next = new Float64Array(S);
    states.forEach((st, k) => {
      let from = k - 1; // the previous position in the same bar (states run len by len)
      let best = score[k - 1];
      if (st.pos === 0) {
        best = -Infinity;
        for (const e of barEnds) {
          const c =
            score[e] -
            (states[e].len === st.len ? 0 : changePenalty) -
            (st.len === mainBeatsPerBar ? 0 : OFF_METER_BAR_PENALTY);
          if (c > best) {
            best = c;
            from = e;
          }
        }
      }
      next[k] = best + emit(i, st.pos);
      back[i * S + k] = from;
    });
    score = next;
  }
  let k = 0;
  for (let j = 1; j < S; j++) if (score[j] > score[k]) k = j;
  const starts: number[] = [];
  for (let i = n - 1; i >= 0; i--) {
    if (states[k].pos === 0) starts.push(i);
    k = back[i * S + k];
  }
  return starts.reverse();
}

/**
 * Bars from the beats. The beat tracker's own downbeats wander in syncopated
 * or odd-meter music (bars of 3+1 beats where the song is in 4, or bars of
 * one to three beats in 5/4), so the bars are counted
 * instead: find the main time signature from per-beat downbeat evidence
 * (downbeat activation and chord changes), then count bars in it, changing
 * only where the evidence insists. Pass beatsPerBar to fix the time signature.
 */
export function checkMeter(
  beats: number[],
  downbeatTimes: number[],
  evidence: number[],
  beatsPerBar?: number,
): { downbeats: number[]; check: MeterCheck | null } {
  const starts = snapDownbeats(beats, downbeatTimes);
  const lengths = starts.slice(1).map((s, i) => s - starts[i]);
  const counts = new Map<number, number>();
  for (const n of lengths) counts.set(n, (counts.get(n) ?? 0) + 1);
  const modal = Math.max(0, ...counts.values());
  const regularity = lengths.length > 0 ? modal / lengths.length : 0;

  const gridContrast = (n: number) => {
    let best = -Infinity;
    for (let phase = 0; phase < n; phase++) {
      let on = 0;
      let onCount = 0;
      let off = 0;
      let offCount = 0;
      evidence.forEach((e, i) => {
        if ((i - phase) % n === 0) {
          on += e;
          onCount++;
        } else {
          off += e;
          offCount++;
        }
      });
      best = Math.max(
        best,
        on / Math.max(1, onCount) - off / Math.max(1, offCount),
      );
    }
    return best;
  };
  let main = { n: 4, contrast: -Infinity, score: -Infinity };
  if (beatsPerBar) {
    main = { n: beatsPerBar, contrast: gridContrast(beatsPerBar), score: 0 };
  } else {
    for (let n = 2; n <= 7; n++) {
      if (beats.length < 3 * n) continue;
      const contrast = gridContrast(n);
      const score = contrast + (METER_PRIOR[n] ?? 0);
      if (score > main.score) main = { n, contrast, score };
    }
  }
  if (!Number.isFinite(main.contrast))
    return { downbeats: downbeatTimes, check: null };

  // Always count: the tracker's own downbeats wander in syncopated music
  // (bars of one and two beats in a 4/4 song). Steadiness is kept for the
  // report: where beats are doubled or dropped, bars there can be off too.
  const steadiness = beatSteadiness(beats);
  const counted = true;
  const check: MeterCheck = {
    regularity,
    steadiness,
    beatsPerBar: main.n,
    contrast: main.contrast,
    counted,
    forced: beatsPerBar !== undefined,
    meterChanges: 0,
  };
  const barStarts = countBars(
    evidence,
    main.n,
    beatsPerBar !== undefined ? FORCED_CHANGE_PENALTY : METER_CHANGE_PENALTY,
  );
  const barLengths = barStarts.slice(1).map((s, i) => s - barStarts[i]);
  check.meterChanges = barLengths.filter(
    (len, i) => i > 0 && len !== barLengths[i - 1],
  ).length;
  return { downbeats: barStarts.map((i) => beats[i]), check };
}

export function analyzeRhythm(
  beatTimes: number[],
  downbeatTimes: number[],
  duration: number,
): RhythmAnalysis {
  const sorted = [...beatTimes].sort((a, b) => a - b);
  const breaks = tempoBreaks(sorted);
  const beats = smoothBeatTimes(sorted, new Set(breaks));
  const ibis = beats.slice(1).map((t, i) => t - beats[i]);
  const beatPeriod = robustPeriod(ibis) || 0.5;

  const starts = snapDownbeats(beats, downbeatTimes);
  if (starts.length === 0 && beats.length > 0) starts.push(0);

  const pickupBeats = beats.slice(0, starts[0] ?? 0);
  const typical = median(starts.slice(1).map((s, i) => s - starts[i])) || 4;
  const bars: BarInfo[] = [];
  for (let b = 0; b < starts.length; b++) {
    const first = starts[b];
    const last = b + 1 < starts.length ? starts[b + 1] : beats.length;
    const beatTimesInBar = beats.slice(first, last);
    const count = beatTimesInBar.length;
    const end =
      b + 1 < starts.length
        ? beats[starts[b + 1]]
        : Math.min(duration, beatTimesInBar[count - 1] + beatPeriod);
    const start = beatTimesInBar[0];
    bars.push({
      number: b + 1,
      start,
      end,
      beatTimes: beatTimesInBar,
      beatsInBar: count,
      bpm: count > 0 ? (60 * count) / Math.max(1e-6, end - start) : 0,
      incomplete: b + 1 === starts.length && count < typical,
    });
  }

  const positions: BeatPosition[] = [];
  pickupBeats.forEach((time, i) =>
    positions.push({
      time,
      beatInBar: typical - pickupBeats.length + i + 1,
      beatsInBar: typical,
    }),
  );
  for (const bar of bars) {
    bar.beatTimes.forEach((time, i) =>
      positions.push({ time, beatInBar: i + 1, beatsInBar: bar.beatsInBar }),
    );
  }

  // Time signature sections (consecutive bars with the same beat count)
  const meterSections: MeterSection[] = [];
  for (const bar of bars) {
    const n = bar.incomplete
      ? (meterSections.at(-1)?.beatsPerBar ?? bar.beatsInBar)
      : bar.beatsInBar;
    const last = meterSections.at(-1);
    if (last && last.beatsPerBar === n) last.toBar = bar.number;
    else
      meterSections.push({
        fromBar: bar.number,
        toBar: bar.number,
        beatsPerBar: n,
        timeSignature: timeSignatureFor(n),
      });
  }
  const counts = new Map<number, number>();
  for (const bar of bars) {
    if (!bar.incomplete)
      counts.set(bar.beatsInBar, (counts.get(bar.beatsInBar) ?? 0) + 1);
  }
  let beatsPerBar = typical;
  let bestCount = -1;
  for (const [n, c] of counts) {
    if (c > bestCount) {
      bestCount = c;
      beatsPerBar = n;
    }
  }

  // Tempo sections: from each tempo change, moved to the nearest bar line;
  // neighbours within 2.5 % of each other merge
  const tempoSections: TempoSection[] = [];
  const sectionStartBars = new Set<number>([0]);
  for (const k of breaks) {
    let nearest = 0;
    starts.forEach((s, b) => {
      if (Math.abs(s - k) < Math.abs(starts[nearest] - k)) nearest = b;
    });
    sectionStartBars.add(nearest);
  }
  const firstBars = [...sectionStartBars]
    .sort((a, b) => a - b)
    .filter((b) => b < bars.length);
  let sectionFirstBeat = 0;
  firstBars.forEach((b, n) => {
    const nextBar = firstBars[n + 1] ?? bars.length;
    const firstBeat = b === 0 ? 0 : starts[b];
    const lastBeat = nextBar < bars.length ? starts[nextBar] : beats.length - 1;
    const tempoOf = (from: number) => {
      const sectionIbis = ibis.slice(from, lastBeat);
      const period = beatPeriodOf(beats.slice(from, lastBeat + 1));
      return {
        bpm: period > 0 ? 60 / period : 0,
        spread:
          period > 0
            ? median(sectionIbis.map((x) => Math.abs(x - period))) / period
            : 0,
      };
    };
    const section: TempoSection = {
      fromBar: bars[b].number,
      toBar: bars[nextBar - 1].number,
      ...tempoOf(firstBeat),
    };
    const previous = tempoSections.at(-1);
    if (
      previous &&
      Math.abs(section.bpm - previous.bpm) / previous.bpm < SAME_TEMPO
    ) {
      // One tempo after all (the change moved onto a bar line): measure it whole
      Object.assign(
        previous,
        { toBar: section.toBar },
        tempoOf(sectionFirstBeat),
      );
    } else {
      tempoSections.push(section);
      sectionFirstBeat = firstBeat;
    }
  });

  return {
    pickupBeats,
    bars,
    beats: positions,
    meterSections,
    tempoSections,
    beatsPerBar,
    timeSignature: timeSignatureFor(beatsPerBar),
    mainBpm: beatPeriod > 0 ? 60 / beatPeriod : 0,
  };
}
