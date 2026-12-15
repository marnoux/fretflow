/**
 * Standard MIDI File (type 1) export of a transcription: a conductor track
 * with one tempo change per beat (so a DAW grid lands on every detected beat,
 * after smoothing out the beat tracker's 20 ms steps),
 * time signatures, key signature and text markers, plus an optional chord
 * track. Bar 1 sits on the first downbeat; the time before it becomes a short
 * lead-in bar and a pickup bar, so audio and MIDI both start at zero.
 */
import { CHORD_QUALITY_INTERVALS } from "../musicTheory";
import type { BarChords } from "./barChords";
import type { KeyCandidate } from "./key";
import type { RhythmAnalysis } from "./rhythm";

export const MIDI_PPQ = 480;

interface Event {
  tick: number;
  order: number; // meta before notes at the same tick; note-offs before note-ons
  bytes: number[];
}

function vlq(value: number): number[] {
  const out = [value & 0x7f];
  let v = value >>> 7;
  while (v > 0) {
    out.unshift((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  return out;
}

function text(type: number, s: string): number[] {
  const bytes = Array.from(new TextEncoder().encode(s));
  return [0xff, type, ...vlq(bytes.length), ...bytes];
}

function tempoEvent(secondsPerQuarter: number): number[] {
  const us = Math.max(1, Math.min(0xffffff, Math.round(secondsPerQuarter * 1e6)));
  return [0xff, 0x51, 0x03, (us >> 16) & 0xff, (us >> 8) & 0xff, us & 0xff];
}

function timeSigEvent(numerator: number, denominator: number): number[] {
  return [0xff, 0x58, 0x04, numerator, Math.log2(denominator), 24, 8];
}

function trackChunk(events: Event[], name: string): number[] {
  const sorted = [...events].sort((a, b) => a.tick - b.tick || a.order - b.order);
  const body: number[] = [0, ...text(0x03, name)];
  let last = 0;
  for (const e of sorted) {
    body.push(...vlq(e.tick - last), ...e.bytes);
    last = e.tick;
  }
  body.push(0, 0xff, 0x2f, 0x00);
  const len = body.length;
  return [0x4d, 0x54, 0x72, 0x6b, (len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff, ...body];
}

/** Lead-in bar shape whose tempo stays playable for a given gap before the first beat */
function leadIn(seconds: number): { numerator: number; denominator: number; spq: number } | null {
  if (seconds < 0.005) return null;
  for (const denominator of [4, 8, 16, 32]) {
    for (let numerator = 1; numerator <= 4; numerator++) {
      const quarters = (numerator * 4) / denominator;
      const spq = seconds / quarters;
      if (spq >= 0.25 && spq <= 1.5) return { numerator, denominator, spq };
    }
  }
  return { numerator: 1, denominator: 32, spq: seconds / 0.125 };
}

export function buildTranscriptionMidi(options: {
  title: string;
  rhythm: RhythmAnalysis;
  key?: KeyCandidate | null;
  bars?: BarChords[];
  includeChordTrack?: boolean;
}): Uint8Array<ArrayBuffer> {
  const { rhythm } = options;
  const conductor: Event[] = [];
  const chordsTrack: Event[] = [];
  const rawTimes = rhythm.beats.map((b) => b.time);
  if (rawTimes.length < 2) throw new Error("Need at least two beats to write a tempo map.");
  const pickup = rhythm.pickupBeats.length;
  const sectionStarts = new Set(
    rhythm.tempoSections.map((s) => pickup + barBeatOffset(rhythm, s.fromBar)),
  );
  const beatTimes = smoothBeatTimes(rawTimes, sectionStarts);

  // Tick of every beat; the lead-in occupies [0, firstBeat)
  let tick = 0;
  const lead = leadIn(beatTimes[0]);
  if (lead) {
    conductor.push({ tick: 0, order: 0, bytes: timeSigEvent(lead.numerator, lead.denominator) });
    conductor.push({ tick: 0, order: 1, bytes: tempoEvent(lead.spq) });
    tick = (lead.numerator * 4 * MIDI_PPQ) / lead.denominator;
  }
  const beatTicks = beatTimes.map((_, i) => tick + i * MIDI_PPQ);

  // Pickup bar, then a time signature wherever the beat count changes
  if (pickup > 0) {
    conductor.push({ tick: beatTicks[0], order: 0, bytes: timeSigEvent(pickup, 4) });
  }
  let currentMeter = -1;
  for (const bar of rhythm.bars) {
    const n = bar.beatsInBar;
    if (n !== currentMeter && !bar.incomplete) {
      conductor.push({ tick: beatTicks[pickup + barBeatOffset(rhythm, bar.number)], order: 0, bytes: timeSigEvent(n, 4) });
      currentMeter = n;
    }
  }

  // One tempo per beat
  for (let i = 0; i < beatTimes.length; i++) {
    const spq = i + 1 < beatTimes.length ? beatTimes[i + 1] - beatTimes[i] : beatTimes[i] - beatTimes[i - 1];
    conductor.push({ tick: beatTicks[i], order: 1, bytes: tempoEvent(spq) });
  }

  if (options.key) {
    const k = options.key;
    const sf = k.accidentals & 0xff;
    conductor.push({ tick: 0, order: 2, bytes: [0xff, 0x59, 0x02, sf, k.mode === "minor" ? 1 : 0] });
    conductor.push({ tick: 0, order: 3, bytes: text(0x06, `Key: ${k.name}`) });
  }

  // Chord markers (on chord changes) and an optional held-note chord track
  let lastSymbol = "";
  for (const bar of options.bars ?? []) {
    const offset = pickup + barBeatOffset(rhythm, bar.bar);
    for (const part of bar.parts) {
      const startTick = beatTicks[offset + part.startBeat] ?? beatTicks[beatTicks.length - 1];
      const endTick =
        beatTicks[offset + part.startBeat + part.beats] ??
        beatTicks[beatTicks.length - 1] + MIDI_PPQ;
      if (part.symbol !== lastSymbol) {
        conductor.push({ tick: startTick, order: 4, bytes: text(0x06, part.symbol) });
        lastSymbol = part.symbol;
      }
      if (options.includeChordTrack && part.rootPc !== null && part.quality) {
        const root = 48 + part.rootPc;
        const notes = CHORD_QUALITY_INTERVALS[part.quality].map((i) => root + i);
        if (part.bassPc !== null) notes.unshift(36 + part.bassPc);
        for (const note of notes) {
          chordsTrack.push({ tick: startTick, order: 6, bytes: [0x90, note, 80] });
          chordsTrack.push({ tick: Math.max(startTick + 1, endTick - 1), order: 5, bytes: [0x80, note, 0] });
        }
      }
    }
  }

  const tracks = [trackChunk(conductor, options.title)];
  if (options.includeChordTrack) tracks.push(trackChunk(chordsTrack, "Chords"));
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, (MIDI_PPQ >> 8) & 0xff, MIDI_PPQ & 0xff];
  return Uint8Array.from([...header, ...tracks.flat()]);
}

/** Largest shift smoothing may make to a beat; more than this is real timing */
const MAX_SMOOTHING_SECONDS = 0.03;

/**
 * Beat times come in 20 ms steps, which would make a steady 110 BPM alternate
 * 107/111 from beat to beat. Each beat is moved onto a straight line fitted
 * through its neighbours (four each side, within its tempo section), but
 * never by more than 30 ms, so the grid still lands on every beat.
 */
export function smoothBeatTimes(times: number[], sectionStarts: Set<number>): number[] {
  const sectionOf: number[] = [];
  let section = 0;
  times.forEach((_, i) => {
    if (i > 0 && sectionStarts.has(i)) section++;
    sectionOf.push(section);
  });
  return times.map((time, i) => {
    let n = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let sxy = 0;
    for (let j = Math.max(0, i - 4); j <= Math.min(times.length - 1, i + 4); j++) {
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
    return Math.abs(fitted - time) <= MAX_SMOOTHING_SECONDS ? fitted : time;
  });
}

/** Index (after the pickup) of the first beat of a bar */
function barBeatOffset(rhythm: RhythmAnalysis, barNumber: number): number {
  let offset = 0;
  for (const bar of rhythm.bars) {
    if (bar.number === barNumber) return offset;
    offset += bar.beatsInBar;
  }
  return offset;
}
