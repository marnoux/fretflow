import { useEffect, useRef, type RefObject } from "react";
import type {
  ChordVoicing,
  FretCount,
  FretboardBoardView,
  FretboardLabelMode,
  TargetDegree,
} from "../../types/scalePlayer";
import {
  PERSPECTIVE_TILT_MAX,
  PERSPECTIVE_TILT_PRESETS,
  PERSPECTIVE_TILT_MIN,
} from "../../types/scalePlayer";

interface ViewSettingsPopoverProps {
  isOpen: boolean;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  labelMode: FretboardLabelMode;
  targetDegree: TargetDegree;
  fretCount: FretCount;
  voicing: ChordVoicing;
  boardView: FretboardBoardView;
  perspectiveTilt: number;
  showBallIn2D: boolean;
  onClose: () => void;
  onSelectLabelMode: (mode: FretboardLabelMode) => void;
  onSelectTargetDegree: (degree: TargetDegree) => void;
  onSelectFretCount: (count: FretCount) => void;
  onChangePerspectiveTilt: (tilt: number) => void;
  onToggleBallIn2D: (show: boolean) => void;
}

const LABEL_OPTIONS: readonly { id: FretboardLabelMode; label: string }[] = [
  { id: "off", label: "Off" },
  { id: "degrees", label: "Degrees" },
  { id: "names", label: "Names" },
  { id: "frets", label: "Frets" },
];

const TARGET_OPTIONS: readonly {
  id: TargetDegree;
  label: string;
  shortLabel: string;
}[] = [
  { id: "1", label: "1 · Root", shortLabel: "Root" },
  { id: "3", label: "3 · Third", shortLabel: "3rd" },
  { id: "5", label: "5 · Fifth", shortLabel: "5th" },
  { id: "7", label: "7 · Seventh", shortLabel: "7th" },
];

const FRET_COUNT_OPTIONS: readonly { id: FretCount; label: string }[] = [
  { id: 12, label: "12 frets" },
  { id: 24, label: "24 frets" },
];

export function ViewSettingsPopover({
  isOpen,
  triggerRef,
  labelMode,
  targetDegree,
  fretCount,
  voicing,
  boardView,
  perspectiveTilt,
  showBallIn2D,
  onClose,
  onSelectLabelMode,
  onSelectTargetDegree,
  onSelectFretCount,
  onChangePerspectiveTilt,
  onToggleBallIn2D,
}: ViewSettingsPopoverProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef?.current && triggerRef.current.contains(target)) {
        return;
      }
      if (containerRef.current && !containerRef.current.contains(target)) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const seventhDisabled = voicing !== "seventh";

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-label="Neck display settings"
      className="absolute right-0 top-full z-40 mt-2 w-72 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 shadow-2xl animate-slide-up"
    >
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Labels
        </p>
        <div className="mt-2 grid grid-cols-4 gap-1.5">
          {LABEL_OPTIONS.map((opt) => {
            const active = labelMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSelectLabelMode(opt.id)}
                aria-pressed={active}
                className={`min-h-9 rounded-xl border text-xs font-medium transition-colors touch-manipulation ${
                  active
                    ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-200"
                    : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Target
          </p>
          {seventhDisabled && (
            <span className="text-[10px] text-zinc-500">
              7th enabled in 7th voicing
            </span>
          )}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          {TARGET_OPTIONS.map((opt) => {
            const disabled = opt.id === "7" && seventhDisabled;
            const active = !disabled && targetDegree === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabled}
                onClick={() => onSelectTargetDegree(opt.id)}
                aria-pressed={active}
                className={`min-h-9 rounded-xl border px-2.5 text-xs font-medium transition-colors touch-manipulation ${
                  disabled
                    ? "cursor-not-allowed border-zinc-800/60 bg-zinc-950/40 text-zinc-600"
                    : active
                      ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-200"
                      : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Frets
        </p>
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          {FRET_COUNT_OPTIONS.map((opt) => {
            const active = fretCount === opt.id;
            return (
              <button
                key={opt.id}
                id={`btn-frets-${opt.id}`}
                type="button"
                onClick={() => onSelectFretCount(opt.id)}
                aria-pressed={active}
                className={`min-h-9 rounded-xl border px-2.5 text-xs font-medium transition-colors touch-manipulation ${
                  active
                    ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-200"
                    : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {boardView === "flat" && (
        <div className="mt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Bouncing ball
          </p>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {[
              { on: false, label: "Off" },
              { on: true, label: "On" },
            ].map((opt) => {
              const active = showBallIn2D === opt.on;
              return (
                <button
                  key={opt.label}
                  id={`btn-ball-2d-${opt.on ? "on" : "off"}`}
                  type="button"
                  onClick={() => onToggleBallIn2D(opt.on)}
                  aria-pressed={active}
                  title="A ball hops through the notes as they play, like the 3D view"
                  className={`min-h-9 rounded-xl border text-xs font-medium transition-colors touch-manipulation ${
                    active
                      ? "border-sky-400/60 bg-sky-400/15 text-sky-200"
                      : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {boardView === "perspective" && (
        <div className="mt-4">
          <div className="flex items-center justify-between">
            <label
              htmlFor="range-perspective-tilt"
              className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
            >
              3D viewing angle
            </label>
            <span className="font-mono text-[11px] text-zinc-400">
              {perspectiveTilt}°
            </span>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {PERSPECTIVE_TILT_PRESETS.map((preset) => {
              const active = perspectiveTilt === preset.tiltDeg;
              return (
                <button
                  key={preset.id}
                  id={`btn-tilt-${preset.id}`}
                  type="button"
                  onClick={() => onChangePerspectiveTilt(preset.tiltDeg)}
                  aria-pressed={active}
                  title={`${preset.hint} (${preset.tiltDeg}°)`}
                  className={`min-h-9 rounded-xl border px-2 text-xs font-medium transition-colors touch-manipulation ${
                    active
                      ? "border-sky-400/60 bg-sky-400/15 text-sky-200"
                      : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <input
            id="range-perspective-tilt"
            type="range"
            min={PERSPECTIVE_TILT_MIN}
            max={PERSPECTIVE_TILT_MAX}
            step={1}
            value={perspectiveTilt}
            onChange={(e) => onChangePerspectiveTilt(Number(e.target.value))}
            className="mt-2 w-full accent-sky-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-zinc-500">
            <span>Looking along the neck</span>
            <span>From above</span>
          </div>
        </div>
      )}
    </div>
  );
}
