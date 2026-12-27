import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  Activity,
  Check,
  ChevronDown,
  ChevronUp,
  CornerDownRight,
  Disc3,
  Flame,
  GripHorizontal,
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
  MobileTab,
  PracticeGrooveStyle,
  SpeedBurstConfig,
  SpeedBurstLiveStatus,
  TempoMode,
  TempoRampConfig,
  TempoRampEndBehavior,
  TempoRampLiveStatus,
  TimeSignature,
} from "../../types/practice";
import { getVisualBeatCount } from "../../utils/audioSynth";
import { METAL_GROOVES } from "../../utils/metalGrooves";
import { MAX_BPM, MIN_BPM } from "../../hooks/useMetronome";
import {
  formatRampDuration,
  RAMP_MAX_BPM,
  RAMP_MIN_BPM,
} from "../../utils/tempoRamp";
import {
  readSafeLocalStorage,
  writeSafeLocalStorage,
} from "../../hooks/useLocalStorage";
import { DualPointBpmSlider } from "./DualPointBpmSlider";

const DIALOG_UI_STORAGE_KEY = "fretflow_metronome_dialog_v1" as const;

interface DialogPosition {
  x: number;
  y: number;
}

interface StoredDialogPrefs {
  minimized: boolean;
  position: DialogPosition | null;
}

function sanitizeDialogPrefs(raw: unknown): StoredDialogPrefs | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const minimized =
    typeof obj.minimized === "boolean" ? obj.minimized : false;
  let position: DialogPosition | null = null;
  if (obj.position && typeof obj.position === "object") {
    const pos = obj.position as Record<string, unknown>;
    if (
      typeof pos.x === "number" &&
      Number.isFinite(pos.x) &&
      typeof pos.y === "number" &&
      Number.isFinite(pos.y)
    ) {
      position = { x: pos.x, y: pos.y };
    }
  }
  return { minimized, position };
}

const TIME_SIGNATURES: readonly TimeSignature[] = ["4/4", "3/4", "6/8"];
const STEP_BPM_PRESETS = [1, 2, 5, 10] as const;
const BARS_PER_STEP_PRESETS = [1, 2, 4, 8] as const;
const DURATION_PRESETS = [
  { seconds: 30, label: "30s" },
  { seconds: 60, label: "1m" },
  { seconds: 120, label: "2m" },
  { seconds: 180, label: "3m" },
  { seconds: 300, label: "5m" },
] as const;

const END_BEHAVIOR_OPTIONS: readonly {
  id: TempoRampEndBehavior;
  label: string;
}[] = [
  { id: "hold", label: "Hold" },
  { id: "loop", label: "Loop" },
  { id: "stop", label: "Stop" },
];

const GROOVE_OPTIONS: readonly {
  id: PracticeGrooveStyle;
  label: string;
  isMetal: boolean;
}[] = [
  { id: "rock-pocket", label: "Rock", isMetal: false },
  ...METAL_GROOVES.map((g) => ({
    id: g.id as PracticeGrooveStyle,
    label: g.shortLabel,
    isMetal: true,
  })),
];

interface PointBpmControlProps {
  idPrefix: string;
  label: string;
  accent: "teal" | "amber";
  value: number;
  min: number;
  max: number;
  onChange: (nextBpm: number) => void;
}

