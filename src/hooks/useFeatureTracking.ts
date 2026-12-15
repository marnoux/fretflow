import { useEffect, useRef, useState } from "react";
import type {
  FeatureId,
  FeatureUsageBatch,
  FeatureWorkspace,
} from "../types/featureUsage";
import { usePractice } from "../context/PracticeContext";

const IDLE_TIMEOUT_MS = 180_000; // 3 minutes without interaction pauses feature dwell unless audio/timer is running
const FLUSH_INTERVAL_SECONDS = 15;
const IMPLICIT_USE_THRESHOLD_SECONDS = 5;
const MAX_CLOCK_STEP_MS = 65_000; // absorbs ~1 min background-tab timer throttling while ignoring laptop sleep
const DEFAULT_PRACTICE_PULSE_MS = 15_000;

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

interface PracticePulseState {
  workspace: FeatureWorkspace;
  expiresAtMs: number;
}

let activePracticePulse: PracticePulseState | null = null;
const practicePulseListeners = new Set<() => void>();

/**
 * Signals an explicit discrete practice interaction (clicking a fretboard note,
 * auditioning a chord pad, answering an ear/note trainer prompt, tapping a
 * drill pad, or logging a BPM ladder rep). Extends active practice tracking for
 * a short burst (only while the tab is visible) without ever counting passive
 * open-tab screen time.
 */
export function signalPracticeActivity(
  workspace: FeatureWorkspace,
  windowMs: number = DEFAULT_PRACTICE_PULSE_MS,
): void {
  if (typeof document !== "undefined" && document.visibilityState !== "visible") {
    return;
  }
  const nextExpiry = Date.now() + Math.max(1000, windowMs);
  if (
    activePracticePulse &&
    activePracticePulse.workspace === workspace &&
    activePracticePulse.expiresAtMs >= nextExpiry
  ) {
    return;
  }
  activePracticePulse = {
    workspace,
    expiresAtMs: nextExpiry,
  };
  for (const listener of practicePulseListeners) {
    listener();
  }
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
 * Single deduplicated, strictly active-only wall-clock practice timer.
 *
 * - NEVER counts passive open-tab screen time or idle browsing.
 * - Counts automatically while `isRunning` is true (metronome, sprint timer,
 *   scale/chunk/progression/beat playback, recorder, or active Train drill),
 *   using wall-clock deltas so background tabs with audio running keep accurate
 *   time without double-counting.
 * - Also counts short bursts triggered by explicit discrete practice actions
 *   via `signalPracticeActivity` (fretboard taps, chord pads, quiz answers,
 *   BPM ladder reps) while the tab is visible.
 * - Returns `true` whenever practice time is actively being recorded.
 */
export function usePracticeClock(
  workspace: FeatureWorkspace,
  options: {
    isRunning: boolean;
    enabled?: boolean;
    flushSignal?: boolean;
  },
): boolean {
  const { recordFeatureUsageBatch } = usePractice();
  const { isRunning, enabled = true, flushSignal = false } = options;

  const [pulseActive, setPulseActive] = useState(false);
  const recordBatchRef = useRef(recordFeatureUsageBatch);
  recordBatchRef.current = recordFeatureUsageBatch;
  const flushRef = useRef<() => void>(() => {});

  // Listen for discrete practice action pulses (only active while tab is visible)
  useEffect(() => {
    if (!enabled) {
      setPulseActive(false);
      return;
    }

    let expiryTimerId: number | null = null;

    const clearExpiryTimer = () => {
      if (expiryTimerId !== null) {
        window.clearTimeout(expiryTimerId);
        expiryTimerId = null;
      }
    };

    const syncPulse = () => {
      clearExpiryTimer();
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        activePracticePulse = null;
        setPulseActive(false);
        return;
      }
      const remaining = activePracticePulse
        ? activePracticePulse.expiresAtMs - Date.now()
        : 0;
      if (remaining > 0) {
        setPulseActive(true);
        expiryTimerId = window.setTimeout(() => {
          expiryTimerId = null;
          if (!activePracticePulse || Date.now() >= activePracticePulse.expiresAtMs) {
            activePracticePulse = null;
            setPulseActive(false);
          } else {
            syncPulse();
          }
        }, remaining);
      } else {
        activePracticePulse = null;
        setPulseActive(false);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        activePracticePulse = null;
        clearExpiryTimer();
        setPulseActive(false);
      }
    };

    practicePulseListeners.add(syncPulse);
    document.addEventListener("visibilitychange", handleVisibility);
    syncPulse();

    return () => {
      practicePulseListeners.delete(syncPulse);
      document.removeEventListener("visibilitychange", handleVisibility);
      clearExpiryTimer();
    };
  }, [enabled]);

  const isActivelyTracking = Boolean(enabled && (isRunning || pulseActive));

  useEffect(() => {
    if (!isActivelyTracking) {
      flushRef.current = () => {};
      return;
    }

    const creditWorkspace: FeatureWorkspace = isRunning
      ? workspace
      : (activePracticePulse?.workspace ?? workspace);

    let lastSampleMs = Date.now();
    let remainderMs = 0;
    let pendingSeconds = 0;

    const sampleElapsed = (roundFinal = false) => {
      const nowMs = Date.now();
      const rawDelta = Math.max(0, nowMs - lastSampleMs);
      lastSampleMs = nowMs;

      // For discrete pulses (no continuous engine), don't count hidden tab time
      if (
        !isRunning &&
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }

      const clampedDelta = Math.min(MAX_CLOCK_STEP_MS, rawDelta);
      remainderMs += clampedDelta;

      if (roundFinal) {
        const rounded = Math.round(remainderMs / 1000);
        if (rounded > 0) {
          pendingSeconds += rounded;
          remainderMs = 0;
        }
      } else if (remainderMs >= 1000) {
        const wholeSecs = Math.floor(remainderMs / 1000);
        pendingSeconds += wholeSecs;
        remainderMs -= wholeSecs * 1000;
      }
    };

    const flush = (roundFinal = false) => {
      sampleElapsed(roundFinal);
      if (pendingSeconds <= 0) {
        return;
      }
      const secs = pendingSeconds;
      pendingSeconds = 0;
      recordBatchRef.current({
        practiceSeconds: { [creditWorkspace]: secs },
      });
    };

    flushRef.current = () => flush(false);

    const intervalId = window.setInterval(() => {
      sampleElapsed(false);
      if (pendingSeconds >= FLUSH_INTERVAL_SECONDS) {
        flush(false);
      }
    }, 1000);

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        flush(false);
      } else {
        // Re-sync wall clock cleanly when returning to tab and flush if needed
        sampleElapsed(false);
        if (pendingSeconds >= FLUSH_INTERVAL_SECONDS) {
          flush(false);
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
      flush(true);
      flushRef.current = () => {};
    };
  }, [isActivelyTracking, isRunning, workspace]);

  useEffect(() => {
    if (flushSignal) {
      flushRef.current();
    }
  }, [flushSignal]);

  return isActivelyTracking;
}
