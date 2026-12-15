import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Dices,
  Flame,
  Play,
  Sliders,
  Square,
  Volume2,
} from "lucide-react";
import type { PracticeGrooveStyle } from "../../types/practice";
import { usePractice } from "../../context/PracticeContext";
import { createAudioContext } from "../../utils/audioSynth";
import { unlockAudioContext } from "../../utils/iosAudioSession";
import { triggerHighGainNote } from "../../utils/metalAudioDsp";
import { METAL_GROOVES } from "../../utils/metalGrooves";
import { midiToFrequency } from "../../utils/tunings";
import {
  CREATIVE_CONSTRAINTS,
  REAL_RIFF_WARMUPS,
  pickRandomConstraint,
  type ConstraintActionKind,
  type CreativeConstraint,
  type RealRiffWarmup,
} from "../../utils/realRiffWarmups";

interface MetalDrillDeckProps {
  masterVolume: number;
  onLoadWarmupTempo: (payload: {
    bpm: number;
    groove: PracticeGrooveStyle;
    title: string;
  }) => void;
  onExecuteConstraint: (
    constraint: CreativeConstraint,
    action: ConstraintActionKind,
  ) => void;
}

export function MetalDrillDeck({
  masterVolume,
  onLoadWarmupTempo,
  onExecuteConstraint,
}: MetalDrillDeckProps) {
  const { trackFeatureUse } = usePractice();
  const [tab, setTab] = useState<"warmups" | "constraints">("warmups");
  const [selectedWarmupId, setSelectedWarmupId] = useState<string>(
    REAL_RIFF_WARMUPS[0].id,
  );
  const [playingWarmupId, setPlayingWarmupId] = useState<string | null>(null);
  const [activeConstraint, setActiveConstraint] = useState<CreativeConstraint>(
    CREATIVE_CONSTRAINTS[0],
  );

  const audioCtxRef = useRef<AudioContext | null>(null);
  const stopNodesRef = useRef<AudioScheduledSourceNode[]>([]);
  const endTimerRef = useRef<number | null>(null);

  const stopDemo = useCallback(() => {
    if (endTimerRef.current !== null) {
      window.clearTimeout(endTimerRef.current);
      endTimerRef.current = null;
    }
    stopNodesRef.current.forEach((n) => {
      try {
        n.stop();
      } catch {
        // ignore already stopped
      }
    });
    stopNodesRef.current = [];
    setPlayingWarmupId(null);
  }, []);

  useEffect(() => {
    return () => {
      stopDemo();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [stopDemo]);

  const handleTogglePlayWarmup = useCallback(
    (warmup: RealRiffWarmup) => {
      if (playingWarmupId === warmup.id) {
        stopDemo();
        return;
      }

      trackFeatureUse("practice.metal_warmups");
      stopDemo();
      if (!audioCtxRef.current) {
        audioCtxRef.current = createAudioContext();
      }
      const ctx = audioCtxRef.current
        ? unlockAudioContext(audioCtxRef.current)
        : null;
      if (!ctx) return;

      const outGain = ctx.createGain();
      outGain.gain.setValueAtTime(
        Math.max(0.15, Math.min(1, masterVolume)),
        ctx.currentTime,
      );
      outGain.connect(ctx.destination);

      const sixteenthSec = 60 / warmup.defaultBpm / 4;
      let cursor = ctx.currentTime + 0.04;
      const allNodes: AudioScheduledSourceNode[] = [];

      for (const note of warmup.demoNotes) {
        const dur = note.sixteenths * sixteenthSec;
        const nodes = triggerHighGainNote(ctx, outGain, midiToFrequency(note.midi), {
          time: cursor,
          duration: note.palmMute ? Math.min(0.16, dur * 0.78) : dur * 1.05,
          velocity: note.palmMute ? 0.78 : 0.88,
          palmMute: note.palmMute,
        });
        allNodes.push(...nodes);
        cursor += dur;
      }

      stopNodesRef.current = allNodes;
      setPlayingWarmupId(warmup.id);

      const totalMs = Math.max(250, (cursor - ctx.currentTime + 0.18) * 1000);
      endTimerRef.current = window.setTimeout(() => {
        stopNodesRef.current = [];
        setPlayingWarmupId(null);
        try {
          outGain.disconnect();
        } catch {
          // ignore
        }
      }, totalMs);
    },
    [masterVolume, playingWarmupId, stopDemo, trackFeatureUse],
  );

  const selectedWarmup =
    REAL_RIFF_WARMUPS.find((w) => w.id === selectedWarmupId) ??
    REAL_RIFF_WARMUPS[0];

  const getGrooveLabel = (g: PracticeGrooveStyle) =>
    g === "rock-pocket"
      ? "Rock Pocket"
      : (METAL_GROOVES.find((m) => m.id === g)?.shortLabel ?? "Metal");

  return (
    <section
      aria-label="Drop A Real-Riff Warm-Ups and Creative Constraints"
      className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-5 space-y-3.5"
    >
      {/* Header + Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Metal drill deck mode"
          className="inline-flex rounded-xl border border-zinc-800 bg-zinc-950 p-0.5"
        >
          <button
            id="btn-drill-tab-warmups"
            type="button"
            onClick={() => {
              setTab("warmups");
              trackFeatureUse("practice.metal_warmups");
            }}
            aria-pressed={tab === "warmups"}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
              tab === "warmups"
                ? "bg-amber-400/20 text-amber-200"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Flame className="h-3.5 w-3.5" aria-hidden="true" />
            Real-Riff Warm-Ups
          </button>
          <button
            id="btn-drill-tab-constraints"
            type="button"
            onClick={() => {
              setTab("constraints");
              trackFeatureUse("practice.metal_constraints");
            }}
            aria-pressed={tab === "constraints"}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
              tab === "constraints"
                ? "bg-teal-400/20 text-teal-200"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Dices className="h-3.5 w-3.5" aria-hidden="true" />
            Constraints
          </button>
        </div>
      </div>

      {tab === "warmups" ? (
        <div className="space-y-3">
          {/* Compact riff picker pills */}
          <div className="flex flex-wrap gap-1.5">
            {REAL_RIFF_WARMUPS.map((w) => {
              const active = w.id === selectedWarmup.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    stopDemo();
                    setSelectedWarmupId(w.id);
                    trackFeatureUse("practice.metal_warmups");
                  }}
                  aria-pressed={active}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors touch-manipulation ${
                    active
                      ? "border-amber-400/60 bg-amber-400/15 text-amber-200"
                      : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                  }`}
                >
                  {w.title}
                </button>
              );
            })}
          </div>

          {/* Selected Warm-Up Card */}
          <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/85 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-zinc-100">
                {selectedWarmup.title}
              </span>
              <span className="rounded-md bg-zinc-900 border border-zinc-800 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                {selectedWarmup.focusTag}
              </span>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              {selectedWarmup.description}
            </p>

            {/* Drop A TAB strip */}
            <div className="overflow-x-auto rounded-lg border border-zinc-800/80 bg-[#070709] px-3 py-2 font-mono text-[11px] leading-relaxed text-amber-200/95">
              {selectedWarmup.tabLines.map((line, i) => (
                <div key={i} className="whitespace-pre">
                  {line}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <span className="text-[11px] text-zinc-500">
                {selectedWarmup.defaultBpm} BPM ·{" "}
                {getGrooveLabel(selectedWarmup.groove)}
              </span>

              <div className="flex items-center gap-2">
                <button
                  id="btn-play-warmup-demo"
                  type="button"
                  onClick={() => handleTogglePlayWarmup(selectedWarmup)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors touch-manipulation ${
                    playingWarmupId === selectedWarmup.id
                      ? "border-amber-400/70 bg-amber-400/20 text-amber-200"
                      : "border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                  }`}
                >
                  {playingWarmupId === selectedWarmup.id ? (
                    <>
                      <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                      Stop
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Hear Lick
                    </>
                  )}
                </button>

                <button
                  id="btn-load-warmup-tempo"
                  type="button"
                  onClick={() => {
                    trackFeatureUse("practice.metal_warmups");
                    onLoadWarmupTempo({
                      bpm: selectedWarmup.defaultBpm,
                      groove: selectedWarmup.groove,
                      title: selectedWarmup.title,
                    });
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-amber-400 px-3 text-xs font-bold text-zinc-950 hover:bg-amber-300 active:scale-[0.98] transition-all touch-manipulation"
                >
                  <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                  Load Tempo
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Creative Constraint & Drum-Loop Roller */
        <div className="space-y-3">
          <div className="rounded-xl border border-teal-400/35 bg-teal-500/[0.06] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-md border border-teal-400/40 bg-teal-400/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-teal-200">
                {activeConstraint.category} · {activeConstraint.durationMinutes}m
              </span>
              <span className="font-mono text-[11px] text-zinc-400">
                {getGrooveLabel(activeConstraint.recommendedGroove)} ·{" "}
                {activeConstraint.recommendedBpm} BPM
              </span>
            </div>

            <h3 className="text-sm font-bold text-zinc-100">
              {activeConstraint.title}
            </h3>
            <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
              &ldquo;{activeConstraint.prompt}&rdquo;
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                id="btn-roll-constraint"
                type="button"
                onClick={() => {
                  trackFeatureUse("practice.metal_constraints");
                  setActiveConstraint((prev) => pickRandomConstraint(prev.id));
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 active:scale-95 transition-all touch-manipulation"
              >
                <Dices className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" />
                Roll New Constraint
              </button>

              <button
                id="btn-run-constraint"
                type="button"
                onClick={() => {
                  trackFeatureUse("practice.metal_constraints");
                  onExecuteConstraint(activeConstraint, activeConstraint.action);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-teal-400 px-3.5 text-xs font-bold text-zinc-950 hover:bg-teal-300 active:scale-[0.98] transition-all touch-manipulation"
              >
                {activeConstraint.action.type === "load-groove" ? (
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                ) : (
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {activeConstraint.actionLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
