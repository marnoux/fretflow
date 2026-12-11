import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, Lock, Minus, Play, Plus, Square, Unlock } from "lucide-react";
import { useFretboardModel, type FretboardProps } from "./Fretboard";
import {
  buildPositionRun,
  type FretCellRef,
  type PositionRunNote,
} from "../../utils/fretboardModel";
import { FretboardScene } from "./fretboard3d/FretboardScene";
import { noteTimeline, timelineNow } from "../../utils/noteTimeline";

/** A tapped note's ball lands this long after the tap: a quick visible hop */
const TAP_HOP_SEC = 0.08;

export interface Fretboard3DProps extends FretboardProps {
  /** Camera elevation above the fretboard, in degrees */
  tiltDeg: number;
  /** Called when WebGL is unavailable so the parent can fall back to 2D */
  onUnsupported?: () => void;
  /** True while an exact-note run (position run, 3NPS chunk) is playing */
  isPlayingSequence?: boolean;
  /** Play (or stop) the notes of the position in focus, low string to high */
  onPlayPositionRun?: (notes: readonly PositionRunNote[]) => void;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true,
  );
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/**
 * 3D "player's view" fretboard: the neck as you see it looking down at your own
 * guitar. Renders the same note model as the 2D board.
 */
export default function Fretboard3D(props: Fretboard3DProps) {
  const {
    tuning,
    display,
    neckLocked,
    hearingMidi,
    hearingCell = null,
    flashedMidi,
    activeRiffHighlight = null,
    tiltDeg,
    onToggleNeckLock,
    onPlayFretNote,
    onUnsupported,
    isPlayingSequence = false,
    onPlayPositionRun,
  } = props;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<FretboardScene | null>(null);
  const [failed, setFailed] = useState(false);
  const [hoveredCell, setHoveredCell] = useState<FretCellRef | null>(null);
  const [isManualView, setIsManualView] = useState(false);
  const reducedMotion = usePrefersReducedMotion();

  const model = useFretboardModel(props);

  // Latest callbacks for the imperative scene
  const tuningRef = useRef(tuning);
  tuningRef.current = tuning;
  const playRef = useRef(onPlayFretNote);
  playRef.current = onPlayFretNote;
  const unsupportedRef = useRef(onUnsupported);
  unsupportedRef.current = onUnsupported;

  /** Play a note from a tap or the keyboard; the ball makes a quick hop to it */
  const playCell = useCallback((cell: FretCellRef) => {
    const open = tuningRef.current.midiNotes[cell.stringIndex];
    if (typeof open !== "number") return;
    const midi = open + cell.fret;
    playRef.current(midi);
    noteTimeline.publish("tap", [
      {
        stringIndex: cell.stringIndex,
        fret: cell.fret,
        midi,
        time: timelineNow() + TAP_HOP_SEC,
      },
    ]);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let scene: FretboardScene;
    try {
      scene = new FretboardScene(el, {
        onTapCell: playCell,
        onHoverCell: setHoveredCell,
        onManualViewChange: setIsManualView,
      }, noteTimeline);
    } catch {
      setFailed(true);
      unsupportedRef.current?.();
      return;
    }
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, [playCell]);

  useEffect(() => {
    sceneRef.current?.setBoard(model, tuning, display);
  }, [display, model, tuning]);

  useEffect(() => {
    sceneRef.current?.setView({ tiltDeg, neckLocked, reducedMotion });
  }, [neckLocked, reducedMotion, tiltDeg]);

  const transient = useMemo(
    () => ({
      hearingMidi,
      hearingCell,
      flashedMidi,
      activeRiffHighlight,
      hoveredCell,
    }),
    [activeRiffHighlight, flashedMidi, hearingCell, hearingMidi, hoveredCell],
  );

  useEffect(() => {
    sceneRef.current?.setTransient(transient);
  }, [transient]);

  const positionRun = useMemo(() => buildPositionRun(model), [model]);

  // Tooltip for the note under the pointer (the 2D board's per-note titles)
  const hoveredTitle = useMemo(() => {
    if (!hoveredCell) return undefined;
    for (const row of model.cells) {
      const cell = row[hoveredCell.fret];
      if (cell && cell.stringIndex === hoveredCell.stringIndex) return cell.title;
    }
    return undefined;
  }, [hoveredCell, model]);

  const controlBtn =
    "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900/85 text-zinc-400 backdrop-blur transition-colors hover:border-zinc-700 hover:text-zinc-100 touch-manipulation";

  return (
    <section
      aria-label="Interactive Guitar Fretboard, 3D player's view"
      className="relative overflow-hidden rounded-2xl border border-zinc-800/90 bg-[#070709]"
    >
      <div
        ref={containerRef}
        title={hoveredTitle}
        className="relative w-full aspect-[1.3/1] sm:aspect-[2.35/1]"
        style={{ minHeight: 260, maxHeight: 480 }}
      />

      {/* Every note as a real button for keyboard and screen-reader users: they
          stay invisible and the 3D board draws a ring on the focused note */}
      {!failed && (
        <div role="group" aria-label="Fretboard notes" className="sr-only">
          {model.cells.map((row) =>
            row.map((cell) => (
              <button
                key={`kb-${cell.stringIndex}-${cell.fret}`}
                type="button"
                aria-label={cell.ariaLabel}
                onClick={() => playCell(cell)}
                onFocus={() => sceneRef.current?.setFocusCell(cell)}
                onBlur={() => sceneRef.current?.setFocusCell(null)}
              />
            )),
          )}
        </div>
      )}

      {failed && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-zinc-400">
          3D view isn't available on this device. Switch back to 2D to keep playing.
        </div>
      )}

      {!failed && (
        <>
          <div className="pointer-events-none absolute left-2 top-2 flex gap-1.5">
            <button
              id="btn-neck-lock"
              type="button"
              onClick={onToggleNeckLock}
              aria-label={neckLocked ? "Unlock the neck" : "Lock the neck"}
              aria-pressed={neckLocked}
              title={
                neckLocked
                  ? "Neck locked — chord changes keep your view (L)"
                  : "Lock the neck to stop the view following chord changes (L)"
              }
              className={`pointer-events-auto ${controlBtn} ${
                neckLocked ? "!border-amber-400/60 !bg-amber-400/15 !text-amber-300" : ""
              }`}
            >
              {neckLocked ? (
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="pointer-events-none absolute right-2 top-2 flex gap-1.5">
            {isManualView && (
              <button
                type="button"
                onClick={() => sceneRef.current?.recenter(false)}
                aria-label="Recenter on the active position"
                title="Recenter on the active position"
                className={`pointer-events-auto ${controlBtn}`}
              >
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => sceneRef.current?.zoomBy(1 / 1.2)}
              aria-label="Zoom out"
              title="Zoom out (pinch or ctrl + scroll)"
              className={`pointer-events-auto ${controlBtn}`}
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => sceneRef.current?.zoomBy(1.2)}
              aria-label="Zoom in"
              title="Zoom in (pinch or ctrl + scroll)"
              className={`pointer-events-auto ${controlBtn}`}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {onPlayPositionRun && (isPlayingSequence || positionRun.length > 1) && (
            <div className="pointer-events-none absolute bottom-2 right-2">
              <button
                id="btn-run-position"
                type="button"
                onClick={() => onPlayPositionRun(positionRun)}
                aria-pressed={isPlayingSequence}
                title={
                  isPlayingSequence
                    ? "Stop the run"
                    : "Play this position note by note, low string to high and back, and follow the ball"
                }
                className={`pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold backdrop-blur transition-colors touch-manipulation ${
                  isPlayingSequence
                    ? "border-amber-400/60 bg-amber-400/15 text-amber-200"
                    : "border-zinc-800 bg-zinc-900/85 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
                }`}
              >
                {isPlayingSequence ? (
                  <Square className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Play className="h-3 w-3" aria-hidden="true" />
                )}
                {isPlayingSequence ? "Stop" : "Run the position"}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
