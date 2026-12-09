import { useCallback, useEffect, useRef, useState } from "react";

export interface TimerPresetOption {
  label: string;
  minutes: number | null; // null = untimed stopwatch mode
}

export const TIMER_PRESETS: readonly TimerPresetOption[] = [
  { label: "2m", minutes: 2 },
  { label: "5m", minutes: 5 },
  { label: "10m", minutes: 10 },
  { label: "15m", minutes: 15 },
  { label: "20m", minutes: 20 },
  { label: "Untimed", minutes: null },
] as const;

/**
 * Pure drift-compensated elapsed calculation against Date.now() timestamps.
 */
export function computeElapsedSeconds(
  accumulatedSeconds: number,
  startedAtMs: number | null,
  nowMs: number,
): number {
  if (startedAtMs === null) {
    return Math.max(0, accumulatedSeconds);
  }
  const deltaSec = Math.max(0, (nowMs - startedAtMs) / 1000);
  return Math.max(0, accumulatedSeconds + deltaSec);
}

/**
 * Pure countdown remaining fraction (1.0 -> 0.0). Returns 1 for untimed mode.
 */
export function computeRemainingProgress(
  targetSeconds: number | null,
  elapsedSeconds: number,
): number {
  if (targetSeconds === null || targetSeconds <= 0) {
    return 1;
  }
  const remaining = Math.max(0, targetSeconds - elapsedSeconds);
  return Math.max(0, Math.min(1, remaining / targetSeconds));
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export interface UseVisualTimerOptions {
  initialMinutes?: number | null;
  hyperfocusCheckInMinutes: number; // 0 = disabled, otherwise 30–45
  onSprintComplete?: (completedDurationSeconds: number) => void;
}

export function useVisualTimer(options: UseVisualTimerOptions) {
  const {
    initialMinutes = 10,
    hyperfocusCheckInMinutes,
    onSprintComplete,
  } = options;

  const [targetSeconds, setTargetSeconds] = useState<number | null>(
    initialMinutes === null
      ? null
      : Math.max(60, Math.round(initialMinutes * 60)),
  );
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [isPolishSprint, setIsPolishSprint] = useState<boolean>(false);

  // Cumulative active playing time across sprints in this sitting
  const [cumulativeSessionSeconds, setCumulativeSessionSeconds] =
    useState<number>(0);
  const [showHyperfocusModal, setShowHyperfocusModal] =
    useState<boolean>(false);

  // Refs for drift-free Date.now() interpolation
  const accumulatedRef = useRef<number>(0);
  const startedAtMsRef = useRef<number | null>(null);
  const isRunningRef = useRef<boolean>(false);
  const targetSecondsRef = useRef<number | null>(targetSeconds);
  const completedRef = useRef<boolean>(false);

  // Hyperfocus tracking refs
  const cumulativeBaseRef = useRef<number>(0);
  const nextCheckInThresholdRef = useRef<number>(
    hyperfocusCheckInMinutes > 0 ? hyperfocusCheckInMinutes * 60 : Infinity,
  );
  const checkInIntervalRef = useRef<number>(hyperfocusCheckInMinutes);
  const onSprintCompleteRef = useRef(onSprintComplete);

  useEffect(() => {
    onSprintCompleteRef.current = onSprintComplete;
  }, [onSprintComplete]);

  useEffect(() => {
    targetSecondsRef.current = targetSeconds;
  }, [targetSeconds]);

  // Keep hyperfocus threshold synced when user adjusts interval in Settings
  useEffect(() => {
    checkInIntervalRef.current = hyperfocusCheckInMinutes;
    if (hyperfocusCheckInMinutes <= 0) {
      nextCheckInThresholdRef.current = Infinity;
      setShowHyperfocusModal(false);
    } else {
      const intervalSec = hyperfocusCheckInMinutes * 60;
      const currentCumulative =
        cumulativeBaseRef.current +
        (startedAtMsRef.current !== null
          ? Math.max(0, (Date.now() - startedAtMsRef.current) / 1000)
          : 0);
      if (
        !Number.isFinite(nextCheckInThresholdRef.current) ||
        nextCheckInThresholdRef.current > currentCumulative + intervalSec
      ) {
        nextCheckInThresholdRef.current =
          Math.floor(currentCumulative / intervalSec + 1) * intervalSec;
      }
    }
  }, [hyperfocusCheckInMinutes]);

  const syncTick = useCallback(() => {
    if (!isRunningRef.current || startedAtMsRef.current === null) {
      return;
    }

    const now = Date.now();
    const runDeltaSec = Math.max(0, (now - startedAtMsRef.current) / 1000);
    const nextElapsed = accumulatedRef.current + runDeltaSec;
    const nextCumulative = cumulativeBaseRef.current + runDeltaSec;

    setCumulativeSessionSeconds(nextCumulative);

    // Check hyperfocus check-in guardrail
    if (
      checkInIntervalRef.current > 0 &&
      nextCumulative >= nextCheckInThresholdRef.current
    ) {
      // Advance threshold so modal triggers once per configured interval
      nextCheckInThresholdRef.current =
        nextCumulative + checkInIntervalRef.current * 60;
      setShowHyperfocusModal(true);
    }

    const currentTarget = targetSecondsRef.current;
    if (
      currentTarget !== null &&
      nextElapsed >= currentTarget &&
      !completedRef.current
    ) {
      completedRef.current = true;
      accumulatedRef.current = currentTarget;
      cumulativeBaseRef.current = nextCumulative;
      startedAtMsRef.current = null;
      isRunningRef.current = false;

      setElapsedSeconds(currentTarget);
      setIsRunning(false);
      onSprintCompleteRef.current?.(currentTarget);
      return;
    }

    setElapsedSeconds(nextElapsed);
  }, []);

  useEffect(() => {
    if (!isRunning) {
      return;
    }

    const intervalId = window.setInterval(syncTick, 200);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        syncTick();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [isRunning, syncTick]);

  const pause = useCallback(() => {
    if (!isRunningRef.current || startedAtMsRef.current === null) {
      return;
    }
    const now = Date.now();
    const delta = Math.max(0, (now - startedAtMsRef.current) / 1000);
    accumulatedRef.current += delta;
    cumulativeBaseRef.current += delta;
    startedAtMsRef.current = null;
    isRunningRef.current = false;

    setElapsedSeconds(accumulatedRef.current);
    setCumulativeSessionSeconds(cumulativeBaseRef.current);
    setIsRunning(false);
  }, []);

  const start = useCallback(() => {
    if (isRunningRef.current) {
      return;
    }
    const currentTarget = targetSecondsRef.current;
    if (currentTarget !== null && accumulatedRef.current >= currentTarget) {
      // Restart cleanly from beginning if previously finished
      accumulatedRef.current = 0;
      setElapsedSeconds(0);
    }
    completedRef.current = false;
    startedAtMsRef.current = Date.now();
    isRunningRef.current = true;
    setIsRunning(true);
  }, []);

  const toggle = useCallback(() => {
    if (isRunningRef.current) {
      pause();
    } else {
      start();
    }
  }, [pause, start]);

  const reset = useCallback(() => {
    if (isRunningRef.current && startedAtMsRef.current !== null) {
      const delta = Math.max(0, (Date.now() - startedAtMsRef.current) / 1000);
      cumulativeBaseRef.current += delta;
      setCumulativeSessionSeconds(cumulativeBaseRef.current);
    }
    accumulatedRef.current = 0;
    startedAtMsRef.current = null;
    isRunningRef.current = false;
    completedRef.current = false;
    setElapsedSeconds(0);
    setIsRunning(false);
    setIsPolishSprint(false);
  }, []);

  const selectPreset = useCallback(
    (
      minutes: number | null,
      optionsArg?: { autoStart?: boolean; polish?: boolean },
    ) => {
      if (isRunningRef.current && startedAtMsRef.current !== null) {
        const delta = Math.max(0, (Date.now() - startedAtMsRef.current) / 1000);
        cumulativeBaseRef.current += delta;
        setCumulativeSessionSeconds(cumulativeBaseRef.current);
      }

      const nextTarget =
        minutes === null ? null : Math.max(60, Math.round(minutes * 60));
      targetSecondsRef.current = nextTarget;
      accumulatedRef.current = 0;
      completedRef.current = false;

      setTargetSeconds(nextTarget);
      setElapsedSeconds(0);
      setIsPolishSprint(Boolean(optionsArg?.polish));

      if (optionsArg?.autoStart) {
        startedAtMsRef.current = Date.now();
        isRunningRef.current = true;
        setIsRunning(true);
      } else {
        startedAtMsRef.current = null;
        isRunningRef.current = false;
        setIsRunning(false);
      }
    },
    [],
  );

  const dismissHyperfocusModal = useCallback(() => {
    setShowHyperfocusModal(false);
  }, []);

  const isUntimed = targetSeconds === null;
  const remainingSeconds = isUntimed
    ? elapsedSeconds
    : Math.max(0, targetSeconds - elapsedSeconds);
  const progress = computeRemainingProgress(targetSeconds, elapsedSeconds);
  const isCompleted =
    !isUntimed && targetSeconds !== null && elapsedSeconds >= targetSeconds;

  return {
    targetSeconds,
    elapsedSeconds,
    remainingSeconds,
    progress,
    isUntimed,
    isRunning,
    isCompleted,
    isPolishSprint,
    cumulativeSessionSeconds,
    showHyperfocusModal,
    start,
    pause,
    toggle,
    reset,
    selectPreset,
    dismissHyperfocusModal,
  };
}
