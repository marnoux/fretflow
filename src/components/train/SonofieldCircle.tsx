import { useRef, useState, type ReactNode } from "react";
import type { ScaleDegreeSemitone } from "../../types/earTrainer";
import { SCALE_DEGREES_CIRCLE_ORDER } from "../../utils/earTrainerTheory";

export type CircleNodeFeedback = "correct" | "incorrect" | "target" | "selected";

export interface SonofieldCircleProps {
  /** Degrees included in the current preset/level (shown vibrant & interactive) */
  activeDegrees: readonly ScaleDegreeSemitone[];
  /** Currently sounding/illuminated degree (pulsing halo + perimeter arc) */
  highlightedDegree?: ScaleDegreeSemitone | null;
  /** Per-degree feedback states (e.g., correct green, incorrect red, target highlight) */
  nodeFeedback?: Partial<Record<ScaleDegreeSemitone, CircleNodeFeedback>>;
  /** Optional subtitle below each node label (e.g. note name in Free Play or accuracy % in Stats) */
  nodeSubLabels?: Partial<Record<ScaleDegreeSemitone, string>>;
  /** Optional subtle keyboard shortcut tags */
  showShortcuts?: boolean;
  /** Disable clicking nodes (e.g., during Pocket Mode or read-only Stats view) */
  interactive?: boolean;
  /** Allow clicking even dimmed/inactive nodes (e.g., in preset customizer) */
  allowInactiveClick?: boolean;
  /** Enable right-swipe gesture on the circle to advance */
  enableSwipeNext?: boolean;
  onSwipeNext?: () => void;
  onSelectDegree?: (semitone: ScaleDegreeSemitone) => void;
  /** Progress ring 0..1 drawn softly around the inner perimeter (e.g. Voice hold or Pocket timer) */
  ringProgress?: number;
  ringColor?: string;
  /** Content rendered in the open center of the circle */
  centerContent?: ReactNode;
  size?: "md" | "lg";
}

