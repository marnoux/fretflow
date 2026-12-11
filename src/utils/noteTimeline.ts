/**
 * Shared timeline of upcoming fretboard notes, so a visual (the 3D board's ball)
 * can move *between* notes in time with the audio instead of only reacting when a
 * note sounds.
 *
 * Producers (scale run, 3NPS/position runs, riff sequencer, taps) publish exact
 * string/fret cells with the moment they will sound. Times are on the
 * `performance.now()` clock in seconds, converted from each AudioContext's clock
 * by {@link audioTimeToTimeline}. Lives outside React state so 60 fps readers
 * never cause re-renders.
 */

export type TimelineVoice = "lead" | "harmony";

export interface TimelineNote {
  stringIndex: number;
  fret: number;
  midi: number;
  /** Seconds on the performance.now() clock */
  time: number;
  voice: TimelineVoice;
  /** Producer id, used to replace or cancel its upcoming notes */
  source: string;
}

export type TimelineNoteInput = Omit<TimelineNote, "source" | "voice"> & {
  voice?: TimelineVoice;
};

/** Seconds since page load on the timeline clock */
export function timelineNow(): number {
  return performance.now() / 1000;
}

/** Longest output latency trusted from the browser (guards odd reports) */
const MAX_OUTPUT_LATENCY_SEC = 0.25;

/**
 * Convert an AudioContext time to the timeline clock, at the moment the note is
 * actually heard: adds the device's output latency (large on Bluetooth and many
 * Android phones) so visuals land with the sound, not ahead of it.
 */
export function audioTimeToTimeline(ctx: BaseAudioContext, audioTime: number): number {
  const c = ctx as Partial<AudioContext>;
  const latency = Math.min(
    MAX_OUTPUT_LATENCY_SEC,
    Math.max(0, c.outputLatency || c.baseLatency || 0),
  );
  return timelineNow() + (audioTime - ctx.currentTime) + latency;
}

/** How long a finished run stays visible before it is pruned */
const KEEP_PAST_SEC = 6;

export class NoteTimeline {
  private notes: TimelineNote[] = [];
  private listeners = new Set<() => void>();
  private versionCounter = 0;

  get version(): number {
    return this.versionCounter;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    this.versionCounter += 1;
    this.listeners.forEach((l) => l());
  }

  /**
   * Publish notes for a source. Any of that source's notes at or after
   * `replaceFrom` (default: the earliest new note) are replaced, so producers can
   * re-project their upcoming notes when tempo changes.
   */
  publish(
    source: string,
    notes: readonly TimelineNoteInput[],
    replaceFrom?: number,
  ): void {
    if (notes.length === 0 && replaceFrom === undefined) return;
    const from =
      replaceFrom ??
      notes.reduce((min, n) => Math.min(min, n.time), Number.POSITIVE_INFINITY);
    const now = timelineNow();
    this.notes = this.notes.filter(
      (n) =>
        !(n.source === source && n.time >= from - 1e-4) &&
        n.time > now - KEEP_PAST_SEC,
    );
    for (const n of notes) {
      this.notes.push({ ...n, voice: n.voice ?? "lead", source });
    }
    this.notes.sort((a, b) => a.time - b.time);
    this.emit();
  }

  /** Cancel a source's notes that have not sounded yet */
  cancelUpcoming(source: string): void {
    const now = timelineNow();
    const before = this.notes.length;
    this.notes = this.notes.filter((n) => !(n.source === source && n.time > now));
    if (this.notes.length !== before) this.emit();
  }

  /** The note a voice most recently landed on and the next one it is heading to */
  segment(
    voice: TimelineVoice,
    t: number,
  ): { prev: TimelineNote | null; next: TimelineNote | null; after: TimelineNote | null } {
    let prev: TimelineNote | null = null;
    let next: TimelineNote | null = null;
    let after: TimelineNote | null = null;
    for (const n of this.notes) {
      if (n.voice !== voice) continue;
      if (n.time <= t) {
        prev = n;
      } else if (!next) {
        next = n;
      } else {
        after = n;
        break;
      }
    }
    return { prev, next, after };
  }

  /** Notes sounding within [from, to] (sorted by time) */
  notesBetween(from: number, to: number): TimelineNote[] {
    return this.notes.filter((n) => n.time >= from && n.time <= to);
  }

  /** True while any note is upcoming or recently sounded */
  hasActivity(t: number, lingerSec: number): boolean {
    return this.notes.some((n) => n.time > t - lingerSec);
  }

  clear(): void {
    this.notes = [];
    this.emit();
  }
}

/** App-wide timeline for the Play tab */
export const noteTimeline = new NoteTimeline();

/** A tapped note's ball lands this long after the tap: a quick visible hop */
const TAP_HOP_SEC = 0.08;

/** Publish a tapped/clicked note so the ball hops to it */
export function publishTapNote(stringIndex: number, fret: number, midi: number): void {
  noteTimeline.publish("tap", [
    { stringIndex, fret, midi, time: timelineNow() + TAP_HOP_SEC },
  ]);
}
