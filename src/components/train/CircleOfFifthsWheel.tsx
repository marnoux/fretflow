import type { ReactNode } from "react";
import type {
  CircleOfFifthsKeyQuality,
  CircleOfFifthsPoolFilter,
} from "../../types/earTrainer";
import {
  CIRCLE_CLOCK_SLOTS,
  CIRCLE_SIGNATURES_BY_ID,
  getCircleSignaturesForPool,
  type CircleSignature,
  type CircleSignatureId,
} from "../../utils/circleOfFifths";

export interface CircleOfFifthsWheelProps {
  pool: CircleOfFifthsPoolFilter;
  includeSevenAccidentals: boolean;
  quality: CircleOfFifthsKeyQuality;
  highlightedSignatureId: CircleSignatureId | null;
  /** Hide count badges & hints during active prompt/think phases */
  blindMode: boolean;
  /** Allow tapping nodes to inspect & audition keys when paused */
  interactive: boolean;
  onSelectSignature?: (sig: CircleSignature) => void;
  /** Inner countdown ring 0..1 during Pocket think pause */
  ringProgress: number;
  ringColor: string;
  centerContent: ReactNode;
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

export function CircleOfFifthsWheel({
  pool,
  includeSevenAccidentals,
  quality,
  highlightedSignatureId,
  blindMode,
  interactive,
  onSelectSignature,
  ringProgress,
  ringColor,
  centerContent,
}: CircleOfFifthsWheelProps) {
  const activePoolIds = new Set(
    getCircleSignaturesForPool(pool, includeSevenAccidentals).map((s) => s.id),
  );

  const highlightedSig = highlightedSignatureId
    ? CIRCLE_SIGNATURES_BY_ID[highlightedSignatureId]
    : null;

  const radiusPercent = 41.2;
  const innerRingCircumference = 2 * Math.PI * 108;
  const clampedProgress = Math.max(0, Math.min(1, ringProgress));

  const showSharpsCue = pool === "sharps" || pool === "all";
  const showFlatsCue = pool === "flats" || pool === "all";

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[336px] sm:max-w-[392px] select-none touch-manipulation">
      {/* Ambient harmonic glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-4 rounded-full blur-3xl transition-colors duration-500"
        style={{
          background: highlightedSig
            ? `radial-gradient(circle, ${highlightedSig.glow} 0%, transparent 68%)`
            : pool === "sharps"
              ? "radial-gradient(circle, rgba(245,158,11,0.16) 0%, rgba(249,115,22,0.06) 52%, transparent 72%)"
              : pool === "flats"
                ? "radial-gradient(circle, rgba(34,211,238,0.16) 0%, rgba(52,211,153,0.06) 52%, transparent 72%)"
                : "radial-gradient(circle, rgba(99,102,241,0.15) 0%, rgba(245,158,11,0.06) 45%, rgba(34,211,238,0.06) 65%, transparent 75%)",
        }}
      />

      {/* Structural SVG rings, side arcs, and progress ring */}
      <svg
        viewBox="0 0 360 360"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        {/* Outer guide track */}
        <circle
          cx="180"
          cy="180"
          r="148"
          fill="none"
          stroke="rgba(255,255,255,0.07)"
          strokeWidth="1.5"
        />

        {/* Subtle clockwise Sharps arc (right semicircle) */}
        {showSharpsCue && (
          <path
            d={describeArc(180, 180, 148, -72, 72)}
            fill="none"
            stroke="rgba(245,158,11,0.22)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        )}

        {/* Subtle counter-clockwise Flats arc (left semicircle) */}
        {showFlatsCue && (
          <path
            d={describeArc(180, 180, 148, 108, 252)}
            fill="none"
            stroke="rgba(34,211,238,0.22)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        )}

        {/* Subtle inner compass disc */}
        <circle
          cx="180"
          cy="180"
          r="108"
          fill="rgba(9,9,11,0.58)"
          stroke="rgba(255,255,255,0.06)"
          strokeWidth="1"
        />

        {/* Subtle directional hints inside the rim when not in blind mode */}
        {!blindMode && showSharpsCue && (
          <text
            x="248"
            y="84"
            textAnchor="middle"
            fill="rgba(251,191,36,0.55)"
            fontSize="10"
            fontWeight="700"
            letterSpacing="0.06em"
          >
            ♯ ↻
          </text>
        )}
        {!blindMode && showFlatsCue && (
          <text
            x="112"
            y="84"
            textAnchor="middle"
            fill="rgba(34,211,238,0.55)"
            fontSize="10"
            fontWeight="700"
            letterSpacing="0.06em"
          >
            ↺ ♭
          </text>
        )}

        {/* Pocket think countdown progress ring */}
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

        {/* Illuminated perimeter halo arc on the highlighted key */}
        {highlightedSig && (
          <>
            <path
              d={describeArc(
                180,
                180,
                148,
                -90 + highlightedSig.clockIndex * 30 - 14,
                -90 + highlightedSig.clockIndex * 30 + 14,
              )}
              fill="none"
              stroke={highlightedSig.color}
              strokeWidth="4.5"
              strokeLinecap="round"
              opacity="0.92"
            />
            <path
              d={describeArc(
                180,
                180,
                148,
                -90 + highlightedSig.clockIndex * 30 - 18,
                -90 + highlightedSig.clockIndex * 30 + 18,
              )}
              fill="none"
              stroke={highlightedSig.color}
              strokeWidth="12"
              strokeLinecap="round"
              opacity="0.24"
            />
          </>
        )}
      </svg>

      {/* Center Hub */}
      <div className="absolute inset-[21%] flex flex-col items-center justify-center rounded-full text-center">
        {centerContent}
      </div>

      {/* 12 Circle of Fifths Clock Nodes */}
      {CIRCLE_CLOCK_SLOTS.map((slot) => {
        const angleRad = ((-90 + slot.clockIndex * 30) * Math.PI) / 180;
        const leftPct = 50 + radiusPercent * Math.cos(angleRad);
        const topPct = 50 + radiusPercent * Math.sin(angleRad);

        const primaryInPool = activePoolIds.has(slot.primary.id);
        const enharmonicInPool = slot.enharmonic
          ? activePoolIds.has(slot.enharmonic.id)
          : false;

        const isPrimaryHighlighted = highlightedSignatureId === slot.primary.id;
        const isEnharmonicHighlighted = Boolean(
          slot.enharmonic && highlightedSignatureId === slot.enharmonic.id,
        );
        const isHighlighted = isPrimaryHighlighted || isEnharmonicHighlighted;

        // Resolve which signature this slot represents right now
        let displaySig: CircleSignature = slot.primary;
        let showDualEnharmonic = false;

        if (isEnharmonicHighlighted && slot.enharmonic) {
          displaySig = slot.enharmonic;
        } else if (isPrimaryHighlighted) {
          displaySig = slot.primary;
        } else if (primaryInPool && enharmonicInPool && slot.enharmonic) {
          displaySig = slot.primary;
          showDualEnharmonic = true;
        } else if (!primaryInPool && enharmonicInPool && slot.enharmonic) {
          displaySig = slot.enharmonic;
        } else if (pool === "flats" && slot.enharmonic?.side === "flats") {
          displaySig = slot.enharmonic;
        } else if (pool === "sharps" && slot.enharmonic?.side === "sharps") {
          displaySig = slot.enharmonic;
        }

        const isActive = primaryInPool || enharmonicInPool;
        const canClick = interactive && Boolean(onSelectSignature);

        // Compute primary label & optional sub-badge
        const keyLabel = (sig: CircleSignature) =>
          quality === "minor" ? sig.minorShort : sig.majorShort;

        const mainLabel =
          showDualEnharmonic && slot.enharmonic
            ? `${keyLabel(slot.primary)}/${keyLabel(slot.enharmonic)}`
            : keyLabel(displaySig);

        // Show count badge when paused/reference OR on the revealed node; hide during active blind prompt/think
        const showBadge = !blindMode || isHighlighted;
        const badgeText =
          showDualEnharmonic && slot.enharmonic
            ? `${slot.primary.shortBadge}·${slot.enharmonic.shortBadge}`
            : displaySig.shortBadge;

        const borderColor = isHighlighted
          ? displaySig.color
          : isActive
            ? `${displaySig.color}b8`
            : "rgba(63,63,70,0.42)";

        const bgStyle = isHighlighted
          ? `radial-gradient(circle at 35% 30%, ${displaySig.color}88, ${displaySig.color}30 78%)`
          : isActive
            ? `radial-gradient(circle at 35% 30%, ${displaySig.color}34, rgba(24,24,27,0.94) 74%)`
            : "rgba(18,18,22,0.72)";

        const shadowStyle = isHighlighted
          ? `0 0 24px ${displaySig.glow}, inset 0 0 12px ${displaySig.color}66`
          : isActive
            ? `0 0 14px ${displaySig.color}24`
            : "none";

        const textColor = isHighlighted
          ? "#ffffff"
          : isActive
            ? "#fafafa"
            : "#52525b";

        const handleClick = () => {
          if (!canClick || !onSelectSignature) return;
          // In Everything mode, tapping an enharmonic pair alternates between the two spellings!
          if (
            slot.enharmonic &&
            primaryInPool &&
            enharmonicInPool &&
            highlightedSignatureId === slot.primary.id
          ) {
            onSelectSignature(slot.enharmonic);
            return;
          }
          onSelectSignature(displaySig);
        };

        const isCompactDual = showDualEnharmonic && mainLabel.length > 4;

        return (
          <button
            key={slot.clockIndex}
            type="button"
            disabled={!canClick}
            onClick={handleClick}
            aria-label={`${displaySig.majorLabel} / ${displaySig.minorLabel} (${displaySig.countLabel})`}
            aria-pressed={isHighlighted}
            className={`absolute -translate-x-1/2 -translate-y-1/2 flex h-12 w-12 sm:h-[52px] sm:w-[52px] flex-col items-center justify-center rounded-full border font-semibold leading-none transition-all duration-150 touch-manipulation ${
              canClick
                ? "cursor-pointer hover:scale-110 active:scale-95"
                : "cursor-default"
            } ${isHighlighted ? "scale-110 z-20" : isActive ? "z-10" : "z-0"}`}
            style={{
              left: `${leftPct}%`,
              top: `${topPct}%`,
              borderColor,
              borderWidth: isHighlighted ? "2px" : "1.5px",
              background: bgStyle,
              boxShadow: shadowStyle,
              color: textColor,
              opacity: isActive || isHighlighted ? 1 : 0.36,
            }}
          >
            <span
              className={`tracking-tight ${
                isCompactDual
                  ? "text-[9px] sm:text-[10px]"
                  : mainLabel.length >= 4
                    ? "text-[11px] sm:text-xs"
                    : "text-xs sm:text-sm"
              }`}
            >
              {mainLabel}
            </span>
            {showBadge && (
              <span
                className={`mt-0.5 font-mono font-medium tabular-nums ${
                  showDualEnharmonic
                    ? "text-[8px] opacity-80"
                    : "text-[9px] sm:text-[10px] opacity-85"
                }`}
              >
                {badgeText}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
