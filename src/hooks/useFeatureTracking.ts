import { useEffect, useRef } from "react";
import type {
  FeatureId,
  FeatureUsageBatch,
  FeatureWorkspace,
} from "../types/featureUsage";
import { usePractice } from "../context/PracticeContext";

const IDLE_TIMEOUT_MS = 180_000; // 3 minutes without interaction pauses dwell unless audio/timer is running
const FLUSH_INTERVAL_SECONDS = 15;
const IMPLICIT_USE_THRESHOLD_SECONDS = 5;

let lastUserActivityMs = Date.now();
let activityListenersAttached = false;

function recordUserActivity(): void {
  lastUserActivityMs = Date.now();
}

function ensureActivityListeners(): void {
  if (activityListenersAttached || typeof window === "undefined") {
    return;
  }
  activityListenersAttached = true;
  const opts: AddEventListenerOptions = { passive: true, capture: true };
  window.addEventListener("pointerdown", recordUserActivity, opts);
  window.addEventListener("keydown", recordUserActivity, opts);
  window.addEventListener("touchstart", recordUserActivity, opts);
  window.addEventListener("wheel", recordUserActivity, opts);
}

/**
 * Tracks active dwell time for one or more currently open/active features.
 *
 * - Pauses automatically when the browser tab is hidden.
 * - Pauses after 3 minutes of no pointer/keyboard activity unless `keepAlive`
 *   is true (e.g. metronome, progression, timer, or voice coach audio is playing).
 * - Batches updates in memory and flushes every 15s (plus on feature change,
 *   tab hide, or unmount) to avoid unnecessary re-renders or network chatter.
 * - Records 1 implicit "use" once a feature stays actively open for >=5s in a
 *   continuous visit (so opening Play and studying the 2D board counts even
 *   without clicking a mode toggle).
 */
export function useActiveFeatureDwell(
  featureIds: readonly FeatureId[],
  options: { active: boolean; keepAlive?: boolean } = { active: true },
): void {
  const { recordFeatureUsageBatch } = usePractice();
  const { active, keepAlive = false } = options;

  // Stable key representing the deduplicated active feature set
  const featureKey = Array.from(new Set(featureIds)).sort().join(",");
  const keepAliveRef = useRef(keepAlive);
  keepAliveRef.current = keepAlive;
  const recordBatchRef = useRef(recordFeatureUsageBatch);
  recordBatchRef.current = recordFeatureUsageBatch;

  useEffect(() => {
    if (!active || !featureKey) {
      return;
    }

    ensureActivityListeners();
    recordUserActivity();

    const activeIds = featureKey.split(",") as FeatureId[];
    const pendingSeconds: Partial<Record<FeatureId, number>> = {};
    const visitSeconds: Partial<Record<FeatureId, number>> = {};
    const implicitRecorded = new Set<FeatureId>();
    let ticksSinceFlush = 0;

    const flush = () => {
      const secondsBatch: Partial<Record<FeatureId, number>> = {};
      const implicitUses: FeatureId[] = [];
      let hasData = false;

      for (const id of activeIds) {
        const secs = pendingSeconds[id] ?? 0;
        if (secs > 0) {
          secondsBatch[id] = secs;
          pendingSeconds[id] = 0;
          hasData = true;
        }
        const totalVisit = visitSeconds[id] ?? 0;
        if (
          totalVisit >= IMPLICIT_USE_THRESHOLD_SECONDS &&
          !implicitRecorded.has(id)
        ) {
          implicitRecorded.add(id);
          implicitUses.push(id);
          hasData = true;
        }
      }

      if (hasData) {
        const payload: FeatureUsageBatch = {};
        if (Object.keys(secondsBatch).length > 0) {
          payload.seconds = secondsBatch;
        }
        if (implicitUses.length > 0) {
          payload.implicitUses = implicitUses;
        }
        recordBatchRef.current(payload);
      }
      ticksSinceFlush = 0;
    };

    const intervalId = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      const isIdle =
        !keepAliveRef.current &&
        Date.now() - lastUserActivityMs > IDLE_TIMEOUT_MS;
      if (isIdle) {
        return;
      }

      for (const id of activeIds) {
        pendingSeconds[id] = (pendingSeconds[id] ?? 0) + 1;
        visitSeconds[id] = (visitSeconds[id] ?? 0) + 1;
      }
      ticksSinceFlush += 1;

      if (ticksSinceFlush >= FLUSH_INTERVAL_SECONDS) {
        flush();
      }
    }, 1000);

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        flush();
      } else {
        recordUserActivity();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
      flush();
    };
  }, [active, featureKey]);
}

/**
 * Single deduplicated wall-clock practice timer for the active primary
 * workspace (`play` | `train` | `practice`).
 *
 * Unlike `useActiveFeatureDwell`, which intentionally overlaps across
 * simultaneously open tools (e.g. 3D Fretboard + Island + Chord Deck), this
 * hook credits at most 1 second per wall-clock second to the active workspace
 * so total practice time is never double-counted.
 */
export function usePracticeClock(
  workspace: FeatureWorkspace,
  options: {
    active: boolean;
    keepAlive?: boolean;
    flushSignal?: boolean;
  } = { active: true },
): void {
  const { recordFeatureUsageBatch } = usePractice();
  const { active, keepAlive = false, flushSignal = false } = options;

  const keepAliveRef = useRef(keepAlive);
  keepAliveRef.current = keepAlive;
  const recordBatchRef = useRef(recordFeatureUsageBatch);
  recordBatchRef.current = recordFeatureUsageBatch;
  const flushRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!active) {
      flushRef.current = () => {};
      return;
    }

    ensureActivityListeners();
    recordUserActivity();

    let pendingSeconds = 0;

    const flush = () => {
      if (pendingSeconds <= 0) {
        return;
      }
      const secs = pendingSeconds;
      pendingSeconds = 0;
      recordBatchRef.current({
        practiceSeconds: { [workspace]: secs },
      });
    };

    flushRef.current = flush;

    const intervalId = window.setInterval(() => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      const isIdle =
        !keepAliveRef.current &&
        Date.now() - lastUserActivityMs > IDLE_TIMEOUT_MS;
      if (isIdle) {
        return;
      }

      pendingSeconds += 1;
      if (pendingSeconds >= FLUSH_INTERVAL_SECONDS) {
        flush();
      }
    }, 1000);

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        flush();
      } else {
        recordUserActivity();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
      flush();
      flushRef.current = () => {};
    };
  }, [active, workspace]);

  useEffect(() => {
    if (flushSignal) {
      flushRef.current();
    }
  }, [flushSignal]);
}
