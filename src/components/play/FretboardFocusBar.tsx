import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Flame,
  Grid2x2,
  Layers,
  Link2,
  Play,
  Sparkles,
  Square,
} from "lucide-react";
import type {
  ChordVoicing,
  DiatonicChord,
  FretboardDisplaySettings,
  FretboardFocusOverlay,
  FretboardViewMode,
  PitchClass,
  ScaleDefinition,
  TargetDegree,
  TuningConfig,
} from "../../types/scalePlayer";
import type {
  FretSequenceNote,
  HearingFretCell,
} from "../../hooks/useScalePlayerAudio";
import {
  DROP_A_CORE_BY_ID,
  computeChunkedPosition,
  computeInlayAlignmentSummaries,
  computeOctavePaths,
  getChunkChainStartStringIdx,
  getChunkedPositionAnchors,
  getChunkedPositionPlaybackNotes,
  getDropMirrorPair,
  getMaxChunkAnchorFret,
  getSingleStringFretMap,
} from "../../utils/dropAMetalTheory";
import { formatRootName } from "../../utils/musicTheory";
import { getSingleStringNotes } from "../../utils/fretboardModel";
import { midiToNoteName } from "../../utils/tunings";

interface FretboardFocusBarProps {
  rootPc: PitchClass;
  activeScale: ScaleDefinition;
  activeChord?: DiatonicChord | null;
  voicing: ChordVoicing;
  targetDegree: TargetDegree;
  fretboardView: FretboardViewMode;
  tuning: TuningConfig;
  display: FretboardDisplaySettings;
  isRiffLabOpen: boolean;
  isRiffPlaying: boolean;
  isSoloCoachOpen: boolean;
  isPlayingChunkNotes: boolean;
  hearingCell: HearingFretCell | null;
  onToggleRiffLab: () => void;
  onToggleSoloCoach: () => void;
  onTogglePlayChunkNotes: (notes: readonly FretSequenceNote[]) => void;
  onUpdateDisplay: (partial: Partial<FretboardDisplaySettings>) => void;
}

const FOCUS_MODES: readonly {
  id: FretboardFocusOverlay;
  label: string;
  shortLabel: string;
  icon: typeof Layers;
  title: string;
}[] = [
  {
    id: "none",
    label: "Full",
    shortLabel: "Full",
    icon: Layers,
    title: "Show full fretboard using Chord / Safe / All mode",
  },
  {
    id: "island",
    label: "Island",
    shortLabel: "Island",
    icon: Grid2x2,
    title: "Isolate 1 full string or 2–3 adjacent strings in a 5-fret window",
  },
  {
    id: "chunks",
    label: "3NPS Chunks",
    shortLabel: "Chunks",
    icon: Sparkles,
    title: "Color-code one-spot finger shapes & highlight the B-string bump",
  },
  {
    id: "inlays",
    label: "Inlay Dots",
    shortLabel: "Inlays",
    icon: Layers,
    title: "Align scale notes against physical neck inlay dots (3, 5, 7, 9, 12)",
  },
  {
    id: "octaves",
    label: "Octaves",
    shortLabel: "Octaves",
    icon: Compass,
    title: "Highlight all scale root anchors + geometric octave shortcuts",
  },
];

const QUICK_FRET_ANCHORS = [0, 3, 5, 7, 10, 12] as const;