function describeArc(
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number,
): string {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const x1 = cx + radius * Math.cos(toRad(startDeg));
  const y1 = cy + radius * Math.sin(toRad(startDeg));
  const x2 = cx + radius * Math.cos(toRad(endDeg));
  const y2 = cy + radius * Math.sin(toRad(endDeg));
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}`;
}

export function SonofieldCircle({
  activeDegrees,
  highlightedDegree = null,
  nodeFeedback = {},
  nodeSubLabels = {},
  showShortcuts = false,
  interactive = true,
  allowInactiveClick = false,
  enableSwipeNext = false,
  onSwipeNext,
  onSelectDegree,
  ringProgress = 0,
  ringColor = "#818cf8",
  centerContent,
  size = "lg",
}: SonofieldCircleProps) {
  const activeSet = new Set(activeDegrees);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const [swipeOffset, setSwipeOffset] = useState(0);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!enableSwipeNext || !onSwipeNext) return;
    // Ignore pointer starts on degree buttons themselves
    if ((e.target as HTMLElement).closest("[data-degree-node='true']")) return;
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
    setSwipeOffset(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!swipeStartRef.current) return;
    const dx = e.clientX - swipeStartRef.current.x;
    const dy = Math.abs(e.clientY - swipeStartRef.current.y);
    if (dx > 6 && dx > dy) {
      setSwipeOffset(Math.min(44, dx * 0.45));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!swipeStartRef.current) return;
    const dx = e.clientX - swipeStartRef.current.x;
    const dy = Math.abs(e.clientY - swipeStartRef.current.y);
    swipeStartRef.current = null;
    setSwipeOffset(0);
    if (enableSwipeNext && onSwipeNext && dx >= 48 && dx > dy * 1.2) {
      onSwipeNext();
    }
  };

  // Ambient aura tint matching highlighted degree (or subtle indigo default)
  const highlightedMeta =
    highlightedDegree !== null
      ? SCALE_DEGREES_CIRCLE_ORDER.find((d) => d.semitone === highlightedDegree)
      : null;

  const containerSizeClass =
    size === "md"
      ? "max-w-[290px] sm:max-w-[320px]"
      : "max-w-[330px] sm:max-w-[388px]";

  const nodeSizeClass =
    size === "md"
      ? "h-10 w-10 sm:h-11 sm:w-11 text-xs"
      : "h-11 w-11 sm:h-12 sm:w-12 text-sm";

  // Radius in percentage of container (center is 50%, 50%)
  const radiusPercent = 41.2;

  const innerRingCircumference = 2 * Math.PI * 108;
  const clampedProgress = Math.max(0, Math.min(1, ringProgress));

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        swipeStartRef.current = null;
        setSwipeOffset(0);
      }}
      className={`relative mx-auto aspect-square w-full select-none ${containerSizeClass}`}
      style={{
        touchAction: enableSwipeNext ? "pan-y" : "manipulation",
      }}
    >
      {/* Subtle ambient harmonic backdrop glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-4 rounded-full blur-3xl transition-colors duration-500"
        style={{
          background: highlightedMeta
            ? `radial-gradient(circle, ${highlightedMeta.glow} 0%, transparent 68%)`
            : "radial-gradient(circle, rgba(99,102,241,0.14) 0%, rgba(16,185,129,0.06) 50%, transparent 72%)",
        }}
      />

      {/* SVG structural rings, sector highlight arc, and inner progress ring */}
      <svg
        viewBox="0 0 360 360"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        {/* Outer guide track connecting all 12 circle-of-fifths positions */}
        <circle
          cx="180"
          cy="180"
          r="148"
          fill="none"
          stroke="rgba(255,255,255,0.07)"
          strokeWidth="1.5"
        />

        {/* Subtle inner compass ring */}
        <circle
          cx="180"
          cy="180"
          r="108"
          fill="rgba(9,9,11,0.55)"
          stroke="rgba(255,255,255,0.06)"
          strokeWidth="1"
        />

        {/* Progress ring for Voice lock-in or Pocket countdown */}
        {clampedProgress > 0 && (
          <circle
            cx="180"
            cy="180"
            r="108"
            fill="none"
            stroke={ringColor}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={innerRingCircumference}
            strokeDashoffset={innerRingCircumference * (1 - clampedProgress)}
            transform="rotate(-90 180 180)"
            className="transition-[stroke-dashoffset] duration-75"
          />
        )}

        {/* Illuminated perimeter halo arc on currently highlighted degree */}
        {highlightedMeta && (
          <>
            <path
              d={describeArc(
                180,
                180,
                148,
                -90 + highlightedMeta.circleIndex * 30 - 14,
                -90 + highlightedMeta.circleIndex * 30 + 14,
              )}
              fill="none"
              stroke={highlightedMeta.color}
              strokeWidth="4.5"
              strokeLinecap="round"
              opacity="0.9"
            />
            <path
              d={describeArc(
                180,
                180,
                148,
                -90 + highlightedMeta.circleIndex * 30 - 18,
                -90 + highlightedMeta.circleIndex * 30 + 18,
              )}
              fill="none"
              stroke={highlightedMeta.color}
              strokeWidth="12"
              strokeLinecap="round"
              opacity="0.22"
            />
          </>
        )}
      </svg>

      {/* Center Hub */}
      <div
        className="absolute inset-[21%] flex flex-col items-center justify-center rounded-full text-center transition-transform duration-150"
        style={{
          transform: swipeOffset > 0 ? `translateX(${swipeOffset}px)` : undefined,
        }}
      >
        {centerContent}
      </div>

      {/* 12 Circle-of-Fifths Degree Nodes */}
      {SCALE_DEGREES_CIRCLE_ORDER.map((deg) => {
        const angleRad = ((-90 + deg.circleIndex * 30) * Math.PI) / 180;
        const leftPct = 50 + radiusPercent * Math.cos(angleRad);
        const topPct = 50 + radiusPercent * Math.sin(angleRad);

        const isActive = activeSet.has(deg.semitone);
        const isHighlighted = highlightedDegree === deg.semitone;
        const feedback = nodeFeedback[deg.semitone];
        const subLabel = nodeSubLabels[deg.semitone];
        const canClick =
          interactive && Boolean(onSelectDegree) && (isActive || allowInactiveClick);

        // Compute dynamic visual styling per node state
        let borderColor = isActive ? `${deg.color}b8` : "rgba(63,63,70,0.45)";
        let bgStyle = isActive
          ? `radial-gradient(circle at 35% 30%, ${deg.color}38, rgba(24,24,27,0.92) 72%)`
          : "rgba(18,18,22,0.72)";
        let shadowStyle = isActive ? `0 0 14px ${deg.color}28` : "none";
        let textColor = isActive ? "#fafafa" : "#52525b";

        if (isHighlighted) {
          borderColor = deg.color;
          bgStyle = `radial-gradient(circle at 35% 30%, ${deg.color}88, ${deg.color}30 78%)`;
          shadowStyle = `0 0 24px ${deg.glow}, inset 0 0 12px ${deg.color}66`;
          textColor = "#ffffff";
        }

        if (feedback === "correct") {
          borderColor = "#22c55e";
          bgStyle =
            "radial-gradient(circle at 35% 30%, rgba(34,197,94,0.58), rgba(20,83,45,0.88) 76%)";
          shadowStyle = "0 0 22px rgba(34,197,94,0.65)";
          textColor = "#ffffff";
        } else if (feedback === "incorrect") {
          borderColor = "#ef4444";
          bgStyle =
            "radial-gradient(circle at 35% 30%, rgba(239,68,68,0.55), rgba(127,29,29,0.88) 76%)";
          shadowStyle = "0 0 20px rgba(239,68,68,0.6)";
          textColor = "#ffffff";
        } else if (feedback === "selected") {
          borderColor = deg.color;
          bgStyle = `radial-gradient(circle at 35% 30%, ${deg.color}70, rgba(24,24,27,0.94) 76%)`;
          shadowStyle = `0 0 18px ${deg.glow}`;
          textColor = "#ffffff";
        } else if (feedback === "target") {
          borderColor = deg.color;
          bgStyle = `radial-gradient(circle at 35% 30%, ${deg.color}66, ${deg.color}22 80%)`;
          shadowStyle = `0 0 24px ${deg.glow}`;
          textColor = "#ffffff";
        }

        return (
          <button
            key={deg.semitone}
            type="button"
            data-degree-node="true"
            disabled={!canClick}
            onClick={() => {
              if (canClick && onSelectDegree) {
                onSelectDegree(deg.semitone);
              }
            }}
            aria-label={`Scale degree ${deg.label}${subLabel ? ` (${subLabel})` : ""}`}
            aria-pressed={isHighlighted || feedback === "selected"}
            className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center rounded-full border font-semibold leading-none transition-all duration-150 touch-manipulation ${nodeSizeClass} ${
              canClick
                ? "cursor-pointer hover:scale-110 active:scale-95"
                : "cursor-default"
            } ${isHighlighted || feedback ? "scale-110 z-20" : isActive ? "z-10" : "z-0"}`}
            style={{
              left: `${leftPct}%`,
              top: `${topPct}%`,
              borderColor,
              borderWidth: isHighlighted || feedback ? "2px" : "1.5px",
              background: bgStyle,
              boxShadow: shadowStyle,
              color: textColor,
              opacity: isActive || feedback || isHighlighted ? 1 : 0.42,
            }}
          >
            <span className="tracking-tight">{deg.label}</span>
            {subLabel && (
              <span className="mt-0.5 text-[9px] font-medium opacity-85 tabular-nums">
                {subLabel}
              </span>
            )}
            {showShortcuts && isActive && !subLabel && (
              <span className="hidden sm:block mt-0.5 text-[8px] font-mono opacity-45">
                {deg.shortcutHint}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
