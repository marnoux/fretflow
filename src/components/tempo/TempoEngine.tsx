import {
  Activity,
  Disc3,
  Flame,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  TrendingUp,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  ClickMode,
  PracticeGrooveStyle,
  SpeedBurstConfig,
  SpeedBurstLiveStatus,
  TempoMode,
  TempoRampConfig,
  TempoRampLiveStatus,
  TimeSignature,
} from "../../types/practice";
import { getVisualBeatCount } from "../../utils/audioSynth";
import { METAL_GROOVES } from "../../utils/metalGrooves";
import { MAX_BPM, MIN_BPM } from "../../hooks/useMetronome";

interface TempoEngineProps {
  bpm: number;
  timeSignature: TimeSignature;
  mode: TempoMode;
  clickMode: ClickMode;
  grooveStyle: PracticeGrooveStyle;
  isPlaying: boolean;
  activeBeat: number;
  isMuted: boolean;
  targetBpm?: number;
  burstConfig: SpeedBurstConfig;
  burstStatus: SpeedBurstLiveStatus;
  rampConfig: TempoRampConfig;
  rampStatus: TempoRampLiveStatus;
  onBpmChange: (bpm: number) => void;
  onTimeSignatureChange: (sig: TimeSignature) => void;
  onModeChange: (mode: TempoMode) => void;
  onClickModeChange: (clickMode: ClickMode) => void;
  onGrooveStyleChange: (style: PracticeGrooveStyle) => void;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onTapTempo: () => void;
  onUpdateRampConfig: (patch: Partial<TempoRampConfig>) => void;
  onResetRamp: () => void;
}

const TIME_SIGNATURES: readonly TimeSignature[] = ["4/4", "3/4", "6/8"];

const CLICK_MODE_OPTIONS: readonly {
  id: ClickMode;
  label: string;
  description: string;
}[] = [
  {
    id: "accented",
    label: "Accented",
    description: "Accent beat 1 of each bar",
  },
  {
    id: "continuous",
    label: "Continuous (No Accent)",
    description: "Even click on every beat with no accent",
  },
];

const PRACTICE_GROOVE_OPTIONS: readonly {
  id: PracticeGrooveStyle;
  label: string;
  isMetal: boolean;
}[] = [
  { id: "rock-pocket", label: "Rock Pocket", isMetal: false },
  ...METAL_GROOVES.map((g) => ({
    id: g.id as PracticeGrooveStyle,
    label: g.shortLabel,
    isMetal: true,
  })),
];

