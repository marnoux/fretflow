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
      return side.length === 3 && side.every((x) => Math.abs(x - period) <= 0.1 * period)
        ? period
        : 0;
    };
    const before = steadyPeriod(ibis.slice(Math.max(0, i - 3), i));
    const after = steadyPeriod(ibis.slice(i + 1, i + 4));
    const doubled = (period: number) => period > 0 && gap >= 1.75 * period && gap <= 2.25 * period;
    if (doubled(before) || doubled(after)) out.push(beats[i] + gap / 2);
    out.push(beats[i + 1]);
  });
  return out;
}

export function timeSignatureFor(beatsPerBar: number): string {
  return `${beatsPerBar}/4`;
}

/** Indices of the beats nearest each downbeat (within 35 % of a beat), ascending */
export function snapDownbeats(beats: number[], downbeatTimes: number[]): number[] {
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
  /** True when the bars were counted (not taken from the tracker's downbeats) */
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
const METER_PRIOR: Record<number, number> = { 2: -0.08, 3: 0.02, 4: 0.05, 5: 0, 6: -0.02, 7: 0 };

/** Bar lengths in beats the bar counter may use */
const BAR_LENGTHS = [2, 3, 4, 5, 6, 7, 8];
/**
 * Cost of changing bar length, in log-evidence units. A stray 2/4 bar inside
 * 4/4 costs two changes, so it needs the downbeats of the bars after it to
 * clearly move; one accented beat 4 never pays for it.
 */
export const METER_CHANGE_PENALTY = 6;
/** Extra cost for each bar outside the main time signature */
const OFF_METER_BAR_PENALTY = 0.5;
/** Effectively forbids any change when the time signature is fixed */
const FORCED_CHANGE_PENALTY = 1e9;
const EVIDENCE_FLOOR = 0.03;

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
  for (const len of BAR_LENGTHS) for (let pos = 0; pos < len; pos++) states.push({ len, pos });
  const S = states.length;
  const barEnds = states.flatMap((st, k) => (st.pos === st.len - 1 ? [k] : []));
  const clamp = (e: number) => Math.min(1 - EVIDENCE_FLOOR, Math.max(EVIDENCE_FLOOR, e));
  const emit = (i: number, pos: number) =>
    pos === 0 ? Math.log(clamp(evidence[i])) : Math.log(1 - clamp(evidence[i]));
  const lengthCost = (len: number) => (len === mainBeatsPerBar ? 0 : changePenalty);

  let score = Float64Array.from(states, (st) => emit(0, st.pos) - lengthCost(st.len));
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
 * one to three beats in 5/4), so over steady beats the bars are counted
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
      best = Math.max(best, on / Math.max(1, onCount) - off / Math.max(1, offCount));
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
  if (!Number.isFinite(main.contrast)) return { downbeats: downbeatTimes, check: null };

  // Counting only makes sense over steady beats: where the beat tracking
  // itself breaks down (beats doubled or dropped) keep the tracker's bars,
  // unless the caller fixed the time signature.
  const steadiness = beatSteadiness(beats);
  const counted = beatsPerBar !== undefined || steadiness >= 0.9;
  const check: MeterCheck = {
    regularity,
    steadiness,
    beatsPerBar: main.n,
    contrast: main.contrast,
    counted,
    forced: beatsPerBar !== undefined,
    meterChanges: 0,
  };
  if (!counted) return { downbeats: downbeatTimes, check };
  const barStarts = countBars(
    evidence,
    main.n,
    beatsPerBar !== undefined ? FORCED_CHANGE_PENALTY : METER_CHANGE_PENALTY,
  );
  const barLengths = barStarts.slice(1).map((s, i) => s - barStarts[i]);
  check.meterChanges = barLengths.filter((len, i) => i > 0 && len !== barLengths[i - 1]).length;
  return { downbeats: barStarts.map((i) => beats[i]), check };
}

export function analyzeRhythm(
  beatTimes: number[],
  downbeatTimes: number[],
  duration: number,
): RhythmAnalysis {
  const beats = [...beatTimes].sort((a, b) => a - b);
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
    const n = bar.incomplete ? meterSections.at(-1)?.beatsPerBar ?? bar.beatsInBar : bar.beatsInBar;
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
    if (!bar.incomplete) counts.set(bar.beatsInBar, (counts.get(bar.beatsInBar) ?? 0) + 1);
  }
  let beatsPerBar = typical;
  let bestCount = -1;
  for (const [n, c] of counts) {
    if (c > bestCount) {
      bestCount = c;
      beatsPerBar = n;
    }
  }

  // Tempo sections: start a new one when a bar's tempo moves > 4 % from the section's
  const tempoSections: TempoSection[] = [];
  let sectionBars: BarInfo[] = [];
  const flush = () => {
    if (sectionBars.length === 0) return;
    const sectionIbis = sectionBars.flatMap((bar) => {
      const t = [...bar.beatTimes, bar.end];
      return t.slice(1).map((x, i) => x - t[i]);
    });
    const period = robustPeriod(sectionIbis);
    const spread =
      period > 0
        ? median(sectionIbis.map((x) => Math.abs(x - period))) / period
        : 0;
    tempoSections.push({
      fromBar: sectionBars[0].number,
      toBar: sectionBars[sectionBars.length - 1].number,
      bpm: period > 0 ? 60 / period : 0,
      spread,
    });
    sectionBars = [];
  };
  for (const bar of bars) {
    if (bar.incomplete) {
      sectionBars.push(bar);
      continue;
    }
    if (sectionBars.length > 0) {
      const ref = median(sectionBars.filter((b) => !b.incomplete).map((b) => b.bpm));
      if (Math.abs(bar.bpm - ref) / ref > 0.04) {
        // Ignore one-bar wobbles: only split if the next bar agrees with this one
        const next = bars[bar.number]; // bars are 1-based, so this is the following bar
        if (!next || Math.abs(next.bpm - bar.bpm) / bar.bpm < 0.04) flush();
      }
    }
    sectionBars.push(bar);
  }
  flush();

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
