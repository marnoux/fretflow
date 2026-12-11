/**
 * Where the bouncing note ball is in its journey at a moment in time, shared by
 * the 3D board and the 2D board so both move identically. Purely clock-driven:
 * the ball lands on each note exactly when the timeline says it sounds.
 */
import type { NoteTimeline, TimelineNote, TimelineVoice } from "./noteTimeline";

/** Longest a single hop lasts; longer gaps rest on the note first */
export const MAX_HOP_SEC = 1.1;
/** Gaps longer than this split a run: the ball fades rather than flying across */
export const LINK_GAP_SEC = 2.2;
/** How long before a fresh run's first note the ball drops in */
export const DROP_IN_SEC = 0.3;
/** How long the ball stays on the last note before fading */
export const LINGER_SEC = 1.3;
export const FADE_SEC = 0.35;
/** How long after landing a note counts as "just landed" (for ripples) */
export const LANDED_SEC = 0.25;

export type BallPhase =
  /** Travelling from one note to the next; u runs 0..1 over the hop */
  | {
      kind: "hop";
      from: TimelineNote;
      to: TimelineNote;
      u: number;
      hopSec: number;
      sinceLand: number;
      untilLand: number;
    }
  /** Dropping in from above onto the first note of a fresh run */
  | { kind: "drop"; to: TimelineNote; u: number; alpha: number }
  /** Run finished: settling on the last note, then fading out */
  | { kind: "settle"; at: TimelineNote; since: number; alpha: number };

export interface BallState {
  phase: BallPhase | null;
  /** The note most recently landed on, if within LANDED_SEC */
  landed: TimelineNote | null;
}

export function ballStateAt(
  timeline: NoteTimeline,
  voice: TimelineVoice,
  t: number,
): BallState {
  const { prev, next } = timeline.segment(voice, t);
  const landed = prev && t - prev.time < LANDED_SEC ? prev : null;

  if (prev && next && next.time - prev.time <= LINK_GAP_SEC) {
    const hopStart = Math.max(prev.time, next.time - MAX_HOP_SEC);
    const hopSec = next.time - hopStart;
    const u = Math.min(1, Math.max(0, (t - hopStart) / Math.max(1e-3, hopSec)));
    return {
      phase: {
        kind: "hop",
        from: prev,
        to: next,
        u,
        hopSec,
        sinceLand: t - prev.time,
        untilLand: next.time - t,
      },
      landed,
    };
  }
  if (next && next.time - t <= DROP_IN_SEC) {
    const u = 1 - (next.time - t) / DROP_IN_SEC;
    return {
      phase: { kind: "drop", to: next, u, alpha: Math.min(1, Math.max(0, u * 2.5)) },
      landed,
    };
  }
  if (prev && t - prev.time <= LINGER_SEC + FADE_SEC) {
    const since = t - prev.time;
    return {
      phase: {
        kind: "settle",
        at: prev,
        since,
        alpha: Math.min(1, Math.max(0, 1 - (since - LINGER_SEC) / FADE_SEC)),
      },
      landed,
    };
  }
  return { phase: null, landed };
}

/** Landing squash amount (0..1) during a hop */
export function hopSquash(sinceLand: number, untilLand: number): number {
  return Math.max(0, 1 - sinceLand / 0.09) + Math.max(0, 1 - untilLand / 0.05) * 0.5;
}

/** Height (0..1 of the bounce peak) of the settling bounces after the last note */
export function settleBounce(since: number): number {
  return Math.abs(Math.sin((since * Math.PI) / 0.26)) * Math.exp(-since * 6);
}

/** Squash right after the final landing */
export function settleSquash(since: number): number {
  return Math.max(0, 1 - since / 0.09);
}

/** Stable identity of a landing, so each note ripples once */
export function landingKey(n: TimelineNote): string {
  return `${n.source}|${n.time.toFixed(4)}|${n.stringIndex}|${n.fret}`;
}
