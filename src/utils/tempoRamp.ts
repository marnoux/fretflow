import type {
  TempoRampConfig,
  TempoRampEndBehavior,
  TempoRampLiveStatus,
  TempoRampPaceMode,
  TimeSignature,
} from "../types/practice";
import { getStepDurationSeconds, getStepsPerMeasure } from "./audioSynth";

export const RAMP_MIN_BPM = 40;
export const RAMP_MAX_BPM = 240;
export const TIME_MODE_TARGET_HOLD_BARS = 2;
export const TEMPO_RAMP_STORAGE_KEY = "fretflow_tempo_ramp_v1" as const;

export const DEFAULT_TEMPO_RAMP_CONFIG: TempoRampConfig = {
  enabled: false,
  startBpm: 80,
  endBpm: 120,
  paceMode: "bars",
  stepBpm: 2,
  barsPerStep: 2,
  durationSeconds: 120,
  endBehavior: "hold",
};

export interface RampRuntimeState {
  barInRun: number;
  elapsedSeconds: number;
  targetHoldBars: number;
  cyclesCompleted: number;
}

export function createInitialRampRuntimeState(): RampRuntimeState {
  return {
    barInRun: 0,
    elapsedSeconds: 0,
    targetHoldBars: 0,
    cyclesCompleted: 0,
  };
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function normalizeRampConfig(config: TempoRampConfig): TempoRampConfig {
  const startBpm = clampInt(config.startBpm, RAMP_MIN_BPM, RAMP_MAX_BPM - 1);
  const endBpm = clampInt(config.endBpm, startBpm + 1, RAMP_MAX_BPM);
  const paceMode: TempoRampPaceMode =
    config.paceMode === "time" ? "time" : "bars";
  const endBehavior: TempoRampEndBehavior =
    config.endBehavior === "loop" || config.endBehavior === "stop"
      ? config.endBehavior
      : "hold";

  return {
    enabled: Boolean(config.enabled),
    startBpm,
    endBpm,
    paceMode,
    stepBpm: clampInt(config.stepBpm, 1, 40),
    barsPerStep: clampInt(config.barsPerStep, 1, 16),
    durationSeconds: clampInt(config.durationSeconds, 10, 1800),
    endBehavior,
  };
}

/**
 * Merges a partial update into a TempoRampConfig while keeping Point A (startBpm)
 * strictly slower than Point B (endBpm) so the ramp always accelerates up to Point B.
 */
export function mergeRampConfigPatch(
  prev: TempoRampConfig,
  patch: Partial<TempoRampConfig>,
): TempoRampConfig {
  const hasStart = patch.startBpm !== undefined;
  const hasEnd = patch.endBpm !== undefined;

  let nextStart = hasStart
    ? clampInt(patch.startBpm!, RAMP_MIN_BPM, RAMP_MAX_BPM - 1)
    : prev.startBpm;
  let nextEnd = hasEnd
    ? clampInt(patch.endBpm!, RAMP_MIN_BPM + 1, RAMP_MAX_BPM)
    : prev.endBpm;

  if (hasStart && !hasEnd && nextStart >= nextEnd) {
    nextEnd = Math.min(RAMP_MAX_BPM, nextStart + 1);
  } else if (hasEnd && !hasStart && nextEnd <= nextStart) {
    nextStart = Math.max(RAMP_MIN_BPM, nextEnd - 1);
  }

  return normalizeRampConfig({
    ...prev,
    ...patch,
    startBpm: nextStart,
    endBpm: nextEnd,
  });
}

export function sanitizeStoredRampConfig(raw: unknown): TempoRampConfig | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  return normalizeRampConfig({
    enabled: typeof obj.enabled === "boolean" ? obj.enabled : false,
    startBpm:
      typeof obj.startBpm === "number"
        ? obj.startBpm
        : DEFAULT_TEMPO_RAMP_CONFIG.startBpm,
    endBpm:
      typeof obj.endBpm === "number"
        ? obj.endBpm
        : DEFAULT_TEMPO_RAMP_CONFIG.endBpm,
    paceMode: obj.paceMode === "time" ? "time" : "bars",
    stepBpm:
      typeof obj.stepBpm === "number"
        ? obj.stepBpm
        : DEFAULT_TEMPO_RAMP_CONFIG.stepBpm,
    barsPerStep:
      typeof obj.barsPerStep === "number"
        ? obj.barsPerStep
        : DEFAULT_TEMPO_RAMP_CONFIG.barsPerStep,
    durationSeconds:
      typeof obj.durationSeconds === "number"
        ? obj.durationSeconds
        : DEFAULT_TEMPO_RAMP_CONFIG.durationSeconds,
    endBehavior:
      obj.endBehavior === "loop" || obj.endBehavior === "stop"
        ? obj.endBehavior
        : "hold",
  });
}

export function getBarDurationSeconds(
  bpm: number,
  timeSignature: TimeSignature,
): number {
  return (
    getStepsPerMeasure(timeSignature) *
    getStepDurationSeconds(bpm, timeSignature)
  );
}