export function TempoEngine({
  bpm,
  timeSignature,
  mode,
  clickMode,
  grooveStyle,
  isPlaying,
  activeBeat,
  isMuted,
  targetBpm,
  burstConfig,
  burstStatus,
  rampConfig,
  rampStatus,
  onBpmChange,
  onTimeSignatureChange,
  onModeChange,
  onClickModeChange,
  onGrooveStyleChange,
  onTogglePlay,
  onToggleMute,
  onTapTempo,
  onUpdateRampConfig,
  onResetRamp,
}: TempoEngineProps) {
  const beatCount = getVisualBeatCount(timeSignature);
  const isContinuousClick = mode === "click" && clickMode === "continuous";
  const isRampActive = rampConfig.enabled;
  const isBurstFiring =
    isPlaying && !isRampActive && burstConfig.enabled && burstStatus.phase === "burst";
  const displayedBpm = isRampActive
    ? rampStatus.effectiveBpm
    : isBurstFiring
      ? burstStatus.effectiveBpm
      : bpm;

  const handleSteadyBpmChange = (nextBpm: number) => {
    if (isRampActive) {
      onUpdateRampConfig({ enabled: false });
    }
    onBpmChange(nextBpm);
  };

  return (
    <section
      aria-label="Tempo engine and metronome"
      className={`rounded-2xl border p-3.5 sm:p-5 transition-colors ${
        isBurstFiring
          ? "border-rose-400/75 bg-rose-500/[0.08]"
          : isRampActive && rampStatus.reachedTarget && isPlaying
            ? "border-amber-400/70 bg-amber-500/[0.06]"
            : isRampActive && isPlaying
              ? "border-teal-400/60 bg-teal-500/[0.05]"
              : burstStatus.burstImminent && isPlaying && !isRampActive
                ? "border-amber-400/70 bg-amber-500/[0.06]"
                : "border-zinc-800 bg-zinc-900"
      }`}
    >
      {/* Top primary BPM readout & nudge buttons (kept above the fold on mobile) */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            id="btn-bpm-minus-5"
            type="button"
            onClick={() => handleSteadyBpmChange(displayedBpm - 5)}
            aria-label="Decrease BPM by 5"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-xs font-semibold text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100 active:scale-95 touch-manipulation"
          >
            -5
          </button>
          <button
            id="btn-bpm-minus-1"
            type="button"
            onClick={() => handleSteadyBpmChange(displayedBpm - 1)}
            aria-label="Decrease BPM by 1"
            className="inline-flex h-11 w-10 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100 active:scale-95 touch-manipulation"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="text-center">
          <div className="flex items-baseline justify-center gap-1.5">
            <span
              className={`font-mono text-4xl sm:text-5xl font-semibold tracking-tight tabular-nums leading-none transition-colors ${
                isBurstFiring
                  ? "text-rose-300"
                  : isRampActive && rampStatus.reachedTarget && isPlaying
                    ? "text-amber-300"
                    : "text-zinc-100"
              }`}
            >
              {displayedBpm}
            </span>
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              BPM
            </span>
          </div>
          {isRampActive ? (
            <div className="mt-1 inline-flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider tabular-nums ${
                  rampStatus.reachedTarget && isPlaying
                    ? "bg-amber-400/20 text-amber-200"
                    : "bg-teal-400/15 text-teal-200"
                }`}
              >
                <TrendingUp className="h-3 w-3" aria-hidden="true" />
                {rampConfig.startBpm} → {rampConfig.endBpm} ·{" "}
                {Math.round(rampStatus.progress * 100)}%
              </span>
              {(rampStatus.progress > 0 || rampStatus.reachedTarget) && (
                <button
                  type="button"
                  onClick={onResetRamp}
                  title="Reset ramp to Start BPM"
                  aria-label="Reset ramp to Start BPM"
                  className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-zinc-100"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>
          ) : burstConfig.enabled && isPlaying ? (
            <div className="mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
              {isBurstFiring ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-rose-200">
                  <Flame className="h-3 w-3" aria-hidden="true" />
                  BURST +{burstConfig.burstDeltaBpm} · Bar{" "}
                  {burstStatus.barInPhase}/{burstStatus.totalBarsInPhase}
                </span>
              ) : burstStatus.burstImminent ? (
                <span className="rounded-full bg-amber-400/25 px-2 py-0.5 text-amber-200 animate-pulse">
                  BURST NEXT BAR!
                </span>
              ) : (
                <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-zinc-300">
                  Base · Bar {burstStatus.barInPhase}/{burstStatus.totalBarsInPhase}
                </span>
              )}
            </div>
          ) : targetBpm ? (
            <button
              id="btn-jump-target-bpm"
              type="button"
              onClick={() => handleSteadyBpmChange(targetBpm)}
              className="mt-0.5 text-[11px] text-zinc-400 transition-colors hover:text-amber-300 tabular-nums"
              title="Click to jump to project target BPM"
            >
              Goal: {targetBpm} BPM ({Math.round((bpm / targetBpm) * 100)}%)
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            id="btn-bpm-plus-1"
            type="button"
            onClick={() => handleSteadyBpmChange(displayedBpm + 1)}
            aria-label="Increase BPM by 1"
            className="inline-flex h-11 w-10 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100 active:scale-95 touch-manipulation"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            id="btn-bpm-plus-5"
            type="button"
            onClick={() => handleSteadyBpmChange(displayedBpm + 5)}
            aria-label="Increase BPM by 5"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-xs font-semibold text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100 active:scale-95 touch-manipulation"
          >
            +5
          </button>
        </div>
      </div>

      {/* Beat indicator pips */}
      <div
        aria-hidden="true"
        className="mt-2.5 flex items-center justify-center gap-2.5"
      >
        {Array.from({ length: beatCount }).map((_, idx) => {
          const isActive = isPlaying && activeBeat === idx;
          const isDownbeat = idx === 0 && !isContinuousClick;
          return (
            <span
              key={idx}
              className={`h-2.5 rounded-full transition-all duration-100 ${
                isDownbeat ? "w-5" : "w-2.5"
              } ${
                isActive
                  ? isDownbeat
                    ? "scale-125 bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.45)]"
                    : "scale-125 bg-teal-400"
                  : "bg-zinc-800"
              }`}
            />
          );
        })}
      </div>

      {/* BPM slider */}
      <div className="mt-3.5">
        <label htmlFor="slider-bpm" className="sr-only">
          Tempo BPM ({MIN_BPM} to {MAX_BPM})
        </label>
        <input
          id="slider-bpm"
          type="range"
          min={MIN_BPM}
          max={MAX_BPM}
          step={1}
          value={displayedBpm}
          onChange={(e) => handleSteadyBpmChange(Number(e.target.value))}
          className="calm-slider w-full"
        />
        <div className="mt-1 flex justify-between text-[11px] text-zinc-500 tabular-nums">
          <span>{MIN_BPM}</span>
          <span>120</span>
          <span>{MAX_BPM}</span>
        </div>
      </div>

      {/* Mode toggle + Time Signature + Mute */}
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Tempo sound mode"
          className="inline-flex rounded-xl border border-zinc-800 bg-zinc-950 p-1"
        >
          <button
            id="btn-mode-click"
            type="button"
            onClick={() => onModeChange("click")}
            aria-pressed={mode === "click"}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors touch-manipulation ${
              mode === "click"
                ? "bg-zinc-800 text-zinc-100"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            Click
          </button>
          <button
            id="btn-mode-groove"
            type="button"
            onClick={() => onModeChange("groove")}
            aria-pressed={mode === "groove"}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors touch-manipulation ${
              mode === "groove"
                ? "bg-amber-400/20 text-amber-300"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Disc3 className="h-3.5 w-3.5" aria-hidden="true" />
            Drum Groove
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <div
            role="group"
            aria-label="Time signature"
            className="inline-flex rounded-xl border border-zinc-800 bg-zinc-950 p-1"
          >
            {TIME_SIGNATURES.map((sig) => (
              <button
                key={sig}
                id={`btn-sig-${sig.replace("/", "-")}`}
                type="button"
                onClick={() => onTimeSignatureChange(sig)}
                aria-pressed={timeSignature === sig}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium tabular-nums transition-colors touch-manipulation ${
                  timeSignature === sig
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {sig}
              </button>
            ))}
          </div>

          <button
            id="btn-tempo-mute"
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? "Unmute tempo audio" : "Mute tempo audio"}
            aria-pressed={isMuted}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors touch-manipulation ${
              isMuted
                ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {isMuted ? (
              <VolumeX className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Volume2 className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Click Accent Mode Pills (visible when Click mode is selected) */}
      {mode === "click" && (
        <div
          role="group"
          aria-label="Click accent mode"
          className="mt-3 flex flex-wrap items-center gap-1.5"
        >
          {CLICK_MODE_OPTIONS.map((opt) => {
            const active = clickMode === opt.id;
            return (
              <button
                key={opt.id}
                id={`btn-click-mode-${opt.id}`}
                type="button"
                title={opt.description}
                onClick={() => onClickModeChange(opt.id)}
                aria-pressed={active}
                className={`h-7 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors touch-manipulation ${
                  active
                    ? opt.id === "accented"
                      ? "border-amber-400/70 bg-amber-400/15 text-amber-200"
                      : "border-teal-400/60 bg-teal-400/15 text-teal-200"
                    : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Metal & Rock Groove Style Pills (visible when Drum Groove mode is selected) */}
      {mode === "groove" && (
        <div
          role="group"
          aria-label="Drum groove style"
          className="mt-3 flex flex-wrap items-center gap-1.5"
        >
          {PRACTICE_GROOVE_OPTIONS.map((opt) => {
            const active = grooveStyle === opt.id;
            return (
              <button
                key={opt.id}
                id={`btn-practice-groove-${opt.id}`}
                type="button"
                onClick={() => onGrooveStyleChange(opt.id)}
                aria-pressed={active}
                className={`h-7 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors touch-manipulation ${
                  active
                    ? opt.isMetal
                      ? "border-amber-400/70 bg-amber-400/15 text-amber-200"
                      : "border-teal-400/60 bg-teal-400/15 text-teal-200"
                    : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Primary Play / Pause + Tap Tempo row */}
      <div className="mt-4 grid grid-cols-3 gap-2">
        <button
          id="btn-tempo-play-toggle"
          type="button"
          onClick={onTogglePlay}
          className={`col-span-2 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all active:scale-[0.98] touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
            isPlaying
              ? "bg-amber-400 text-zinc-950 hover:bg-amber-300"
              : "bg-zinc-100 text-zinc-950 hover:bg-white"
          }`}
        >
          {isPlaying ? (
            <>
              <Pause className="h-4 w-4 fill-zinc-950" aria-hidden="true" />
              <span>Pause {mode === "groove" ? "Groove" : "Click"}</span>
            </>
          ) : (
            <>
              <Play className="h-4 w-4 fill-zinc-950" aria-hidden="true" />
              <span>Play {mode === "groove" ? "Groove" : "Click"}</span>
            </>
          )}
          <kbd className="hidden lg:inline-flex items-center rounded bg-zinc-950/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold">
            Space
          </kbd>
        </button>

        <button
          id="btn-tap-tempo"
          type="button"
          onClick={onTapTempo}
          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-200 transition-all hover:border-zinc-700 hover:bg-zinc-800/80 active:scale-95 touch-manipulation"
        >
          Tap Tempo
        </button>
      </div>
    </section>
  );
}