function PointBpmControl({
  idPrefix,
  label,
  accent,
  value,
  min,
  max,
  onChange,
}: PointBpmControlProps) {
  const [draft, setDraft] = useState<string | null>(null);

  const commitDraft = () => {
    if (draft === null) {
      return;
    }
    const parsed = Number.parseInt(draft, 10);
    setDraft(null);
    if (Number.isFinite(parsed)) {
      onChange(Math.max(min, Math.min(max, parsed)));
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.currentTarget.blur();
    } else if (event.key === "Escape") {
      setDraft(null);
      event.currentTarget.blur();
    }
  };

  const dotClass = accent === "teal" ? "bg-teal-400" : "bg-amber-400";
  const borderClass =
    accent === "teal"
      ? "border-teal-400/25 focus-within:border-teal-400/60"
      : "border-amber-400/25 focus-within:border-amber-400/60";
  const textClass = accent === "teal" ? "text-teal-200" : "text-amber-200";

  return (
    <div
      className={`rounded-xl border bg-zinc-950/90 px-2 py-1.5 transition-colors ${borderClass}`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
          <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
          {label}
        </span>
        <div className="flex items-center gap-0.5">
          <button
            id={`${idPrefix}-minus-5`}
            type="button"
            onClick={() => onChange(Math.max(min, value - 5))}
            disabled={value <= min}
            aria-label={`Decrease ${label} by 5 BPM`}
            className="rounded px-1 py-0.5 font-mono text-[10px] font-semibold text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-35 touch-manipulation"
          >
            -5
          </button>
          <button
            id={`${idPrefix}-plus-5`}
            type="button"
            onClick={() => onChange(Math.min(max, value + 5))}
            disabled={value >= max}
            aria-label={`Increase ${label} by 5 BPM`}
            className="rounded px-1 py-0.5 font-mono text-[10px] font-semibold text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-35 touch-manipulation"
          >
            +5
          </button>
        </div>
      </div>

      <div className="mt-1 flex items-center gap-1">
        <button
          id={`${idPrefix}-minus-1`}
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          aria-label={`Decrease ${label} by 1 BPM`}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100 active:scale-95 disabled:opacity-35 touch-manipulation"
        >
          <Minus className="h-3 w-3" aria-hidden="true" />
        </button>

        <input
          id={`${idPrefix}-input`}
          type="text"
          inputMode="numeric"
          aria-label={`${label} BPM`}
          value={draft !== null ? draft : String(value)}
          onFocus={(e) => {
            setDraft(String(value));
            e.currentTarget.select();
          }}
          onChange={(e) => {
            const digitsOnly = e.target.value.replace(/[^0-9]/g, "").slice(0, 3);
            setDraft(digitsOnly);
          }}
          onBlur={commitDraft}
          onKeyDown={handleKeyDown}
          className={`w-full min-w-0 bg-transparent text-center font-mono text-base font-bold tabular-nums focus:outline-none ${textClass}`}
        />

        <button
          id={`${idPrefix}-plus-1`}
          type="button"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          aria-label={`Increase ${label} by 1 BPM`}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100 active:scale-95 disabled:opacity-35 touch-manipulation"
        >
          <Plus className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export interface MetronomeDialogProps {
  activeMobileTab: MobileTab;
  bpm: number;
  effectiveBpm: number;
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

function clampPositionToViewport(
  pos: DialogPosition,
  width: number,
  height: number,
): DialogPosition {
  const margin = 8;
  const topMargin = 62;
  const maxX = Math.max(margin, window.innerWidth - width - margin);
  const maxY = Math.max(topMargin, window.innerHeight - height - margin);
  return {
    x: Math.max(margin, Math.min(maxX, Math.round(pos.x))),
    y: Math.max(topMargin, Math.min(maxY, Math.round(pos.y))),
  };
}

/**
 * Always-visible non-modal floating metronome dialog available across Play, Train,
 * and Practice views. Toggles between a full control dialog (including two-point
 * gradual Tempo Ramp A -> B) and a compact floating mini-bar so the metronome is
 * always one tap away without blocking interaction with the workspace.
 */
export function MetronomeDialog({
  activeMobileTab,
  bpm,
  effectiveBpm,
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
}: MetronomeDialogProps) {
  const initialPrefs = useRef<StoredDialogPrefs | null>(null);
  if (initialPrefs.current === null) {
    const isNarrowViewport =
      typeof window !== "undefined" && window.innerWidth < 640;
    initialPrefs.current = readSafeLocalStorage<StoredDialogPrefs>(
      DIALOG_UI_STORAGE_KEY,
      () => ({ minimized: isNarrowViewport, position: null }),
      sanitizeDialogPrefs,
    ).value;
  }

  const [isMinimized, setIsMinimized] = useState<boolean>(
    initialPrefs.current.minimized,
  );
  const [customPos, setCustomPos] = useState<DialogPosition | null>(
    initialPrefs.current.position,
  );
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 640 : true,
  );
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const dialogRef = useRef<HTMLElement | null>(null);
  const dragOriginRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startLeft: number;
    startTop: number;
    width: number;
    height: number;
  } | null>(null);

  const persistPrefs = useCallback(
    (nextMinimized: boolean, nextPosition: DialogPosition | null) => {
      writeSafeLocalStorage<StoredDialogPrefs>(DIALOG_UI_STORAGE_KEY, {
        minimized: nextMinimized,
        position: nextPosition,
      });
    },
    [],
  );

  // Track viewport size & keep dragged dialog inside visible screen bounds
  useEffect(() => {
    const handleResize = () => {
      setIsDesktop(window.innerWidth >= 640);
      setCustomPos((prev) => {
        if (!prev || !dialogRef.current) {
          return prev;
        }
        const rect = dialogRef.current.getBoundingClientRect();
        return clampPositionToViewport(prev, rect.width, rect.height);
      });
    };

    window.addEventListener("resize", handleResize, { passive: true });
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Re-clamp custom dragged position whenever dialog size changes (expand/minimize/mode switch)
  useLayoutEffect(() => {
    if (!customPos || !isDesktop || !dialogRef.current) {
      return;
    }
    const rect = dialogRef.current.getBoundingClientRect();
    const clamped = clampPositionToViewport(customPos, rect.width, rect.height);
    if (clamped.x !== customPos.x || clamped.y !== customPos.y) {
      setCustomPos(clamped);
    }
  }, [customPos, isDesktop, isMinimized, rampConfig.enabled, rampConfig.paceMode, mode]);

  const handleToggleMinimized = () => {
    setIsMinimized((prev) => {
      const next = !prev;
      persistPrefs(next, customPos);
      return next;
    });
  };

  const handleRedock = () => {
    setCustomPos(null);
    persistPrefs(isMinimized, null);
  };

  const handleDragPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!isDesktop || event.button !== 0) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, input, select, a, [role='slider']")) {
      return;
    }
    const el = dialogRef.current;
    if (!el) {
      return;
    }
    const rect = el.getBoundingClientRect();
    dragOriginRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startLeft: rect.left,
      startTop: rect.top,
      width: rect.width,
      height: rect.height,
    };
    setIsDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleDragPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!origin || origin.pointerId !== event.pointerId) {
      return;
    }
    const dx = event.clientX - origin.startClientX;
    const dy = event.clientY - origin.startClientY;
    const clamped = clampPositionToViewport(
      { x: origin.startLeft + dx, y: origin.startTop + dy },
      origin.width,
      origin.height,
    );
    setCustomPos(clamped);
  };

  const handleDragPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!origin || origin.pointerId !== event.pointerId) {
      return;
    }
    dragOriginRef.current = null;
    setIsDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const dx = event.clientX - origin.startClientX;
    const dy = event.clientY - origin.startClientY;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
      const clamped = clampPositionToViewport(
        { x: origin.startLeft + dx, y: origin.startTop + dy },
        origin.width,
        origin.height,
      );
      setCustomPos(clamped);
      persistPrefs(isMinimized, clamped);
    }
  };

  const beatCount = getVisualBeatCount(timeSignature);
  const isContinuousClick = mode === "click" && clickMode === "continuous";
  const isRampActive = rampConfig.enabled;
  const isBurstFiring =
    isPlaying && !isRampActive && burstConfig.enabled && burstStatus.phase === "burst";
  const isPracticeTabFamily =
    activeMobileTab !== "play" && activeMobileTab !== "train";

  // Anchor safely above mobile bottom navigation bars when not custom-dragged
  const defaultAnchorClass = isPracticeTabFamily
    ? "bottom-[calc(8.75rem+env(safe-area-inset-bottom))] lg:bottom-4"
    : "bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-4";

  const useCustomStyle = isDesktop && customPos !== null;
  const positionStyle = useCustomStyle
    ? { left: `${customPos.x}px`, top: `${customPos.y}px` }
    : undefined;

  const borderToneClass = isBurstFiring
    ? "border-rose-400/70"
    : isRampActive && rampStatus.reachedTarget && isPlaying
      ? "border-amber-400/75"
      : isRampActive && isPlaying
        ? "border-teal-400/60"
        : isPlaying
          ? "border-amber-400/50"
          : "border-zinc-700/80";

  const canResetRamp =
    isRampActive &&
    (rampStatus.progress > 0 ||
      rampStatus.barInRamp > 1 ||
      rampStatus.reachedTarget);

  // Compact always-visible floating pill (minimized state)
  if (isMinimized) {
    return (
      <aside
        ref={dialogRef}
        id="floating-metronome-dialog"
        role="dialog"
        aria-modal="false"
        aria-label="Metronome mini controls"
        style={positionStyle}
        className={`fixed z-40 overflow-hidden rounded-2xl border bg-zinc-900/95 shadow-[0_12px_40px_rgba(0,0,0,0.6)] backdrop-blur-xl transition-colors ${borderToneClass} ${
          useCustomStyle ? "" : `${defaultAnchorClass} right-3 sm:right-4`
        } ${isDragging ? "cursor-grabbing select-none" : ""}`}
      >
        <div
          onPointerDown={handleDragPointerDown}
          onPointerMove={handleDragPointerMove}
          onPointerUp={handleDragPointerEnd}
          onPointerCancel={handleDragPointerEnd}
          onDoubleClick={useCustomStyle ? handleRedock : undefined}
          className="flex items-center gap-2 px-2.5 py-2"
        >
          {isDesktop && (
            <span
              title="Drag to move · Double-click to re-dock"
              className="hidden sm:inline-flex cursor-grab text-zinc-500 hover:text-zinc-300"
            >
              <GripHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          )}

          <button
            id="floating-metronome-play-mini"
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? "Pause metronome" : "Play metronome"}
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-all active:scale-95 touch-manipulation ${
              isPlaying
                ? "bg-amber-400 text-zinc-950 hover:bg-amber-300"
                : "bg-zinc-100 text-zinc-950 hover:bg-white"
            }`}
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            )}
          </button>

          <button
            id="floating-metronome-expand-readout"
            type="button"
            onClick={handleToggleMinimized}
            className="flex flex-col items-start text-left pr-1 touch-manipulation"
            title="Expand metronome dialog"
          >
            <div className="flex items-baseline gap-1">
              <span
                className={`font-mono text-lg font-bold leading-none tabular-nums ${
                  isBurstFiring
                    ? "text-rose-300"
                    : isRampActive && rampStatus.reachedTarget && isPlaying
                      ? "text-amber-300"
                      : "text-zinc-100"
                }`}
              >
                {effectiveBpm}
              </span>
              {isRampActive ? (
                <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-semibold text-teal-300 tabular-nums">
                  <TrendingUp className="h-2.5 w-2.5" aria-hidden="true" />
                  {rampConfig.endBpm}
                </span>
              ) : (
                <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                  BPM
                </span>
              )}
            </div>

            {/* Compact live beat pips */}
            <div aria-hidden="true" className="mt-1 flex items-center gap-1">
              {Array.from({ length: beatCount }).map((_, idx) => {
                const active = isPlaying && activeBeat === idx;
                const isDownbeat = idx === 0 && !isContinuousClick;
                return (
                  <span
                    key={idx}
                    className={`h-1.5 rounded-full transition-all duration-75 ${
                      isDownbeat ? "w-3" : "w-1.5"
                    } ${
                      active
                        ? isDownbeat
                          ? "bg-amber-400 scale-110"
                          : "bg-teal-400 scale-110"
                        : "bg-zinc-700"
                    }`}
                  />
                );
              })}
            </div>
          </button>

          <button
            id="floating-metronome-mute-mini"
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? "Unmute metronome" : "Mute metronome"}
            aria-pressed={isMuted}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors touch-manipulation ${
              isMuted
                ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                : "border-zinc-800 bg-zinc-950/80 text-zinc-400 hover:text-zinc-100"
            }`}
          >
            {isMuted ? (
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          <button
            id="floating-metronome-expand"
            type="button"
            onClick={handleToggleMinimized}
            aria-label="Expand metronome dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950/80 text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100 touch-manipulation"
          >
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Slim ramp progress bar along the bottom of the minimized pill */}
        {isRampActive && (
          <div className="h-1 w-full bg-zinc-800">
            <div
              style={{ width: `${Math.round(rampStatus.progress * 100)}%` }}
              className="h-full bg-gradient-to-r from-teal-400 to-amber-400 transition-[width] duration-200"
            />
          </div>
        )}
      </aside>
    );
  }

  // Expanded Always-Visible Metronome Dialog
  return (
    <aside
      ref={dialogRef}
      id="floating-metronome-dialog"
      role="dialog"
      aria-modal="false"
      aria-labelledby="floating-metronome-title"
      style={positionStyle}
      className={`fixed z-40 flex max-h-[calc(100dvh-5.5rem)] flex-col rounded-2xl border bg-zinc-900/95 shadow-[0_18px_52px_rgba(0,0,0,0.72)] backdrop-blur-xl transition-colors ${borderToneClass} ${
        useCustomStyle
          ? "w-[344px]"
          : `${defaultAnchorClass} inset-x-3 sm:inset-x-auto sm:right-4 sm:w-[344px]`
      } ${isDragging ? "select-none" : ""}`}
    >
      {/* Header / Desktop Drag Bar */}
      <div
        onPointerDown={handleDragPointerDown}
        onPointerMove={handleDragPointerMove}
        onPointerUp={handleDragPointerEnd}
        onPointerCancel={handleDragPointerEnd}
        onDoubleClick={useCustomStyle ? handleRedock : undefined}
        className={`flex items-center justify-between gap-2 border-b border-zinc-800/80 px-3.5 py-2.5 ${
          isDesktop
            ? isDragging
              ? "cursor-grabbing"
              : "cursor-grab"
            : ""
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {isDesktop && (
            <GripHorizontal
              className="h-3.5 w-3.5 shrink-0 text-zinc-500"
              aria-hidden="true"
            />
          )}
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full transition-colors ${
              isBurstFiring
                ? "bg-rose-400 animate-pulse"
                : isPlaying && isRampActive
                  ? rampStatus.reachedTarget
                    ? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]"
                    : "bg-teal-400 animate-pulse"
                  : isPlaying
                    ? "bg-amber-400 animate-pulse"
                    : "bg-zinc-600"
            }`}
          />
          <h2
            id="floating-metronome-title"
            className="truncate text-xs font-semibold tracking-wide text-zinc-100"
          >
            Metronome
          </h2>
          {isRampActive && (
            <span className="inline-flex items-center gap-1 rounded-full border border-teal-400/35 bg-teal-400/10 px-1.5 py-0.5 text-[10px] font-semibold text-teal-200">
              <TrendingUp className="h-2.5 w-2.5" aria-hidden="true" />
              Ramp
            </span>
          )}
          {!isRampActive && burstConfig.enabled && (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/35 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200">
              <Flame className="h-2.5 w-2.5" aria-hidden="true" />
              Burst
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {useCustomStyle && (
            <button
              id="floating-metronome-redock"
              type="button"
              onClick={handleRedock}
              title="Snap metronome back to bottom-right corner"
              aria-label="Snap metronome back to corner"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
            >
              <CornerDownRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}

          <button
            id="floating-metronome-mute"
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? "Unmute metronome" : "Mute metronome"}
            aria-pressed={isMuted}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors touch-manipulation ${
              isMuted
                ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                : "border-transparent text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            }`}
          >
            {isMuted ? (
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          <button
            id="floating-metronome-minimize"
            type="button"
            onClick={handleToggleMinimized}
            title="Minimize to compact floating bar"
            aria-label="Minimize metronome dialog"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 touch-manipulation"
          >
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="overflow-y-auto px-3.5 pt-3 pb-3 space-y-3">
        {/* Primary Transport + Live BPM Readout + Quick Actions */}
        <div className="flex items-center justify-between gap-2.5">
          <button
            id="floating-metronome-play"
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? "Pause metronome" : "Play metronome"}
            className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl transition-all active:scale-95 touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
              isPlaying
                ? "bg-amber-400 text-zinc-950 hover:bg-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.28)]"
                : "bg-zinc-100 text-zinc-950 hover:bg-white"
            }`}
          >
            {isPlaying ? (
              <Pause className="h-5 w-5 fill-current" aria-hidden="true" />
            ) : (
              <Play className="h-5 w-5 fill-current ml-0.5" aria-hidden="true" />
            )}
          </button>

          <div className="flex-1 text-center min-w-0">
            <div className="flex items-baseline justify-center gap-1">
              <span
                id="floating-metronome-bpm-readout"
                className={`font-mono text-3xl font-bold leading-none tracking-tight tabular-nums transition-colors ${
                  isBurstFiring
                    ? "text-rose-300"
                    : isRampActive && rampStatus.reachedTarget && isPlaying
                      ? "text-amber-300"
                      : "text-zinc-100"
                }`}
              >
                {effectiveBpm}
              </span>
              <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                BPM
              </span>
            </div>

            {/* Live beat pips */}
            <div
              aria-hidden="true"
              className="mt-2 flex items-center justify-center gap-1.5"
            >
              {Array.from({ length: beatCount }).map((_, idx) => {
                const isActive = isPlaying && activeBeat === idx;
                const isDownbeat = idx === 0 && !isContinuousClick;
                return (
                  <span
                    key={idx}
                    className={`h-2 rounded-full transition-all duration-100 ${
                      isDownbeat ? "w-4" : "w-2"
                    } ${
                      isActive
                        ? isDownbeat
                          ? "scale-125 bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.5)]"
                          : "scale-125 bg-teal-400"
                        : "bg-zinc-800"
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Right quick actions: Tap Tempo + Reset Ramp (in Ramp mode) */}
          <div className="flex shrink-0 items-center gap-1">
            {isRampActive && (
              <button
                id="floating-metronome-ramp-reset"
                type="button"
                onClick={onResetRamp}
                disabled={!canResetRamp}
                title="Reset ramp back to Start BPM (Point A)"
                aria-label="Reset ramp to start BPM"
                className={`inline-flex h-10 w-9 items-center justify-center rounded-xl border transition-colors touch-manipulation ${
                  canResetRamp
                    ? "border-teal-400/45 bg-teal-400/10 text-teal-200 hover:bg-teal-400/20"
                    : "border-zinc-800 bg-zinc-950 text-zinc-600 cursor-not-allowed"
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              id="floating-metronome-tap"
              type="button"
              onClick={onTapTempo}
              title={
                isRampActive
                  ? "Tap repeatedly to set Ramp Start (Point A)"
                  : "Tap repeatedly to set BPM"
              }
              className="inline-flex h-10 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-200 transition-all hover:border-zinc-700 hover:bg-zinc-800 active:scale-95 touch-manipulation"
            >
              {isRampActive ? "Tap A" : "Tap"}
            </button>
          </div>
        </div>

        {/* Mode Switcher: Steady | Ramp (A -> B) */}
        <div
          role="group"
          aria-label="Metronome tempo mode"
          className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-0.5"
        >
          <button
            id="floating-metronome-tab-steady"
            type="button"
            onClick={() => onUpdateRampConfig({ enabled: false })}
            aria-pressed={!isRampActive}
            className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors touch-manipulation ${
              !isRampActive
                ? "bg-zinc-800 text-zinc-100 shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Steady
          </button>
          <button
            id="floating-metronome-tab-ramp"
            type="button"
            onClick={() => onUpdateRampConfig({ enabled: true })}
            aria-pressed={isRampActive}
            className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors touch-manipulation ${
              isRampActive
                ? "bg-teal-400/15 text-teal-200 ring-1 ring-teal-400/40"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
            Ramp (A → B)
          </button>
        </div>

        {/* Mode Content */}
        {!isRampActive ? (
          <div className="space-y-2.5">
            {/* Nudge buttons */}
            <div className="grid grid-cols-4 gap-1.5">
              <button
                id="floating-bpm-minus-5"
                type="button"
                onClick={() => onBpmChange(bpm - 5)}
                aria-label="Decrease BPM by 5"
                className="inline-flex h-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 font-mono text-xs font-semibold text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100 active:scale-95 touch-manipulation"
              >
                -5
              </button>
              <button
                id="floating-bpm-minus-1"
                type="button"
                onClick={() => onBpmChange(bpm - 1)}
                aria-label="Decrease BPM by 1"
                className="inline-flex h-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 font-mono text-xs font-semibold text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100 active:scale-95 touch-manipulation"
              >
                -1
              </button>
              <button
                id="floating-bpm-plus-1"
                type="button"
                onClick={() => onBpmChange(bpm + 1)}
                aria-label="Increase BPM by 1"
                className="inline-flex h-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 font-mono text-xs font-semibold text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100 active:scale-95 touch-manipulation"
              >
                +1
              </button>
              <button
                id="floating-bpm-plus-5"
                type="button"
                onClick={() => onBpmChange(bpm + 5)}
                aria-label="Increase BPM by 5"
                className="inline-flex h-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 font-mono text-xs font-semibold text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100 active:scale-95 touch-manipulation"
              >
                +5
              </button>
            </div>

            {/* Single Steady BPM Slider */}
            <div>
              <label htmlFor="floating-slider-bpm" className="sr-only">
                Tempo BPM ({MIN_BPM} to {MAX_BPM})
              </label>
              <input
                id="floating-slider-bpm"
                type="range"
                min={MIN_BPM}
                max={MAX_BPM}
                step={1}
                value={bpm}
                onChange={(e) => onBpmChange(Number(e.target.value))}
                className="calm-slider w-full"
              />
              <div className="mt-0.5 flex items-center justify-between text-[10px] text-zinc-500 tabular-nums">
                <span>{MIN_BPM}</span>
                {targetBpm ? (
                  <button
                    type="button"
                    onClick={() => onBpmChange(targetBpm)}
                    className="text-zinc-400 transition-colors hover:text-amber-300"
                    title="Jump to active project target BPM"
                  >
                    Goal: {targetBpm} BPM
                  </button>
                ) : (
                  <span>140</span>
                )}
                <span>{MAX_BPM}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {/* Interactive Two-Point BPM Range Slider */}
            <DualPointBpmSlider
              startBpm={rampConfig.startBpm}
              endBpm={rampConfig.endBpm}
              currentBpm={rampStatus.effectiveBpm}
              isPlaying={isPlaying}
              reachedTarget={rampStatus.reachedTarget}
              onChangeStart={(nextStart) =>
                onUpdateRampConfig({ startBpm: nextStart })
              }
              onChangeEnd={(nextEnd) => onUpdateRampConfig({ endBpm: nextEnd })}
            />

            {/* Point A (Start) & Point B (Target) Fine Controls */}
            <div className="grid grid-cols-2 gap-2">
              <PointBpmControl
                idPrefix="ramp-start"
                label="Start (A)"
                accent="teal"
                value={rampConfig.startBpm}
                min={RAMP_MIN_BPM}
                max={RAMP_MAX_BPM - 1}
                onChange={(nextStart) =>
                  onUpdateRampConfig({ startBpm: nextStart })
                }
              />
              <PointBpmControl
                idPrefix="ramp-end"
                label="Target (B)"
                accent="amber"
                value={rampConfig.endBpm}
                min={RAMP_MIN_BPM + 1}
                max={RAMP_MAX_BPM}
                onChange={(nextEnd) => onUpdateRampConfig({ endBpm: nextEnd })}
              />
            </div>

            {/* Ramp Pace Selector: By Bars vs By Time */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-2 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Speed-Up Pace
                </span>
                <div
                  role="group"
                  aria-label="Ramp pace mode"
                  className="inline-flex rounded-lg border border-zinc-800 bg-zinc-900 p-0.5"
                >
                  <button
                    id="ramp-pace-bars"
                    type="button"
                    onClick={() => onUpdateRampConfig({ paceMode: "bars" })}
                    aria-pressed={rampConfig.paceMode === "bars"}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                      rampConfig.paceMode === "bars"
                        ? "bg-zinc-800 text-zinc-100"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    By Bars
                  </button>
                  <button
                    id="ramp-pace-time"
                    type="button"
                    onClick={() => onUpdateRampConfig({ paceMode: "time" })}
                    aria-pressed={rampConfig.paceMode === "time"}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                      rampConfig.paceMode === "time"
                        ? "bg-zinc-800 text-zinc-100"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    By Time
                  </button>
                </div>
              </div>

              {rampConfig.paceMode === "bars" ? (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="mb-1 block text-[10px] text-zinc-500">
                      Step BPM
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {STEP_BPM_PRESETS.map((step) => (
                        <button
                          key={step}
                          id={`ramp-step-${step}`}
                          type="button"
                          onClick={() => onUpdateRampConfig({ stepBpm: step })}
                          aria-pressed={rampConfig.stepBpm === step}
                          className={`h-7 rounded-lg border font-mono text-[10px] font-semibold transition-colors touch-manipulation ${
                            rampConfig.stepBpm === step
                              ? "border-teal-400/60 bg-teal-400/15 text-teal-200"
                              : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          +{step}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <span className="mb-1 block text-[10px] text-zinc-500">
                      Every Bars
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {BARS_PER_STEP_PRESETS.map((bars) => (
                        <button
                          key={bars}
                          id={`ramp-bars-${bars}`}
                          type="button"
                          onClick={() =>
                            onUpdateRampConfig({ barsPerStep: bars })
                          }
                          aria-pressed={rampConfig.barsPerStep === bars}
                          className={`h-7 rounded-lg border font-mono text-[10px] font-semibold transition-colors touch-manipulation ${
                            rampConfig.barsPerStep === bars
                              ? "border-amber-400/60 bg-amber-400/15 text-amber-200"
                              : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          {bars}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  <span className="mb-1 block text-[10px] text-zinc-500">
                    Smoothly climb from {rampConfig.startBpm} to{" "}
                    {rampConfig.endBpm} BPM over
                  </span>
                  <div className="grid grid-cols-5 gap-1">
                    {DURATION_PRESETS.map((preset) => (
                      <button
                        key={preset.seconds}
                        id={`ramp-duration-${preset.seconds}`}
                        type="button"
                        onClick={() =>
                          onUpdateRampConfig({
                            durationSeconds: preset.seconds,
                          })
                        }
                        aria-pressed={
                          rampConfig.durationSeconds === preset.seconds
                        }
                        className={`h-7 rounded-lg border font-mono text-[11px] font-semibold transition-colors touch-manipulation ${
                          rampConfig.durationSeconds === preset.seconds
                            ? "border-teal-400/60 bg-teal-400/15 text-teal-200"
                            : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Live Progress Summary + End Behavior */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="min-w-0 truncate tabular-nums">
                {rampStatus.reachedTarget && isPlaying ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                    <Check className="h-3 w-3" aria-hidden="true" />
                    Target {rampConfig.endBpm} BPM reached
                  </span>
                ) : isPlaying || rampStatus.progress > 0 ? (
                  <span className="text-zinc-300">
                    {rampConfig.paceMode === "bars"
                      ? `Bar ${Math.min(rampStatus.barInRamp, rampStatus.totalBarsEstimated)}/${rampStatus.totalBarsEstimated} · +${rampConfig.stepBpm} in ${rampStatus.barsUntilNextStep}b`
                      : `${Math.round(rampStatus.progress * 100)}% · Bar ${rampStatus.barInRamp}/${rampStatus.totalBarsEstimated}`}
                  </span>
                ) : (
                  <span className="text-zinc-400">
                    {rampStatus.totalBarsEstimated} bars · ~
                    {formatRampDuration(rampStatus.estimatedDurationSeconds)}
                  </span>
                )}
              </div>

              <div
                role="group"
                aria-label="When target BPM is reached"
                className="inline-flex items-center rounded-lg border border-zinc-800 bg-zinc-950 p-0.5"
              >
                {END_BEHAVIOR_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    id={`ramp-end-behavior-${opt.id}`}
                    type="button"
                    onClick={() => onUpdateRampConfig({ endBehavior: opt.id })}
                    aria-pressed={rampConfig.endBehavior === opt.id}
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                      rampConfig.endBehavior === opt.id
                        ? "bg-zinc-800 text-zinc-100"
                        : "text-zinc-500 hover:text-zinc-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Sound Mode & Meter Compact Footer */}
      <div className="border-t border-zinc-800/80 bg-zinc-950/55 px-3.5 py-2.5 rounded-b-2xl space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Metronome sound mode"
            className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5"
          >
            <button
              id="floating-mode-click"
              type="button"
              onClick={() => onModeChange("click")}
              aria-pressed={mode === "click"}
              className={`inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors ${
                mode === "click"
                  ? "bg-zinc-800 text-zinc-100"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Activity className="h-3 w-3" aria-hidden="true" />
              Click
            </button>
            <button
              id="floating-mode-groove"
              type="button"
              onClick={() => onModeChange("groove")}
              aria-pressed={mode === "groove"}
              className={`inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors ${
                mode === "groove"
                  ? "bg-amber-400/20 text-amber-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Disc3 className="h-3 w-3" aria-hidden="true" />
              Groove
            </button>
          </div>

          <div
            role="group"
            aria-label="Time signature"
            className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5"
          >
            {TIME_SIGNATURES.map((sig) => (
              <button
                key={sig}
                id={`floating-sig-${sig.replace("/", "-")}`}
                type="button"
                onClick={() => onTimeSignatureChange(sig)}
                aria-pressed={timeSignature === sig}
                className={`h-6 rounded-md px-2 text-[11px] font-medium tabular-nums transition-colors ${
                  timeSignature === sig
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {sig}
              </button>
            ))}
          </div>
        </div>

        {/* Click accent or Groove sub-options */}
        {mode === "click" ? (
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: "accented", label: "Accented" },
                { id: "continuous", label: "Continuous" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                id={`floating-click-${opt.id}`}
                type="button"
                onClick={() => onClickModeChange(opt.id)}
                aria-pressed={clickMode === opt.id}
                className={`h-6 rounded-md border px-2 text-[10px] font-semibold transition-colors ${
                  clickMode === opt.id
                    ? opt.id === "accented"
                      ? "border-amber-400/60 bg-amber-400/15 text-amber-200"
                      : "border-teal-400/60 bg-teal-400/15 text-teal-200"
                    : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1">
            {GROOVE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                id={`floating-groove-${opt.id}`}
                type="button"
                onClick={() => onGrooveStyleChange(opt.id)}
                aria-pressed={grooveStyle === opt.id}
                className={`h-6 rounded-md border px-2 text-[10px] font-semibold transition-colors ${
                  grooveStyle === opt.id
                    ? opt.isMetal
                      ? "border-amber-400/60 bg-amber-400/15 text-amber-200"
                      : "border-teal-400/60 bg-teal-400/15 text-teal-200"
                    : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
