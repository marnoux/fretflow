import { useEffect, useMemo, useRef, useState } from "react";
import { Link2, Lock, Unlock } from "lucide-react";
import type {
  ChordVoicing,
  DiatonicChord,
  FretboardDisplaySettings,
  FretboardLabelMode,
  FretboardViewMode,
  PitchClass,
  ScaleDefinition,
  TargetDegree,
  TuningConfig,
} from "../../types/scalePlayer";
import {
  HIGHLIGHT_COLORS,
  buildFretboardModel,
  getCellHighlight,
  type FretCellRef,
  type FretboardModel,
  type FretboardTransientState,
} from "../../utils/fretboardModel";
import type { ActiveRiffHighlight } from "../../utils/riffSequencerEngine";
import type { HearingFretCell } from "../../hooks/useScalePlayerAudio";
import { publishTapNote } from "../../utils/noteTimeline";
import { FretboardBall2D } from "./FretboardBall2D";

export interface FretboardProps {
  rootPc: PitchClass;
  activeScale: ScaleDefinition;
  activeChord: DiatonicChord;
  tuning: TuningConfig;
  voicing: ChordVoicing;
  fretboardView: FretboardViewMode;
  labelMode: FretboardLabelMode;
  targetDegree: TargetDegree;
  neckLocked: boolean;
  display: FretboardDisplaySettings;
  hearingMidi: number | null;
  hearingCell?: HearingFretCell | null;
  flashedMidi: number | null;
  activeRiffHighlight?: ActiveRiffHighlight | null;
  onToggleNeckLock: () => void;
  onPlayFretNote: (midi: number) => void;
}

const FRET_WIDTH_PX = 62;
const COMPACT_FRET_MIN_WIDTH_PX = 48;
const SINGLE_INLAY_FRETS = new Set([3, 5, 7, 9, 15, 17, 19, 21]);
const DOUBLE_INLAY_FRETS = new Set([12, 24]);

/** Memoised renderer-agnostic model for the current Play settings. */
export function useFretboardModel(
  props: Pick<
    FretboardProps,
    | "rootPc"
    | "activeScale"
    | "activeChord"
    | "tuning"
    | "voicing"
    | "fretboardView"
    | "labelMode"
    | "targetDegree"
    | "display"
  >,
): FretboardModel {
  const {
    rootPc,
    activeScale,
    activeChord,
    tuning,
    voicing,
    fretboardView,
    labelMode,
    targetDegree,
    display,
  } = props;
  return useMemo(
    () =>
      buildFretboardModel({
        rootPc,
        activeScale,
        activeChord,
        tuning,
        voicing,
        fretboardView,
        labelMode,
        targetDegree,
        display,
      }),
    [
      activeChord,
      activeScale,
      display,
      fretboardView,
      labelMode,
      rootPc,
      targetDegree,
      tuning,
      voicing,
    ],
  );
}

