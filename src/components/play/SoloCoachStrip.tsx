import { useEffect, useMemo, useState } from "react";
import {
  Crosshair,
  Dices,
  Sparkles,
  Volume2,
  Wind,
  X,
} from "lucide-react";
import type {
  FretboardDisplaySettings,
  PitchClass,
  ScaleDefinition,
  TuningConfig,
} from "../../types/scalePlayer";
import {
  SOLO_PHRASE_PROMPTS,
  getScaleColorTargets,
  type ScaleColorTarget,
} from "../../utils/dropAMetalTheory";

interface SoloCoachStripProps {
  rootPc: PitchClass;
  activeScale: ScaleDefinition;
  tuning: TuningConfig;
  display: FretboardDisplaySettings;
  bpm: number;
  isBackingPlaying: boolean;
  onUpdateDisplay: (partial: Partial<FretboardDisplaySettings>) => void;
  onHearColorResolution: (tensionMidi: number, resolveMidi: number) => void;
  onClose: () => void;
}

export function SoloCoachStrip({
  rootPc,
  activeScale,
  tuning,
  display,
  bpm,
  isBackingPlaying,
  onUpdateDisplay,
  onHearColorResolution,
  onClose,
}: SoloCoachStripProps) {
  const [promptIndex, setPromptIndex] = useState<number>(0);
  const [breathCoachEnabled, setBreathCoachEnabled] = useState<boolean>(false);
  const [breathPhase, setBreathPhase] = useState<"phrase" | "rest">("phrase");

  const colorTargets = useMemo(
    () => getScaleColorTargets(rootPc, activeScale),
    [activeScale, rootPc],
  );

  const activePrompt =
    SOLO_PHRASE_PROMPTS[promptIndex % SOLO_PHRASE_PROMPTS.length] ??
    SOLO_PHRASE_PROMPTS[0];

  // Optional phrasing space cue: alternates 2-bar "Play Phrase" -> 0.65s "Breathe / Mute Rest"
  useEffect(() => {
    if (!breathCoachEnabled) {
      setBreathPhase("phrase");
      return;
    }
    const safeBpm = Math.max(60, Math.min(220, bpm));
    // Play window ~6 beats, mandatory rest window ~650ms (0.5s+ breathing gap)
    const phraseMs = isBackingPlaying
      ? Math.max(1800, Math.round((60000 / safeBpm) * 5))
      : 3200;
    const restMs = 750;

    let timerId = 0;
    let current: "phrase" | "rest" = "phrase";
    setBreathPhase("phrase");

    const scheduleNext = () => {
      timerId = window.setTimeout(
        () => {
          current = current === "phrase" ? "rest" : "phrase";
          setBreathPhase(current);
          scheduleNext();
        },
        current === "phrase" ? phraseMs : restMs,
      );
    };
    scheduleNext();

    return () => {
      window.clearTimeout(timerId);
    };
  }, [bpm, breathCoachEnabled, isBackingPlaying]);

  const handleRollPrompt = () => {
    setPromptIndex((prev) => {
      if (SOLO_PHRASE_PROMPTS.length <= 1) return 0;
      let next = Math.floor(Math.random() * SOLO_PHRASE_PROMPTS.length);
      if (next === prev) {
        next = (prev + 1) % SOLO_PHRASE_PROMPTS.length;
      }
      return next;
    });
  };

  const handleHearTarget = (target: ScaleColorTarget) => {
    // Mid-register vocal range around A3..G#4 (MIDI 57..68) for expressive bend/resolution clarity
    const baseRootMidi = 48 + rootPc; // e.g. A3 = 57
    const tensionMidi = baseRootMidi + target.semitone;
    // Resolve upward into octave if leading tone (M7 = 11 -> 12), else into resolvesToSemitone
    const resolveSemitone =
      target.resolvesToSemitone === 0 && target.semitone >= 10
        ? 12
        : target.resolvesToSemitone;
    const resolveMidi = baseRootMidi + resolveSemitone;
    onHearColorResolution(tensionMidi, resolveMidi);
  };

  const handleApplyPromptIsland = () => {
    const island = activePrompt.suggestedIsland;
    if (!island) return;
    const clampedLower = Math.max(
      0,
      Math.min(tuning.stringCount - 2, island.lowerStringIdx),
    );
    onUpdateDisplay({
      focusOverlay: "island",
      islandStringSpan: 2,
      islandLowerStringIdx: clampedLower,
      islandStartFret: island.startFret,
    });
  };

  return (
    <section
      aria-label="Solo Phrase Prompts and Color-Note Targeter"
      className="rounded-2xl border border-rose-400/35 bg-zinc-900/85 p-3 space-y-2.5 shadow-[0_0_24px_rgba(251,113,133,0.06)]"
    >
      {/* Top Row: Color-Note Targeter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            id="btn-toggle-color-targets"
            type="button"
            aria-pressed={display.showColorTargets}
            onClick={() =>
              onUpdateDisplay({ showColorTargets: !display.showColorTargets })
            }
            className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors touch-manipulation ${
              display.showColorTargets
                ? "border-rose-400/80 bg-rose-500/20 text-rose-100 shadow-[0_0_12px_rgba(251,113,133,0.22)]"
                : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-rose-400/50 hover:text-rose-200"
            }`}
          >
            <Crosshair className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Color-Note Targeter {display.showColorTargets ? "ON" : "OFF"}
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-1.5">
            {colorTargets.map((target) => (
              <button
                key={`${target.semitone}-${target.resolvesToSemitone}`}
                type="button"
                onClick={() => {
                  if (!display.showColorTargets) {
                    onUpdateDisplay({ showColorTargets: true });
                  }
                  handleHearTarget(target);
                }}
                title={`${target.cue} — click to hear tension → resolution`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-100 hover:border-rose-400/70 hover:bg-rose-500/20 transition-colors"
              >
                <Volume2
                  className="h-3 w-3 text-rose-300 shrink-0"
                  aria-hidden="true"
                />
                <span className="font-mono font-bold text-rose-200">
                  {target.noteName} ({target.degreeLabel}) →{" "}
                  {target.resolvesToName}
                </span>
                <span className="hidden md:inline text-rose-200/75">
                  · {target.cue}
                </span>
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close Solo Coach"
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 shrink-0"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Bottom Row: Register & Space Solo Phrase Prompt */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-zinc-800/90 bg-zinc-950/85 px-3 py-2">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Sparkles
              className="h-3.5 w-3.5 text-amber-300 shrink-0"
              aria-hidden="true"
            />
            <span className="text-xs font-bold text-zinc-100">
              {activePrompt.title}
            </span>
            <span className="rounded-md bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              {activePrompt.category.replace("-", " ")}
            </span>
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">
            {activePrompt.instruction}
          </p>
          <p className="text-[11px] text-zinc-500">{activePrompt.microTip}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {/* Optional 0.5s Breath / Space Indicator */}
          <button
            type="button"
            aria-pressed={breathCoachEnabled}
            onClick={() => setBreathCoachEnabled((v) => !v)}
            title="Visual phrasing cue reminding you to leave a 0.5s silent rest between phrases"
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-all touch-manipulation ${
              breathCoachEnabled
                ? breathPhase === "rest"
                  ? "border-sky-300 bg-sky-400/25 text-sky-100 shadow-[0_0_14px_rgba(56,189,248,0.4)]"
                  : "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700"
            }`}
          >
            <Wind className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {!breathCoachEnabled
                ? "0.5s Space Cue"
                : breathPhase === "rest"
                  ? "REST · 0.5s MUTE"
                  : "PLAY PHRASE"}
            </span>
          </button>

          {activePrompt.suggestedIsland && (
            <button
              type="button"
              onClick={handleApplyPromptIsland}
              className="inline-flex h-8 items-center rounded-lg border border-teal-400/50 bg-teal-500/15 px-2.5 text-xs font-semibold text-teal-200 hover:bg-teal-500/25 touch-manipulation"
            >
              {activePrompt.suggestedIsland.buttonLabel}
            </button>
          )}

          <button
            id="btn-roll-solo-prompt"
            type="button"
            onClick={handleRollPrompt}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-semibold text-zinc-200 hover:border-amber-400/50 hover:text-amber-200 touch-manipulation"
          >
            <Dices className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Next Prompt</span>
          </button>
        </div>
      </div>
    </section>
  );
}
