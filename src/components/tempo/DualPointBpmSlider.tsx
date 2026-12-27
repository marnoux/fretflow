import { useCallback, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { RAMP_MAX_BPM, RAMP_MIN_BPM } from "../../utils/tempoRamp";

interface DualPointBpmSliderProps {
  startBpm: number;
  endBpm: number;
  currentBpm: number;
  isPlaying: boolean;
  reachedTarget: boolean;
  min?: number;
  max?: number;
  onChangeStart: (bpm: number) => void;
  onChangeEnd: (bpm: number) => void;
}

type ActiveHandle = "start" | "end";

function bpmToPercent(bpm: number, min: number, max: number): number {
  const clamped = Math.max(min, Math.min(max, bpm));
  return ((clamped - min) / Math.max(1, max - min)) * 100;
}

/**
 * Tactile two-point BPM range slider for Tempo Ramp:
 * - Point A (Start BPM, teal) and Point B (Target BPM, amber) are both draggable
 *   via pointer capture or adjustable via keyboard arrows.
 * - While playing, a live progress fill and playhead trace the current tempo from A to B.
 */
export function DualPointBpmSlider({
  startBpm,
  endBpm,
  currentBpm,
  isPlaying,
  reachedTarget,
  min = RAMP_MIN_BPM,
  max = RAMP_MAX_BPM,
  onChangeStart,
  onChangeEnd,
}: DualPointBpmSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<ActiveHandle | null>(null);
  const [draggingHandle, setDraggingHandle] = useState<ActiveHandle | null>(null);
  const [topHandle, setTopHandle] = useState<ActiveHandle>("end");

  const clientXToBpm = useCallback(
    (clientX: number): number => {
      const track = trackRef.current;
      if (!track) {
        return startBpm;
      }
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) {
        return startBpm;
      }
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return Math.round(min + ratio * (max - min));
    },
    [max, min, startBpm],
  );

  const commitValueForHandle = useCallback(
    (handle: ActiveHandle, rawBpm: number) => {
      if (handle === "start") {
        const clamped = Math.max(min, Math.min(endBpm - 1, rawBpm));
        if (clamped !== startBpm) {
          onChangeStart(clamped);
        }
      } else {
        const clamped = Math.max(startBpm + 1, Math.min(max, rawBpm));
        if (clamped !== endBpm) {
          onChangeEnd(clamped);
        }
      }
    },
    [endBpm, max, min, onChangeEnd, onChangeStart, startBpm],
  );

  const beginDrag = (
    handle: ActiveHandle,
    event: PointerEvent<HTMLElement>,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    draggingRef.current = handle;
    setDraggingHandle(handle);
    setTopHandle(handle);
    trackRef.current?.setPointerCapture(event.pointerId);
    commitValueForHandle(handle, clientXToBpm(event.clientX));
  };

  const handleTrackPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }
    const tappedBpm = clientXToBpm(event.clientX);
    const distStart = Math.abs(tappedBpm - startBpm);
    const distEnd = Math.abs(tappedBpm - endBpm);
    const chosen: ActiveHandle =
      distStart < distEnd
        ? "start"
        : distEnd < distStart
          ? "end"
          : tappedBpm <= startBpm
            ? "start"
            : "end";
    beginDrag(chosen, event);
  };

  const handleTrackPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const active = draggingRef.current;
    if (!active) {
      return;
    }
    commitValueForHandle(active, clientXToBpm(event.clientX));
  };

  const handleTrackPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) {
      return;
    }
    draggingRef.current = null;
    setDraggingHandle(null);
    if (trackRef.current?.hasPointerCapture(event.pointerId)) {
      trackRef.current.releasePointerCapture(event.pointerId);
    }
  };

  const handleThumbKeyDown = (
    handle: ActiveHandle,
    event: KeyboardEvent<HTMLDivElement>,
  ) => {
    const step = event.shiftKey ? 5 : 1;
    const current = handle === "start" ? startBpm : endBpm;
    let next: number | null = null;

    if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      next = current - step;
    } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      next = current + step;
    } else if (event.key === "PageDown") {
      next = current - 10;
    } else if (event.key === "PageUp") {
      next = current + 10;
    } else if (event.key === "Home") {
      next = handle === "start" ? min : startBpm + 1;
    } else if (event.key === "End") {
      next = handle === "start" ? endBpm - 1 : max;
    }

    if (next !== null) {
      event.preventDefault();
      setTopHandle(handle);
      commitValueForHandle(handle, next);
    }
  };

  const startPct = bpmToPercent(startBpm, min, max);
  const endPct = bpmToPercent(endBpm, min, max);
  const clampedCurrent = Math.max(startBpm, Math.min(endBpm, currentBpm));
  const currentPct = bpmToPercent(clampedCurrent, min, max);
  const showLiveFill = isPlaying || clampedCurrent > startBpm;
  const showPlayhead =
    showLiveFill && clampedCurrent > startBpm && clampedCurrent < endBpm;
  const midTick = Math.round((min + max) / 2);

  return (
    <div className="select-none">
      <div
        ref={trackRef}
        onPointerDown={handleTrackPointerDown}
        onPointerMove={handleTrackPointerMove}
        onPointerUp={handleTrackPointerEnd}
        onPointerCancel={handleTrackPointerEnd}
        className="relative flex h-9 cursor-pointer items-center touch-none"
      >
        {/* Recessed base track */}
        <div className="h-2 w-full rounded-full bg-zinc-800/95 ring-1 ring-inset ring-zinc-700/50" />

        {/* Selected A -> B span */}
        <div
          aria-hidden="true"
          style={{
            left: `${startPct}%`,
            width: `${Math.max(0, endPct - startPct)}%`,
          }}
          className="pointer-events-none absolute h-2 rounded-full bg-gradient-to-r from-teal-400/30 via-emerald-400/25 to-amber-400/35"
        />

        {/* Active live ramp climb fill */}
        {showLiveFill && (
          <div
            aria-hidden="true"
            style={{
              left: `${startPct}%`,
              width: `${Math.max(0, currentPct - startPct)}%`,
            }}
            className="pointer-events-none absolute h-2 rounded-full bg-gradient-to-r from-teal-400 to-amber-400 transition-[width] duration-200"
          />
        )}

        {/* Moving current-BPM marker while mid-ramp */}
        {showPlayhead && (
          <span
            aria-hidden="true"
            style={{ left: `${currentPct}%` }}
            className="pointer-events-none absolute h-3.5 w-1.5 -translate-x-1/2 rounded-full bg-zinc-100 shadow-[0_0_8px_rgba(255,255,255,0.85)] transition-[left] duration-200"
          />
        )}

        {/* Point A (Start BPM) draggable thumb */}
        <div
          id="ramp-handle-start"
          role="slider"
          tabIndex={0}
          aria-label="Ramp start BPM (Point A)"
          aria-valuemin={min}
          aria-valuemax={endBpm - 1}
          aria-valuenow={startBpm}
          aria-valuetext={`${startBpm} BPM`}
          style={{ left: `${startPct}%` }}
          onPointerDown={(e) => beginDrag("start", e)}
          onKeyDown={(e) => handleThumbKeyDown("start", e)}
          className={`absolute top-1/2 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-zinc-950 bg-teal-400 shadow-[0_0_0_2px_rgba(45,212,191,0.22),0_2px_6px_rgba(0,0,0,0.65)] transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-300 ${
            draggingHandle === "start"
              ? "scale-125 cursor-grabbing ring-2 ring-teal-300/60"
              : "cursor-grab hover:scale-110"
          } ${topHandle === "start" ? "z-20" : "z-10"}`}
        >
          <span className="text-[9px] font-black leading-none text-zinc-950">
            A
          </span>
          {draggingHandle === "start" && (
            <span className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 rounded-md border border-teal-400/50 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-200 shadow-lg tabular-nums">
              {startBpm}
            </span>
          )}
        </div>

        {/* Point B (Target BPM) draggable thumb */}
        <div
          id="ramp-handle-end"
          role="slider"
          tabIndex={0}
          aria-label="Ramp target BPM (Point B)"
          aria-valuemin={startBpm + 1}
          aria-valuemax={max}
          aria-valuenow={endBpm}
          aria-valuetext={`${endBpm} BPM`}
          style={{ left: `${endPct}%` }}
          onPointerDown={(e) => beginDrag("end", e)}
          onKeyDown={(e) => handleThumbKeyDown("end", e)}
          className={`absolute top-1/2 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-zinc-950 bg-amber-400 shadow-[0_0_0_2px_rgba(251,191,36,0.25),0_2px_6px_rgba(0,0,0,0.65)] transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
            draggingHandle === "end"
              ? "scale-125 cursor-grabbing ring-2 ring-amber-300/60"
              : reachedTarget && isPlaying
                ? "scale-110 shadow-[0_0_12px_rgba(251,191,36,0.75)] cursor-grab"
                : "cursor-grab hover:scale-110"
          } ${topHandle === "end" ? "z-20" : "z-10"}`}
        >
          <span className="text-[9px] font-black leading-none text-zinc-950">
            B
          </span>
          {draggingHandle === "end" && (
            <span className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 rounded-md border border-amber-400/50 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200 shadow-lg tabular-nums">
              {endBpm}
            </span>
          )}
        </div>
      </div>

      {/* Axis reference ticks */}
      <div className="flex justify-between text-[10px] text-zinc-500 tabular-nums -mt-1">
        <span>{min}</span>
        <span>{midTick}</span>
        <span>{max}</span>
      </div>
    </div>
  );
}