export function FretboardFocusBar({
  rootPc,
  activeScale,
  activeChord = null,
  voicing,
  targetDegree,
  fretboardView,
  tuning,
  display,
  isRiffLabOpen,
  isRiffPlaying,
  isSoloCoachOpen,
  isPlayingChunkNotes,
  hearingCell,
  onToggleRiffLab,
  onToggleSoloCoach,
  onTogglePlayChunkNotes,
  onUpdateDisplay,
}: FretboardFocusBarProps) {
  const dropMirror = getDropMirrorPair(tuning);
  const coreMeta = DROP_A_CORE_BY_ID.get(activeScale.id);
  const rootName = formatRootName(rootPc, activeScale);
  const maxStartFret = Math.max(0, display.fretCount - 4);
  const safeIslandSpan = Math.min(
    tuning.stringCount,
    display.islandStringSpan === 1
      ? 1
      : display.islandStringSpan === 3
        ? 3
        : 2,
  );
  const safeIslandLower = Math.max(
    0,
    Math.min(tuning.stringCount - safeIslandSpan, display.islandLowerStringIdx),
  );
  const safeIslandStart = Math.max(
    0,
    Math.min(maxStartFret, display.islandStartFret),
  );
  const maxChunkAnchor = getMaxChunkAnchorFret(display.fretCount);
  const safeChunkAnchor = Math.max(
    0,
    Math.min(maxChunkAnchor, display.chunkAnchorFret),
  );

  // Adjacent 1-, 2-, or 3-string sets ordered low-to-high
  const stringSets = Array.from(
    { length: Math.max(1, tuning.stringCount - safeIslandSpan + 1) },
    (_, lowerIdx) => {
      const indices = Array.from(
        { length: safeIslandSpan },
        (__, offset) => lowerIdx + offset,
      );
      const guitarNums = indices.map((idx) => tuning.stringCount - idx);
      const noteNames = indices.map((idx) =>
        midiToNoteName(tuning.midiNotes[idx] ?? 40),
      );
      return {
        lowerIdx,
        label:
          safeIslandSpan === 1
            ? `${guitarNums[0]} ${noteNames[0]}`
            : guitarNums.join("–"),
        tooltip:
          safeIslandSpan === 1
            ? `String ${guitarNums[0]} (${noteNames[0]}) — full neck horizontal scale`
            : `Strings ${guitarNums.map((n, i) => `${n} (${noteNames[i]})`).join(", ")}`,
      };
    },
  );

  const singleStringRun =
    display.focusOverlay === "island" && safeIslandSpan === 1 && activeChord
      ? getSingleStringNotes({
          rootPc,
          activeScale,
          activeChord,
          tuning,
          voicing,
          targetDegree,
          fretboardView,
          display,
          stringIndex: safeIslandLower,
        })
      : null;

  const chunkAnchors =
    display.focusOverlay === "chunks"
      ? getChunkedPositionAnchors({
          rootPc,
          scale: activeScale,
          tuning,
          maxFrets: display.fretCount,
        })
      : [];

  const chunkSummary =
    display.focusOverlay === "chunks"
      ? computeChunkedPosition({
          rootPc,
          scale: activeScale,
          tuning,
          anchorFret: safeChunkAnchor,
          maxFrets: display.fretCount,
        })
      : null;

  const chunkStartChainIdx = getChunkChainStartStringIdx(tuning);
  const activeChunkAnchorFret =
    chunkSummary?.byString.get(chunkStartChainIdx)?.frets[0] ?? safeChunkAnchor;
  const activeChunkAnchorIdx = chunkAnchors.findIndex(
    (anchor) => anchor.fret === activeChunkAnchorFret,
  );
  const prevChunkAnchor =
    activeChunkAnchorIdx > 0
      ? chunkAnchors[activeChunkAnchorIdx - 1]
      : ([...chunkAnchors].reverse().find((a) => a.fret < activeChunkAnchorFret) ?? null);
  const nextChunkAnchor =
    activeChunkAnchorIdx >= 0 && activeChunkAnchorIdx < chunkAnchors.length - 1
      ? chunkAnchors[activeChunkAnchorIdx + 1]
      : (chunkAnchors.find((a) => a.fret > activeChunkAnchorFret) ?? null);

  const chunkPlaybackNotes = chunkSummary
    ? getChunkedPositionPlaybackNotes(chunkSummary, tuning, rootPc)
    : [];

  const activePlayingSignature =
    isPlayingChunkNotes && hearingCell && chunkSummary
      ? (chunkSummary.byString.get(hearingCell.stringIndex)?.signature ?? null)
      : null;

  const inlaySummaries =
    display.focusOverlay === "inlays"
      ? computeInlayAlignmentSummaries({
          rootPc,
          scale: activeScale,
          tuning,
        })
      : null;

  const octaveData =
    display.focusOverlay === "octaves"
      ? computeOctavePaths({
          rootPc,
          tuning,
          maxFrets: display.fretCount,
        })
      : null;

  return (
    <div className="space-y-2">
      {/* Primary compact strip: 5th-String Mirror + Anti-Overload Focus Modes */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-800/80 bg-zinc-900/60 px-2.5 py-2">
        {/* Left: 5th-String Mirror toggle + Core Scale fret strip hint */}
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            id="btn-mirror-fifth-string"
            type="button"
            disabled={!dropMirror}
            onClick={() =>
              onUpdateDisplay({ mirrorFifthString: !display.mirrorFifthString })
            }
            aria-pressed={Boolean(dropMirror && display.mirrorFifthString)}
            title={
              dropMirror
                ? `Mirror patterns between String ${dropMirror.lowerGuitarNumber} (Low ${dropMirror.noteName}) and String ${dropMirror.upperGuitarNumber} (${dropMirror.noteName})`
                : "Switch to a Drop tuning (like 7-str Drop A) to link octave mirror strings"
            }
            className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors touch-manipulation ${
              !dropMirror
                ? "cursor-not-allowed border-zinc-800/60 bg-zinc-950/40 text-zinc-600"
                : display.mirrorFifthString
                  ? "border-amber-400/70 bg-amber-400/15 text-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.14)]"
                  : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-amber-400/40 hover:text-amber-200"
            }`}
          >
            <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {dropMirror
                ? `${dropMirror.upperGuitarNumber}th Mirror (${dropMirror.lowerGuitarNumber}↔${dropMirror.upperGuitarNumber})`
                : "5th Mirror"}
            </span>
          </button>

          {/* Riff Lab & Solo Coach Sandbox Toggles */}
          <button
            id="btn-toggle-riff-lab"
            type="button"
            onClick={onToggleRiffLab}
            aria-pressed={isRiffLabOpen}
            title="Open Drop A Pedal-Point Riff Builder, Diatonic 3rd Harmonizer & 1-Finger Barres"
            className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors touch-manipulation ${
              isRiffLabOpen || isRiffPlaying
                ? "border-amber-400/75 bg-amber-500/20 text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.18)]"
                : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-amber-400/45 hover:text-amber-200"
            }`}
          >
            <Flame className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Riff Lab</span>
            {isRiffPlaying && (
              <span className="h-1.5 w-1.5 rounded-full bg-amber-300 animate-pulse" />
            )}
          </button>

          <button
            id="btn-toggle-solo-coach"
            type="button"
            onClick={onToggleSoloCoach}
            aria-pressed={isSoloCoachOpen}
            title="Open Color-Note Targeter & Solo Phrasing Prompts"
            className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors touch-manipulation ${
              isSoloCoachOpen || display.showColorTargets
                ? "border-rose-400/75 bg-rose-500/20 text-rose-100 shadow-[0_0_12px_rgba(251,113,133,0.18)]"
                : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-rose-400/45 hover:text-rose-200"
            }`}
          >
            <Crosshair className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Solo Coach</span>
          </button>

          {coreMeta && display.focusOverlay === "none" && !isRiffLabOpen && (
            <span className="hidden xl:inline-flex items-center gap-1.5 rounded-lg bg-zinc-950/80 border border-zinc-800/80 px-2.5 py-1 font-mono text-[11px] text-zinc-400">
              <span className="text-amber-300/90 font-sans font-medium">
                {rootName} string:
              </span>
              <span className="text-zinc-200">
                {getSingleStringFretMap(activeScale)}
              </span>
            </span>
          )}
        </div>

        {/* Right: Anti-Overload Focus Mode segmented bar */}
        <div
          role="group"
          aria-label="Anti-overload fretboard focus modes"
          className="flex flex-wrap items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950/90 p-0.5"
        >
          {FOCUS_MODES.map((m) => {
            const Icon = m.icon;
            const active = display.focusOverlay === m.id;
            return (
              <button
                key={m.id}
                id={`btn-focus-${m.id}`}
                type="button"
                title={m.title}
                aria-pressed={active}
                onClick={() => onUpdateDisplay({ focusOverlay: m.id })}
                className={`inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors touch-manipulation ${
                  active
                    ? m.id === "none"
                      ? "bg-zinc-800 text-zinc-100 shadow-sm"
                      : "bg-teal-400/20 text-teal-200 ring-1 ring-teal-400/50"
                    : "text-zinc-400 hover:text-zinc-100"
                }`}
              >
                {m.id !== "none" && (
                  <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">{m.label}</span>
                <span className="sm:hidden">{m.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Contextual sub-bar for 1-, 2-, or 3-String Island Isolation */}
      {display.focusOverlay === "island" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-400/30 bg-teal-500/[0.06] px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <div
              role="group"
              aria-label="Island string count"
              className="inline-flex items-center rounded-lg border border-zinc-800 bg-zinc-950 p-0.5 mr-1"
            >
              {([1, 2, 3] as const).map((span) => {
                const active = safeIslandSpan === span;
                return (
                  <button
                    key={span}
                    id={`btn-island-span-${span}`}
                    type="button"
                    aria-pressed={active}
                    title={
                      span === 1
                        ? "Isolate 1 string across the whole neck (horizontal scale & intervals)"
                        : span === 2
                          ? "Isolate 2 adjacent strings in a 5-fret window (legato & double-stops)"
                          : "Isolate 3 adjacent strings in a 5-fret window (triad string sets & 1-octave phrases)"
                    }
                    onClick={() =>
                      onUpdateDisplay({
                        islandStringSpan: span,
                        islandLowerStringIdx: Math.min(
                          Math.max(0, tuning.stringCount - span),
                          safeIslandLower,
                        ),
                      })
                    }
                    className={`h-6 rounded-md px-2 text-[11px] font-semibold transition-colors touch-manipulation ${
                      active
                        ? "bg-teal-400/25 text-teal-100 shadow-sm"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {span} str
                  </button>
                );
              })}
            </div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-300">
              {safeIslandSpan === 1 ? "String:" : "Strings:"}
            </span>
            {stringSets.map((set) => {
              const active = set.lowerIdx === safeIslandLower;
              return (
                <button
                  key={set.lowerIdx}
                  type="button"
                  title={set.tooltip}
                  aria-pressed={active}
                  onClick={() =>
                    onUpdateDisplay({ islandLowerStringIdx: set.lowerIdx })
                  }
                  className={`h-7 rounded-lg border px-2 font-mono text-[11px] font-semibold transition-colors touch-manipulation ${
                    active
                      ? "border-teal-400/70 bg-teal-400/20 text-teal-100"
                      : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                  }`}
                >
                  {set.label}
                </button>
              );
            })}
          </div>

          {safeIslandSpan === 1 ? (
            <div className="flex flex-wrap items-center gap-2">
              {singleStringRun && singleStringRun.frets.length > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950/80 px-2 py-1 font-mono text-[11px] text-teal-200 tabular-nums">
                  <span className="font-sans text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Frets:
                  </span>
                  <span>{singleStringRun.frets.join(" · ")}</span>
                </span>
              )}
              {singleStringRun && (
                <button
                  id="btn-play-single-string"
                  type="button"
                  disabled={singleStringRun.playbackNotes.length === 0}
                  onClick={() =>
                    onTogglePlayChunkNotes(singleStringRun.playbackNotes)
                  }
                  aria-pressed={isPlayingChunkNotes}
                  title={
                    isPlayingChunkNotes
                      ? "Stop single-string playback"
                      : "Play the highlighted notes up and down this string"
                  }
                  className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors touch-manipulation disabled:opacity-40 ${
                    isPlayingChunkNotes
                      ? "border-teal-400/80 bg-teal-400/25 text-teal-100 shadow-[0_0_12px_rgba(45,212,191,0.22)]"
                      : "border-teal-400/50 bg-zinc-950 text-teal-200 hover:bg-teal-400/15"
                  }`}
                >
                  {isPlayingChunkNotes ? (
                    <>
                      <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                      <span>Stop</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                      <span>Play</span>
                    </>
                  )}
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                5-Fret Window:
              </span>
              <button
                type="button"
                aria-label={`Slide ${safeIslandSpan}-string island down 1 fret`}
                disabled={safeIslandStart <= 0}
                onClick={() =>
                  onUpdateDisplay({
                    islandStartFret: Math.max(0, safeIslandStart - 1),
                  })
                }
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 disabled:opacity-35"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span className="min-w-[4.5rem] text-center font-mono text-xs font-bold text-teal-200 tabular-nums">
                Frets {safeIslandStart}–{safeIslandStart + 4}
              </span>
              <button
                type="button"
                aria-label={`Slide ${safeIslandSpan}-string island up 1 fret`}
                disabled={safeIslandStart >= maxStartFret}
                onClick={() =>
                  onUpdateDisplay({
                    islandStartFret: Math.min(maxStartFret, safeIslandStart + 1),
                  })
                }
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 disabled:opacity-35"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <div className="hidden md:flex items-center gap-1 pl-1">
                {QUICK_FRET_ANCHORS.filter((f) => f <= maxStartFret).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => onUpdateDisplay({ islandStartFret: f })}
                    className={`h-6 rounded-md px-1.5 font-mono text-[10px] font-semibold ${
                      safeIslandStart === f
                        ? "bg-teal-400/25 text-teal-200"
                        : "bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Contextual sub-bar for Chunked 3NPS Position Grouping */}
      {display.focusOverlay === "chunks" && chunkSummary && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-amber-500/[0.06] px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              Position:
            </span>
            <button
              type="button"
              aria-label="Previous 3NPS position"
              disabled={!prevChunkAnchor}
              onClick={() =>
                prevChunkAnchor &&
                onUpdateDisplay({ chunkAnchorFret: prevChunkAnchor.fret })
              }
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 disabled:opacity-35 touch-manipulation"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            {chunkAnchors.map((anchor) => {
              const active = activeChunkAnchorFret === anchor.fret;
              return (
                <button
                  key={anchor.fret}
                  type="button"
                  onClick={() => onUpdateDisplay({ chunkAnchorFret: anchor.fret })}
                  aria-pressed={active}
                  title={`Pos ${anchor.positionIndex} · Fret ${anchor.fret === 0 ? "0 (Open)" : anchor.fret} — ${anchor.noteName} (${anchor.isRoot ? "Root" : `deg ${anchor.degreeLabel}`})`}
                  className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 font-mono text-[11px] font-semibold transition-colors touch-manipulation ${
                    active
                      ? "border-amber-400/70 bg-amber-400/20 text-amber-100"
                      : anchor.isRoot
                        ? "border-amber-500/35 bg-zinc-950 text-amber-200/90 hover:border-amber-400/60 hover:text-amber-100"
                        : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                  }`}
                >
                  <span>{anchor.fret === 0 ? "Open" : anchor.fret}</span>
                  {anchor.isRoot && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-amber-400"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
            <button
              type="button"
              aria-label="Next 3NPS position"
              disabled={!nextChunkAnchor}
              onClick={() =>
                nextChunkAnchor &&
                onUpdateDisplay({ chunkAnchorFret: nextChunkAnchor.fret })
              }
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 disabled:opacity-35 touch-manipulation"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              id="btn-play-chunk-notes"
              type="button"
              disabled={chunkPlaybackNotes.length === 0}
              onClick={() => onTogglePlayChunkNotes(chunkPlaybackNotes)}
              aria-pressed={isPlayingChunkNotes}
              aria-label={
                isPlayingChunkNotes
                  ? "Stop playing highlighted position notes"
                  : "Play highlighted position notes"
              }
              title={
                isPlayingChunkNotes
                  ? "Stop playing highlighted notes"
                  : `Play highlighted ${activeChunkAnchorFret === 0 ? "Open" : `Fret ${activeChunkAnchorFret}`} notes low to high`
              }
              className={`ml-1 inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors touch-manipulation disabled:opacity-40 ${
                isPlayingChunkNotes
                  ? "border-amber-300 bg-amber-400 text-zinc-950 shadow-[0_0_12px_rgba(251,191,36,0.45)]"
                  : "border-amber-400/60 bg-amber-400/15 text-amber-100 hover:border-amber-300 hover:bg-amber-400/25"
              }`}
            >
              {isPlayingChunkNotes ? (
                <Square
                  className="h-3 w-3 fill-current shrink-0"
                  aria-hidden="true"
                />
              ) : (
                <Play
                  className="h-3 w-3 fill-current shrink-0"
                  aria-hidden="true"
                />
              )}
              <span>{isPlayingChunkNotes ? "Stop" : "Play"}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {chunkSummary.legend.map((group) => {
              const isGroupPlaying = activePlayingSignature === group.signature;
              return (
                <span
                  key={group.signature}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium transition-all ${group.style.badgeClass} ${
                    isGroupPlaying
                      ? "ring-1 ring-white/80 brightness-125 shadow-[0_0_10px_rgba(255,255,255,0.22)]"
                      : ""
                  }`}
                >
                  <span className="font-mono font-bold">
                    Str {group.guitarNumbers.join("·")}
                  </span>
                  <span className="opacity-80">
                    {group.exampleFrets} ({group.style.fingerLabel})
                  </span>
                </span>
              );
            })}
            {chunkSummary.bBumpLowerStringIndices.length > 0 && (
              <span className="inline-flex items-center rounded-lg border border-rose-400/40 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-200">
                B-string bump (+1 fret)
              </span>
            )}
          </div>
        </div>
      )}

      {/* Contextual sub-bar for Inlay Dot Alignment Overlay */}
      {display.focusOverlay === "inlays" && inlaySummaries && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/[0.06] px-3 py-2 text-xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
            Inlay Landmarks (3·5·7·9·12):
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {inlaySummaries.map((row) => (
              <div
                key={row.guitarNumber}
                className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950/90 px-2.5 py-1 text-[11px]"
              >
                <span className="font-semibold text-zinc-200">
                  Str {row.guitarNumber} ({row.openNoteName}):
                </span>
                <span className="font-mono text-emerald-300">
                  ✓ {row.hitFrets.map((h) => h.fret).join(", ") || "—"}
                </span>
                {row.skipFrets.length > 0 && (
                  <span className="font-mono text-zinc-500">
                    · skip {row.skipFrets.map((s) => s.fret).join(", ")}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Contextual sub-bar for Root & Octave Pathfinder */}
      {display.focusOverlay === "octaves" && octaveData && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-400/30 bg-sky-500/[0.06] px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
              {rootName} Anchors:
            </span>
            {tuning.midiNotes.map((_, sIdx) => {
              const gNum = tuning.stringCount - sIdx;
              const frets = octaveData.anchorsByString.get(sIdx) ?? [];
              return (
                <span
                  key={sIdx}
                  className="rounded-md border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
                >
                  <span className="text-zinc-500">{gNum}:</span>{" "}
                  <span className="text-emerald-300 font-semibold">
                    {frets.join("/") || "—"}
                  </span>
                </span>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
            {dropMirror && (
              <span className="rounded-md border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 text-amber-200">
                +2 str, +0 fr (Drop)
              </span>
            )}
            <span className="rounded-md border border-emerald-400/40 bg-emerald-400/15 px-1.5 py-0.5 text-emerald-200">
              +2 str, +2 fr
            </span>
            <span className="rounded-md border border-sky-400/40 bg-sky-400/15 px-1.5 py-0.5 text-sky-200">
              +2 str, +3 fr (B-bump)
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
