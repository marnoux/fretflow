import { useMemo } from "react";
import type {
  ChordVoicing,
  DegreeReferenceMode,
  DiatonicChord,
  FretboardDisplaySettings,
  FretboardViewMode,
  PitchClass,
  ScaleDefinition,
  ScaleDegree,
  TargetDegree,
} from "../../types/scalePlayer";
import {
  ALL_SCALE_DEGREES,
  buildScaleDegreeLegend,
} from "../../utils/fretboardModel";
import { formatRootName } from "../../utils/musicTheory";

interface DegreeFilterBarProps {
  rootPc: PitchClass;
  activeScale: ScaleDefinition;
  activeChord: DiatonicChord;
  voicing: ChordVoicing;
  targetDegree: TargetDegree;
  fretboardView: FretboardViewMode;
  display: FretboardDisplaySettings;
  onSelectFilter: (
    nextView: FretboardViewMode,
    nextVisibleDegrees: ScaleDegree[] | null,
  ) => void;
  onSelectDegreeReference: (mode: DegreeReferenceMode) => void;
}

export function DegreeFilterBar({
  rootPc,
  activeScale,
  activeChord,
  voicing,
  targetDegree,
  fretboardView,
  display,
  onSelectFilter,
  onSelectDegreeReference,
}: DegreeFilterBarProps) {
  const legend = useMemo(
    () =>
      buildScaleDegreeLegend({
        rootPc,
        activeScale,
        activeChord,
        voicing,
        targetDegree,
        fretboardView,
        display,
      }),
    [
      activeChord,
      activeScale,
      display,
      fretboardView,
      rootPc,
      targetDegree,
      voicing,
    ],
  );

  const chordToneDegrees = useMemo(
    () => legend.items.filter((i) => i.isChordTone).map((i) => i.degree),
    [legend.items],
  );

  const handleToggleDegree = (degree: ScaleDegree) => {
    const currentVisible = legend.items
      .filter((i) => i.isVisible)
      .map((i) => i.degree);
    const isCurrentlyVisible = currentVisible.includes(degree);

    let next: ScaleDegree[];
    if (isCurrentlyVisible) {
      next = currentVisible.filter((d) => d !== degree);
      if (next.length === 0) {
        // Never leave the fretboard empty — clicking the last active degree restores All
        onSelectFilter("all", null);
        return;
      }
    } else {
      next = ALL_SCALE_DEGREES.filter(
        (d) => currentVisible.includes(d) || d === degree,
      );
    }

    const matchesAll =
      next.length === legend.presentDegrees.length &&
      legend.presentDegrees.every((d) => next.includes(d));
    if (matchesAll) {
      onSelectFilter("all", null);
      return;
    }

    const matchesChord =
      chordToneDegrees.length > 0 &&
      next.length === chordToneDegrees.length &&
      chordToneDegrees.every((d) => next.includes(d));
    if (matchesChord) {
      onSelectFilter("chord", null);
      return;
    }

    onSelectFilter("all", next);
  };

  const handleSelectTriad = () => {
    if (voicing === "triad") {
      onSelectFilter("chord", null);
      return;
    }
    const triadFromChord = legend.items
      .filter((i) => i.isTriadTone)
      .map((i) => i.degree);
    if (triadFromChord.length > 0) {
      onSelectFilter("all", triadFromChord);
      return;
    }
    const presentSet = new Set(legend.presentDegrees);
    const triadDegrees = (["1", "3", "5"] as ScaleDegree[]).filter((d) =>
      presentSet.has(d),
    );
    onSelectFilter("all", triadDegrees.length > 0 ? triadDegrees : ["1", "3", "5"]);
  };

  const visibleCount = legend.items.filter((i) => i.isVisible).length;
  const totalCount = legend.items.length;
  const degreeRef = display.degreeReference;
  const scaleRootName = formatRootName(rootPc, activeScale);

  return (
    <div
      role="region"
      aria-label="Scale degree colour legend and filter"
      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-800/80 bg-zinc-900/50 px-2.5 py-1.5"
    >
      {/* Left: Key / Chord reference toggle + clickable 7-degree legend chips */}
      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
        <div
          role="group"
          aria-label="Degree reference"
          className="inline-flex items-center gap-0.5 rounded-xl border border-zinc-800 bg-zinc-950/90 p-0.5 shrink-0"
        >
          <button
            id="btn-degree-ref-scale"
            type="button"
            onClick={() => onSelectDegreeReference("scale")}
            aria-pressed={degreeRef === "scale"}
            title={`Number & colour degrees from the scale root (${scaleRootName} ${activeScale.shortName}) — stays steady as chords change`}
            className={`inline-flex h-6 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors touch-manipulation ${
              degreeRef === "scale"
                ? "bg-zinc-700/90 text-zinc-100 shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <span>Key</span>
            {degreeRef === "scale" && (
              <span className="font-mono text-emerald-300">{scaleRootName}</span>
            )}
          </button>
          <button
            id="btn-degree-ref-chord"
            type="button"
            onClick={() => onSelectDegreeReference("chord")}
            aria-pressed={degreeRef === "chord"}
            title={`Number & colour degrees relative to the active chord (${activeChord.symbol}) — updates as chords change`}
            className={`inline-flex h-6 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors touch-manipulation ${
              degreeRef === "chord"
                ? "bg-amber-400/20 text-amber-100 ring-1 ring-amber-400/50 shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <span>Chord</span>
            {degreeRef === "chord" && (
              <span className="font-mono text-amber-300">
                {activeChord.symbol}
              </span>
            )}
          </button>
        </div>

        <span
          aria-hidden="true"
          className="hidden sm:inline-block h-4 w-px bg-zinc-800 mx-0.5 shrink-0"
        />

        {legend.items.map((item) => {
          const visible = item.isVisible;
          const shapeClass = item.isChordTone
            ? "rounded-[3px]"
            : "rounded-full";
          const contextLabel =
            degreeRef === "chord" && activeChord.rootPc !== rootPc
              ? `${item.degreeLabel} over ${activeChord.symbol}`
              : item.degreeLabel;
          const chipTitle = visible
            ? item.isAvoid
              ? `${contextLabel} (${item.noteName}) — avoid over ${activeChord.symbol}; click to hide`
              : `${contextLabel} (${item.noteName})${item.isChordTone ? ` · ${activeChord.symbol} chord tone` : ""} — click to hide`
            : `${contextLabel} (${item.noteName}) — hidden; click to show`;

          return (
            <button
              key={item.degree}
              id={`btn-degree-filter-${item.degree}`}
              type="button"
              onClick={() => handleToggleDegree(item.degree)}
              aria-pressed={visible}
              title={chipTitle}
              style={
                visible
                  ? {
                      borderColor: item.borderColor,
                      backgroundColor: item.fillColor,
                      color: item.textColor,
                      opacity: item.isAvoid ? 0.65 : 1,
                    }
                  : undefined
              }
              className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 text-[11px] font-semibold transition-all touch-manipulation ${
                visible
                  ? "hover:brightness-110"
                  : "border-zinc-800/80 bg-zinc-950/60 text-zinc-500 hover:border-zinc-700 hover:text-zinc-300"
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-2.5 w-2.5 shrink-0 ${shapeClass}`}
                style={
                  visible
                    ? item.isChordTone
                      ? { backgroundColor: item.borderColor }
                      : {
                          borderColor: item.borderColor,
                          borderWidth: 1.75,
                          borderStyle: "solid",
                        }
                    : {
                        borderColor: item.accentColor,
                        borderWidth: 1.5,
                        borderStyle: "solid",
                        opacity: 0.4,
                      }
                }
              />
              <span className="font-mono leading-none">{item.degreeLabel}</span>
              <span className="opacity-80 leading-none">{item.noteName}</span>
            </button>
          );
        })}

        {visibleCount < totalCount && (
          <span className="hidden sm:inline-block pl-1 font-mono text-[10px] text-zinc-500 tabular-nums">
            {visibleCount}/{totalCount}
          </span>
        )}
      </div>

      {/* Right: One-tap filter presets */}
      <div
        role="group"
        aria-label="Degree filter presets"
        className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950/90 p-0.5"
      >
        <button
          id="btn-degree-preset-triad"
          type="button"
          onClick={handleSelectTriad}
          aria-pressed={legend.isTriadPresetActive}
          title={`Show only ${activeChord.symbol} triad tones`}
          className={`inline-flex h-6 items-center rounded-lg px-2 text-[11px] font-semibold transition-colors touch-manipulation ${
            legend.isTriadPresetActive
              ? "bg-zinc-700/90 text-zinc-100 shadow-sm"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Triad
        </button>
        <button
          id="btn-degree-preset-pent"
          type="button"
          onClick={() => onSelectFilter("pentatonic", null)}
          aria-pressed={legend.isPentatonicPresetActive}
          title={
            degreeRef === "chord"
              ? `Show chord-relative 5-note pentatonic over ${activeChord.symbol} (major 1-2-3-5-6 or minor 1-♭3-4-5-♭7)`
              : `Show ${scaleRootName} ${activeScale.shortName} pentatonic (major 1-2-3-5-6 or minor 1-♭3-4-5-♭7)`
          }
          className={`inline-flex h-6 items-center rounded-lg px-2 text-[11px] font-semibold transition-colors touch-manipulation ${
            legend.isPentatonicPresetActive
              ? "bg-zinc-700/90 text-zinc-100 shadow-sm"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Pent
        </button>
        <button
          id="btn-degree-preset-safe"
          type="button"
          onClick={() => onSelectFilter("safe", null)}
          aria-pressed={legend.isSafePresetActive}
          title="Highlight chord & safe passing tones, dimming avoid notes"
          className={`inline-flex h-6 items-center rounded-lg px-2 text-[11px] font-semibold transition-colors touch-manipulation ${
            legend.isSafePresetActive
              ? "bg-zinc-700/90 text-zinc-100 shadow-sm"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Safe
        </button>
        <button
          id="btn-degree-preset-all"
          type="button"
          onClick={() => onSelectFilter("all", null)}
          aria-pressed={legend.isAllPresetActive}
          title="Show all scale degrees across the whole neck"
          className={`inline-flex h-6 items-center rounded-lg px-2 text-[11px] font-semibold transition-colors touch-manipulation ${
            legend.isAllPresetActive
              ? "bg-zinc-700/90 text-zinc-100 shadow-sm"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          All
        </button>
      </div>
    </div>
  );
}