export function estimateRampBarsAndSeconds(
  rawConfig: TempoRampConfig,
  timeSignature: TimeSignature,
): { totalBars: number; totalSeconds: number } {
  const config = normalizeRampConfig(rawConfig);
  const span = Math.max(1, config.endBpm - config.startBpm);

  if (config.paceMode === "bars") {
    const numSteps = Math.ceil(span / config.stepBpm);
    const totalBars = Math.max(1, numSteps * config.barsPerStep);
    let totalSeconds = 0;
    for (let s = 0; s < numSteps; s += 1) {
      const stepTempo = Math.min(
        config.endBpm,
        config.startBpm + s * config.stepBpm,
      );
      totalSeconds +=
        config.barsPerStep * getBarDurationSeconds(stepTempo, timeSignature);
    }
    return {
      totalBars,
      totalSeconds: Math.max(1, Math.round(totalSeconds)),
    };
  }

  // "time" mode: simulate bars until elapsed time reaches durationSeconds
  let elapsed = 0;
  let bars = 0;
  while (elapsed < config.durationSeconds && bars < 4000) {
    const progress = Math.min(1, elapsed / config.durationSeconds);
    const bpmAtBar = config.startBpm + span * progress;
    elapsed += getBarDurationSeconds(bpmAtBar, timeSignature);
    bars += 1;
  }

  return {
    totalBars: Math.max(1, bars),
    totalSeconds: config.durationSeconds,
  };
}

/**
 * Pure computation of the active ramp status for the bar described by `runtime`.
 */
export function computeRampStatus(
  runtime: RampRuntimeState,
  rawConfig: TempoRampConfig,
  timeSignature: TimeSignature,
): TempoRampLiveStatus {
  const config = normalizeRampConfig(rawConfig);
  const span = Math.max(1, config.endBpm - config.startBpm);
  const { totalBars, totalSeconds } = estimateRampBarsAndSeconds(
    config,
    timeSignature,
  );

  if (config.paceMode === "bars") {
    const numSteps = Math.ceil(span / config.stepBpm);
    const safeBar = Math.max(0, Math.floor(runtime.barInRun));
    const stepIdx = Math.min(numSteps, Math.floor(safeBar / config.barsPerStep));
    const exactBpm = Math.min(
      config.endBpm,
      config.startBpm + stepIdx * config.stepBpm,
    );
    const reachedTarget = stepIdx >= numSteps;
    const progress = reachedTarget
      ? 1
      : Math.max(0, Math.min(1, (exactBpm - config.startBpm) / span));
    const barsUntilNextStep = reachedTarget
      ? 0
      : config.barsPerStep - (safeBar % config.barsPerStep);

    return {
      effectiveBpm: clampInt(exactBpm, RAMP_MIN_BPM, RAMP_MAX_BPM),
      exactBpm,
      progress,
      barInRamp: safeBar + 1,
      totalBarsEstimated: totalBars,
      estimatedDurationSeconds: totalSeconds,
      barsUntilNextStep,
      reachedTarget,
      cyclesCompleted: runtime.cyclesCompleted,
    };
  }

  const safeElapsed = Math.max(0, runtime.elapsedSeconds);
  const progress =
    config.durationSeconds > 0
      ? Math.max(0, Math.min(1, safeElapsed / config.durationSeconds))
      : 1;
  const reachedTarget = progress >= 1;
  const exactBpm = reachedTarget
    ? config.endBpm
    : config.startBpm + span * progress;

  return {
    effectiveBpm: clampInt(exactBpm, RAMP_MIN_BPM, RAMP_MAX_BPM),
    exactBpm,
    progress,
    barInRamp: Math.max(0, Math.floor(runtime.barInRun)) + 1,
    totalBarsEstimated: totalBars,
    estimatedDurationSeconds: totalSeconds,
    barsUntilNextStep: reachedTarget ? 0 : 1,
    reachedTarget,
    cyclesCompleted: runtime.cyclesCompleted,
  };
}

/**
 * Pure transition invoked right after the last step of a bar is scheduled.
 * Returns the next bar's runtime state and whether the ramp should stop cleanly.
 */
export function advanceRampAfterBar(
  runtime: RampRuntimeState,
  barStatus: TempoRampLiveStatus,
  barDurationSeconds: number,
  rawConfig: TempoRampConfig,
): { nextState: RampRuntimeState; shouldStop: boolean } {
  const config = normalizeRampConfig(rawConfig);
  const holdBarsLimit =
    config.paceMode === "bars"
      ? config.barsPerStep
      : TIME_MODE_TARGET_HOLD_BARS;

  const nextBarInRun = runtime.barInRun + 1;
  const nextElapsed = runtime.elapsedSeconds + barDurationSeconds;
  const nextTargetHoldBars = barStatus.reachedTarget
    ? runtime.targetHoldBars + 1
    : 0;

  if (barStatus.reachedTarget && nextTargetHoldBars >= holdBarsLimit) {
    if (config.endBehavior === "loop") {
      return {
        nextState: {
          barInRun: 0,
          elapsedSeconds: 0,
          targetHoldBars: 0,
          cyclesCompleted: runtime.cyclesCompleted + 1,
        },
        shouldStop: false,
      };
    }

    if (config.endBehavior === "stop") {
      return {
        nextState: {
          barInRun: nextBarInRun,
          elapsedSeconds: nextElapsed,
          targetHoldBars: nextTargetHoldBars,
          cyclesCompleted: runtime.cyclesCompleted + 1,
        },
        shouldStop: true,
      };
    }
  }

  return {
    nextState: {
      barInRun: nextBarInRun,
      elapsedSeconds: nextElapsed,
      targetHoldBars: nextTargetHoldBars,
      cyclesCompleted: runtime.cyclesCompleted,
    },
    shouldStop: false,
  };
}

export function formatRampDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) {
    return `${safe}s`;
  }
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return secs === 0 ? `${mins}m` : `${mins}m ${secs}s`;
}