export function Fretboard(props: FretboardProps) {
  const {
    activeChord,
    tuning,
    neckLocked,
    display,
    hearingMidi,
    hearingCell = null,
    flashedMidi,
    activeRiffHighlight = null,
    onToggleNeckLock,
    onPlayFretNote,
  } = props;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [hoveredCell, setHoveredCell] = useState<FretCellRef | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const showBall = display.showBallIn2D;
  /** Play a clicked note; with the 2D ball on, it also hops there */
  const playNote = (stringIndex: number, fret: number, midi: number) => {
    onPlayFretNote(midi);
    if (showBall) publishTapNote(stringIndex, fret, midi);
  };

  const model = useFretboardModel(props);
  const {
    strings: displayStrings,
    cells,
    totalFrets,
    dropMirror,
    isMirrorActive,
    dropBarreFret,
    focusOverlay,
    chunkedPosition,
    octaveSegments,
    chunkAnchorFret: safeChunkAnchor,
    focusFret: scrollTargetCenterFret,
  } = model;

  const transient: FretboardTransientState = {
    hearingMidi,
    hearingCell,
    flashedMidi,
    activeRiffHighlight,
    hoveredCell,
  };

  const minFretWidthPx =
    totalFrets === 12 ? COMPACT_FRET_MIN_WIDTH_PX : FRET_WIDTH_PX;
  const fretGridTemplate = `repeat(${totalFrets}, minmax(${minFretWidthPx}px, 1fr))`;

  const fretNumbers = useMemo(() => {
    const arr = Array.from({ length: totalFrets }, (_, i) => i + 1);
    return display.leftHanded ? arr.reverse() : arr;
  }, [display.leftHanded, totalFrets]);

  // Auto-scroll horizontally to keep active chord, barre, island, or chunked position centered when unlocked
  useEffect(() => {
    if (neckLocked) {
      return;
    }
    const el = scrollRef.current;
    if (!el) {
      return;
    }
    const fretIdx = display.leftHanded
      ? totalFrets - scrollTargetCenterFret
      : scrollTargetCenterFret - 1;
    const actualFretWidth =
      el.scrollWidth > 0 ? el.scrollWidth / totalFrets : minFretWidthPx;
    const targetScrollLeft = Math.max(
      0,
      fretIdx * actualFretWidth + actualFretWidth / 2 - el.clientWidth / 2,
    );
    el.scrollTo({
      left: targetScrollLeft,
      behavior: "smooth",
    });
  }, [
    display.leftHanded,
    minFretWidthPx,
    neckLocked,
    scrollTargetCenterFret,
    totalFrets,
  ]);

  // Dynamic row height so 4–9 strings all fit comfortably without feeling cramped
  const rowHeightPx =
    tuning.stringCount <= 6
      ? 46
      : tuning.stringCount === 7
        ? 42
        : tuning.stringCount === 8
          ? 38
          : 35;

  const markerSizePx =
    tuning.stringCount <= 6 ? 31 : tuning.stringCount === 7 ? 29 : 26;

  const totalBoardHeight = displayStrings.length * rowHeightPx;

  // Neck inlay vertical positions (between middle strings, works for 4..9 strings)
  const singleInlayTopPx = totalBoardHeight / 2;
  const doubleInlayTop1Px =
    Math.max(1, Math.floor(displayStrings.length * 0.28)) * rowHeightPx;
  const doubleInlayTop2Px =
    Math.min(
      displayStrings.length - 1,
      Math.ceil(displayStrings.length * 0.72),
    ) * rowHeightPx;

  const renderFretHeaderRow = (position: "top" | "bottom") => (
    <div
      className="grid items-center select-none"
      style={{
        gridTemplateColumns: fretGridTemplate,
      }}
    >
      {fretNumbers.map((fret) => {
        const isSingle = SINGLE_INLAY_FRETS.has(fret);
        const isDouble = DOUBLE_INLAY_FRETS.has(fret);
        const isMarkerFret = isSingle || isDouble;

        const numberEl = (
          <span
            className={`text-[11px] font-mono tabular-nums leading-none ${
              isMarkerFret ? "font-semibold text-zinc-200" : "text-zinc-500"
            }`}
          >
            {fret}
          </span>
        );

        const dotEl = display.showFretPositionDots ? (
          <div className="flex h-2.5 items-center justify-center gap-1.5">
            {isSingle && (
              <span className="h-1.5 w-1.5 rounded-full bg-zinc-200/90" />
            )}
            {isDouble && (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-zinc-200/90" />
                <span className="h-1.5 w-1.5 rounded-full bg-zinc-200/90" />
              </>
            )}
          </div>
        ) : (
          <div className="h-1" />
        );

        return (
          <div
            key={`${position}-${fret}`}
            className="flex flex-col items-center justify-center gap-1 py-1"
          >
            {position === "top" ? (
              <>
                {numberEl}
                {dotEl}
              </>
            ) : (
              <>
                {dotEl}
                {numberEl}
              </>
            )}
          </div>
        );
      })}
    </div>
  );

  const nutColumn = (
    <div
      className={`shrink-0 z-10 flex flex-col bg-zinc-950 ${
        display.leftHanded
          ? "border-l-2 border-zinc-700/80 pl-1.5 pr-1"
          : "border-r-2 border-zinc-700/80 pr-1.5 pl-1"
      }`}
      style={{ width: 52 }}
    >
      {/* Top nut header with Lock the neck toggle */}
      <div className="flex h-9 items-center justify-center">
        <button
          id="btn-neck-lock"
          type="button"
          onClick={onToggleNeckLock}
          aria-label={neckLocked ? "Unlock the neck" : "Lock the neck"}
          aria-pressed={neckLocked}
          title={
            neckLocked
              ? "Neck locked — chord changes keep your fret position (L)"
              : "Lock the neck to stop auto-scrolling on chord changes (L)"
          }
          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors touch-manipulation ${
            neckLocked
              ? "border-amber-400/60 bg-amber-400/15 text-amber-300"
              : "border-zinc-800 bg-zinc-900/90 text-zinc-400 hover:border-zinc-700 hover:text-zinc-100"
          }`}
        >
          {neckLocked ? (
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Open string markers */}
      <div className="relative flex flex-col">
        {/* Visual vertical rail linking 7th and 5th open strings when 5th String Mirror is active */}
        {isMirrorActive && dropMirror && (() => {
          const upperVisual = tuning.stringCount - 1 - dropMirror.upperStringIdx;
          const lowerVisual = tuning.stringCount - 1 - dropMirror.lowerStringIdx;
          const topPx = (upperVisual + 0.5) * rowHeightPx;
          const heightPx = Math.max(0, (lowerVisual - upperVisual) * rowHeightPx);
          return (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0.5 z-0 flex flex-col items-center justify-center"
              style={{ top: topPx, height: heightPx }}
            >
              <div className="h-full w-[2px] rounded-full bg-amber-400/70" />
              <span className="absolute -left-0.5 rounded bg-zinc-950 p-0.5 text-amber-400">
                <Link2 className="h-2.5 w-2.5" />
              </span>
            </div>
          );
        })()}

        {displayStrings.map((str) => {
          const cell = cells[str.visualIdx][0];
          const style = cell.style;
          const hl = getCellHighlight(model, tuning, cell, transient);
          const isGlowing = hl.isGlowing;
          const isOpenBarreString = cell.isDropBarreCell;
          const isOpenRiffLead = hl.isRiffLead;
          const isOpenRiffHarmony = hl.isRiffHarmony;
          const mirrorGlow = hl.mirrorGlow;
          const openColorTarget = cell.colorTarget;
          const isLinkedString = str.isLinkedString;

          return (
            <div
              key={`open-${str.visualIdx}-${str.midi}`}
              className="relative z-[1] flex items-center justify-center"
              style={{ height: rowHeightPx }}
            >
              <button
                type="button"
                data-fret-cell={`${str.stringIndex}:0`}
                onClick={() => playNote(str.stringIndex, 0, str.midi)}
                onMouseEnter={() =>
                  setHoveredCell({ stringIndex: str.stringIndex, fret: 0 })
                }
                onMouseLeave={() => setHoveredCell(null)}
                aria-label={cell.ariaLabel}
                title={cell.title}
                style={
                  isOpenRiffLead
                    ? {
                        borderColor: HIGHLIGHT_COLORS.riffLead.border,
                        backgroundColor: HIGHLIGHT_COLORS.riffLead.fill,
                        borderWidth: 2.5,
                        color: "#ffffff",
                        opacity: 1,
                      }
                    : isOpenRiffHarmony
                      ? {
                          borderColor: HIGHLIGHT_COLORS.riffHarmony.border,
                          backgroundColor: HIGHLIGHT_COLORS.riffHarmony.fill,
                          borderWidth: 2.5,
                          color: "#ffffff",
                          opacity: 1,
                        }
                      : isGlowing
                        ? {
                            borderColor: "#ffffff",
                            backgroundColor: "rgba(255, 255, 255, 0.24)",
                            borderWidth: 2.5,
                            color: "#ffffff",
                            opacity: 1,
                          }
                        : style
                          ? {
                              borderColor: style.borderColor,
                              backgroundColor: style.backgroundColor,
                              borderWidth: style.borderWidth,
                              color: style.textColor,
                              opacity: style.opacity,
                            }
                          : undefined
                }
                className={`inline-flex h-7 w-7 items-center justify-center text-[11px] font-bold transition-all touch-manipulation hover:scale-110 active:scale-95 ${
                  style ||
                  isGlowing ||
                  isOpenBarreString ||
                  isOpenRiffLead ||
                  isOpenRiffHarmony
                    ? cell.shape === "square"
                      ? "rounded-[6px] border-solid"
                      : "rounded-full border-solid"
                    : "rounded-full text-zinc-500 hover:text-zinc-300"
                } ${
                  isOpenRiffLead
                    ? "ring-2 ring-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.85)] scale-110"
                    : isOpenRiffHarmony
                      ? "ring-2 ring-fuchsia-300 shadow-[0_0_16px_rgba(232,121,249,0.85)] scale-110"
                      : isGlowing
                        ? "ring-2 ring-white shadow-[0_0_16px_rgba(255,255,255,0.9)] scale-110"
                        : isOpenBarreString
                          ? "ring-2 ring-amber-400/80 shadow-[0_0_14px_rgba(245,158,11,0.55)]"
                          : mirrorGlow
                            ? "ring-2 ring-amber-400 shadow-[0_0_14px_rgba(251,191,36,0.75)] scale-110"
                            : openColorTarget
                              ? "ring-2 ring-rose-400/70 shadow-[0_0_12px_rgba(251,113,133,0.45)]"
                              : isLinkedString
                                ? "ring-1 ring-amber-400/50"
                                : ""
                }`}
              >
                {cell.label}
              </button>
            </div>
          );
        })}
      </div>

      {/* Bottom spacer matching bottom fret numbers */}
      <div className="h-9" />
    </div>
  );

  return (
    <section
      ref={sectionRef}
      aria-label="Interactive Guitar Fretboard"
      className="relative rounded-2xl border border-zinc-800/90 bg-[#070709] p-2 sm:p-3 overflow-hidden"
    >
      <div className="flex items-stretch">
        {!display.leftHanded && nutColumn}

        {/* Horizontally scrollable guitar neck (12 or 24 frets) */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-x-auto overscroll-x-contain pb-1"
        >
          <div
            className="w-full"
            style={{ minWidth: totalFrets * minFretWidthPx }}
          >
            {renderFretHeaderRow("top")}

            {/* Fretboard strings + wires + inlays + interactive note nodes */}
            <div
              className="relative select-none"
              style={{ height: totalBoardHeight }}
            >
              {/* Background fret column bands & fret wires */}
              <div
                className="pointer-events-none absolute inset-0 grid"
                style={{
                  gridTemplateColumns: fretGridTemplate,
                }}
              >
                {fretNumbers.map((fret) => {
                  const isInlayFret =
                    SINGLE_INLAY_FRETS.has(fret) ||
                    DOUBLE_INLAY_FRETS.has(fret);
                  const isInlayHighlight =
                    focusOverlay === "inlays" && isInlayFret;
                  return (
                    <div
                      key={`col-${fret}`}
                      className={`relative h-full border-r border-zinc-800/80 ${
                        isInlayHighlight
                          ? "bg-emerald-500/[0.08]"
                          : isInlayFret
                            ? "bg-zinc-900/45"
                            : "bg-transparent"
                      }`}
                    >
                      {/* Center pearl neck inlays */}
                      {display.showNeckInlays &&
                        SINGLE_INLAY_FRETS.has(fret) && (
                          <span
                            className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full shadow-sm ${
                              isInlayHighlight
                                ? "bg-emerald-300 ring-2 ring-emerald-400/40"
                                : "bg-zinc-200/80"
                            }`}
                            style={{ top: singleInlayTopPx }}
                          />
                        )}
                      {display.showNeckInlays &&
                        DOUBLE_INLAY_FRETS.has(fret) && (
                          <>
                            <span
                              className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full shadow-sm ${
                                isInlayHighlight
                                  ? "bg-emerald-300 ring-2 ring-emerald-400/40"
                                  : "bg-zinc-200/80"
                              }`}
                              style={{ top: doubleInlayTop1Px }}
                            />
                            <span
                              className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full shadow-sm ${
                                isInlayHighlight
                                  ? "bg-emerald-300 ring-2 ring-emerald-400/40"
                                  : "bg-zinc-200/80"
                              }`}
                              style={{ top: doubleInlayTop2Px }}
                            />
                          </>
                        )}
                    </div>
                  );
                })}
              </div>

              {/* One-Finger Drop A Power Chord Barre Frame (Strings 7–6–5) */}
              {dropBarreFret !== null &&
                dropBarreFret >= 1 &&
                dropBarreFret <= totalFrets &&
                (() => {
                  const colIdx = display.leftHanded
                    ? totalFrets - dropBarreFret
                    : dropBarreFret - 1;
                  const upperVisualIdx = tuning.stringCount - 3; // String 5 (index 2)
                  return (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute z-[1] rounded-xl border-2 border-amber-400/85 bg-amber-400/15 shadow-[0_0_20px_rgba(245,158,11,0.28)]"
                      style={{
                        left: `calc(${(colIdx / totalFrets) * 100}% + 4px)`,
                        width: `calc(${(1 / totalFrets) * 100}% - 8px)`,
                        top: upperVisualIdx * rowHeightPx + 3,
                        height: rowHeightPx * 3 - 6,
                      }}
                    >
                      <span className="absolute -top-5 left-1/2 -translate-x-1/2 rounded-full border border-amber-400/70 bg-zinc-950/95 px-2 py-0.5 font-mono text-[9px] font-bold text-amber-200 whitespace-nowrap shadow">
                        1-Finger Barre · {activeChord.symbol} (Fr {dropBarreFret})
                      </span>
                    </div>
                  );
                })()}

              {/* 1-, 2-, or 3-String Island Isolation highlight frame */}
              {model.island && (() => {
                const { startFret, endFret, lowerStringIdx, stringSpan } = model.island;
                const startGridFret = Math.max(1, startFret);
                const endGridFret = Math.min(totalFrets, endFret);
                const spanCols = Math.max(1, endGridFret - startGridFret + 1);
                const leftColIdx = display.leftHanded
                  ? totalFrets - endGridFret
                  : startGridFret - 1;
                const upperVisualIdx =
                  tuning.stringCount - 1 - (lowerStringIdx + stringSpan - 1);
                return (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute z-[1] rounded-xl border-2 border-teal-400/70 bg-teal-400/[0.07] shadow-[0_0_24px_rgba(45,212,191,0.14)]"
                    style={{
                      left: `${(leftColIdx / totalFrets) * 100}%`,
                      width: `${(spanCols / totalFrets) * 100}%`,
                      top: upperVisualIdx * rowHeightPx + 2,
                      height: rowHeightPx * stringSpan - 4,
                    }}
                  />
                );
              })()}

              {/* Chunked Position B-String Bump divider */}
              {chunkedPosition &&
                chunkedPosition.bBumpLowerStringIndices.map((lowerIdx) => {
                  // Boundary between lowerIdx (G string) and lowerIdx + 1 (B string)
                  const upperVisualIdx = tuning.stringCount - 1 - (lowerIdx + 1);
                  const yPx = (upperVisualIdx + 1) * rowHeightPx;
                  const anchorFretForBadge = Math.max(
                    1,
                    Math.min(totalFrets - 2, safeChunkAnchor + 1),
                  );
                  const anchorColIdx = display.leftHanded
                    ? totalFrets - anchorFretForBadge
                    : anchorFretForBadge - 1;
                  const badgeLeftPct = Math.max(
                    2,
                    Math.min(82, (anchorColIdx / totalFrets) * 100),
                  );
                  return (
                    <div
                      key={`b-bump-${lowerIdx}`}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 z-[3]"
                      style={{ top: yPx }}
                    >
                      <div className="w-full border-t border-dashed border-rose-400/75" />
                      <span
                        className="absolute -translate-y-1/2 rounded-full border border-rose-400/60 bg-zinc-950/95 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-rose-200 whitespace-nowrap shadow"
                        style={{ left: `${badgeLeftPct}%` }}
                      >
                        B-String Bump (+1 fret)
                      </span>
                    </div>
                  );
                })}

              {/* Root & Octave Pathfinder SVG geometric shortcuts */}
              {octaveSegments && (
                <svg
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-[1] h-full w-full overflow-visible"
                >
                  {octaveSegments.map((seg, idx) => {
                    // Skip nut-to-nut (0 -> 0) since nut column shows mirror link directly
                    if (seg.fromFret === 0 && seg.toFret === 0) {
                      return null;
                    }
                    const fretToXPct = (fret: number) => {
                      if (fret === 0) {
                        return display.leftHanded ? 100 : 0;
                      }
                      const colIdx = display.leftHanded
                        ? totalFrets - fret
                        : fret - 1;
                      return ((colIdx + 0.5) / totalFrets) * 100;
                    };
                    const strToYPx = (sIdx: number) =>
                      (tuning.stringCount - 1 - sIdx + 0.5) * rowHeightPx;

                    const x1Pct = fretToXPct(seg.fromFret);
                    const y1 = strToYPx(seg.fromStringIdx);
                    const x2Pct = fretToXPct(seg.toFret);
                    const y2 = strToYPx(seg.toStringIdx);
                    const midXPct = (x1Pct + x2Pct) / 2;
                    const midY = (y1 + y2) / 2;

                    const stroke =
                      seg.kind === "drop-mirror"
                        ? "#fbbf24"
                        : seg.kind === "b-bump"
                          ? "#38bdf8"
                          : "#34d399";

                    return (
                      <g key={`oct-${idx}`} opacity={0.82}>
                        <line
                          x1={`${x1Pct}%`}
                          y1={y1}
                          x2={`${x2Pct}%`}
                          y2={y2}
                          stroke={stroke}
                          strokeWidth={seg.kind === "drop-mirror" ? 2.2 : 1.7}
                          strokeDasharray={
                            seg.kind === "drop-mirror" ? "4 3" : "5 3"
                          }
                        />
                        <text
                          x={`${midXPct}%`}
                          y={midY - 3}
                          textAnchor="middle"
                          fill={stroke}
                          fontSize="9"
                          fontWeight="700"
                          fontFamily="ui-monospace, SFMono-Regular, monospace"
                        >
                          {seg.shortLabel}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              )}

              {/* Horizontal string lines */}
              <div className="pointer-events-none absolute inset-0 flex flex-col">
                {displayStrings.map((str) => (
                  <div
                    key={`line-${str.visualIdx}`}
                    className="flex items-center"
                    style={{ height: rowHeightPx }}
                  >
                    <div
                      className={`w-full transition-colors ${
                        str.isLinkedString ? "bg-amber-400/55" : "bg-zinc-700/75"
                      }`}
                      style={{
                        height: `${str.thicknessPx}px`,
                        opacity: str.isDimmedByIsland ? 0.25 : 1,
                      }}
                    />
                  </div>
                ))}
              </div>

              {/* Interactive Fret x String Note Grid */}
              <div className="relative z-[2] flex flex-col">
                {displayStrings.map((str) => (
                  <div
                    key={`row-${str.visualIdx}-${str.midi}`}
                    className="grid"
                    style={{
                      height: rowHeightPx,
                      gridTemplateColumns: fretGridTemplate,
                    }}
                  >
                    {fretNumbers.map((fret) => {
                      const cell = cells[str.visualIdx][fret];
                      const midi = cell.midi;
                      const hl = getCellHighlight(model, tuning, cell, transient);
                      const {
                        isRiffLead,
                        isRiffHarmony,
                        isExactGlowing,
                        isGlowing,
                        mirrorGlow,
                      } = hl;
                      const isInDropBarreCell = cell.isDropBarreCell;

                      // Inlay Dot Overlay or live chromatic Riff / Barre highlight on out-of-scale frets
                      if (!cell.inScale || !cell.style) {
                        const showInlaySkip = cell.showInlaySkip;
                        const showChromaticNode =
                          isRiffLead || isRiffHarmony || isInDropBarreCell;
                        return (
                          <button
                            key={`cell-${str.visualIdx}-${fret}`}
                            type="button"
                            data-fret-cell={`${str.stringIndex}:${fret}`}
                            onClick={() => playNote(str.stringIndex, fret, midi)}
                            onMouseEnter={() =>
                              setHoveredCell({
                                stringIndex: str.stringIndex,
                                fret,
                              })
                            }
                            onMouseLeave={() => setHoveredCell(null)}
                            aria-label={cell.ariaLabel}
                            className="group flex h-full w-full items-center justify-center focus:outline-none touch-manipulation"
                          >
                            {showChromaticNode ? (
                              <span
                                style={{
                                  width: markerSizePx,
                                  height: markerSizePx,
                                  borderColor: isRiffLead
                                    ? HIGHLIGHT_COLORS.riffLead.border
                                    : isRiffHarmony
                                      ? HIGHLIGHT_COLORS.riffHarmony.border
                                      : HIGHLIGHT_COLORS.barre.border,
                                  backgroundColor: isRiffLead
                                    ? HIGHLIGHT_COLORS.riffLead.fill
                                    : isRiffHarmony
                                      ? HIGHLIGHT_COLORS.riffHarmony.fill
                                      : HIGHLIGHT_COLORS.barre.fill,
                                  borderWidth: 2.5,
                                  color: "#ffffff",
                                }}
                                className={`inline-flex items-center justify-center border-solid text-[11px] font-bold leading-none transition-transform duration-150 ${
                                  isInDropBarreCell
                                    ? "rounded-[7px]"
                                    : "rounded-full"
                                } ${
                                  isRiffLead
                                    ? "ring-2 ring-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.85)] scale-110"
                                    : isRiffHarmony
                                      ? "ring-2 ring-fuchsia-300 shadow-[0_0_16px_rgba(232,121,249,0.85)] scale-110"
                                      : "ring-1 ring-amber-400/70"
                                }`}
                              >
                                {fret}
                              </span>
                            ) : showInlaySkip ? (
                              <span
                                title={`Skip fret ${fret} (${cell.noteName} — outside scale)`}
                                className={`inline-flex h-5 w-5 items-center justify-center rounded-full border border-zinc-800/90 bg-zinc-950/90 text-[10px] font-bold text-zinc-600 transition-all ${
                                  isExactGlowing
                                    ? "border-white text-white scale-125"
                                    : "group-hover:border-zinc-600 group-hover:text-zinc-400"
                                }`}
                              >
                                ×
                              </span>
                            ) : (
                              <span
                                className={`h-2.5 w-2.5 rounded-full transition-all ${
                                  isExactGlowing
                                    ? "bg-white ring-2 ring-white shadow-[0_0_14px_rgba(255,255,255,0.9)] scale-150"
                                    : mirrorGlow
                                      ? "bg-amber-400 ring-2 ring-amber-400/70 scale-125"
                                      : "bg-transparent group-hover:bg-zinc-600/50"
                                }`}
                              />
                            )}
                          </button>
                        );
                      }

                      const markerStyle = cell.style;
                      const shapeClass =
                        cell.shape === "square" ? "rounded-[7px]" : "rounded-full";
                      const colorTarget = cell.colorTarget;
                      const labelText =
                        isRiffLead || isRiffHarmony ? String(fret) : cell.label;

                      return (
                        <button
                          key={`cell-${str.visualIdx}-${fret}`}
                          type="button"
                          data-fret-cell={`${str.stringIndex}:${fret}`}
                          onClick={() => playNote(str.stringIndex, fret, midi)}
                          onMouseEnter={() =>
                            setHoveredCell({
                              stringIndex: str.stringIndex,
                              fret,
                            })
                          }
                          onMouseLeave={() => setHoveredCell(null)}
                          aria-label={cell.ariaLabel}
                          title={cell.title}
                          className="group flex h-full w-full items-center justify-center focus:outline-none touch-manipulation"
                        >
                          <span
                            style={{
                              width: markerSizePx,
                              height: markerSizePx,
                              borderColor: isRiffLead
                                ? HIGHLIGHT_COLORS.riffLead.border
                                : isRiffHarmony
                                  ? HIGHLIGHT_COLORS.riffHarmony.border
                                  : isGlowing
                                    ? HIGHLIGHT_COLORS.glow.border
                                    : mirrorGlow
                                      ? HIGHLIGHT_COLORS.mirror.border
                                      : markerStyle.borderColor,
                              backgroundColor: isRiffLead
                                ? HIGHLIGHT_COLORS.riffLead.fill
                                : isRiffHarmony
                                  ? HIGHLIGHT_COLORS.riffHarmony.fill
                                  : isGlowing
                                    ? HIGHLIGHT_COLORS.glow.fill
                                    : mirrorGlow
                                      ? HIGHLIGHT_COLORS.mirror.fill
                                      : markerStyle.backgroundColor,
                              borderWidth:
                                isRiffLead ||
                                isRiffHarmony ||
                                isGlowing ||
                                mirrorGlow
                                  ? 2.5
                                  : markerStyle.borderWidth,
                              color:
                                isRiffLead || isRiffHarmony || isGlowing
                                  ? "#ffffff"
                                  : mirrorGlow
                                    ? HIGHLIGHT_COLORS.mirror.text
                                    : markerStyle.textColor,
                              opacity:
                                isRiffLead ||
                                isRiffHarmony ||
                                isGlowing ||
                                mirrorGlow
                                  ? 1
                                  : markerStyle.opacity,
                            }}
                            className={`inline-flex items-center justify-center border-solid text-[11px] font-bold leading-none transition-transform duration-150 group-hover:scale-110 group-active:scale-95 ${shapeClass} ${
                              isRiffLead
                                ? "ring-2 ring-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.85)] scale-110"
                                : isRiffHarmony
                                  ? "ring-2 ring-fuchsia-300 shadow-[0_0_16px_rgba(232,121,249,0.85)] scale-110"
                                  : isGlowing
                                    ? "ring-2 ring-white/80 shadow-[0_0_16px_rgba(255,255,255,0.85)] scale-110"
                                    : mirrorGlow
                                      ? "ring-2 ring-amber-400/80 shadow-[0_0_14px_rgba(251,191,36,0.75)] scale-110"
                                      : colorTarget
                                        ? "ring-2 ring-rose-400/70 shadow-[0_0_12px_rgba(251,113,133,0.45)]"
                                        : ""
                            }`}
                          >
                            {labelText}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            {renderFretHeaderRow("bottom")}
          </div>
        </div>

        {display.leftHanded && nutColumn}
      </div>

      {showBall && <FretboardBall2D containerRef={sectionRef} scrollRef={scrollRef} />}
    </section>
  );
}
