import { useMemo, useState } from "react";
import {
  BookmarkPlus,
  Dices,
  Drum,
  Flame,
  GitFork,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import type {
  PitchClass,
  ProgressionPreset,
  RiffHarmonyDirection,
  RiffLabState,
  RiffPattern,
  RiffStep,
  RiffStringRole,
  ScaleDefinition,
  TuningConfig,
} from "../../types/scalePlayer";
import {
  DROP_A_BARRE_PROGRESSIONS,
  formatPitchClass,
  shouldUseFlats,
} from "../../utils/musicTheory";
import {
  STARTER_RIFF_PATTERNS,
  computeDiatonicThirdHarmony,
  generateRandomMetalRiff,
  getRiffStringIndices,
  getScaleFretsOnString,
  resolveRiffStepLead,
  type ActiveRiffHighlight,
} from "../../utils/riffSequencerEngine";

interface RiffSandboxPanelProps {
  riffLab: RiffLabState;
  rootPc: PitchClass;
  activeScale: ScaleDefinition;
  tuning: TuningConfig;
  maxFrets: number;
  bpm: number;
  isPlaying: boolean;
  activeHighlight: ActiveRiffHighlight | null;
  activeProgressionId: string;
  onUpdateRiffLab: (updater: (prev: RiffLabState) => RiffLabState) => void;
  onTogglePlay: () => void;
  onPreviewStep: (step: RiffStep) => void;
  onSelectDropABarrePreset: (
    preset: ProgressionPreset,
    autoPlay?: boolean,
  ) => void;
  onClose: () => void;
}

const ALL_CHROMATIC_FRETS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export function RiffSandboxPanel({
  riffLab,
  rootPc,
  activeScale,
  tuning,
  maxFrets,
  bpm,
  isPlaying,
  activeHighlight,
  activeProgressionId,
  onUpdateRiffLab,
  onTogglePlay,
  onPreviewStep,
  onSelectDropABarrePreset,
  onClose,
}: RiffSandboxPanelProps) {
  const [selectedStepIdx, setSelectedStepIdx] = useState<number>(2);
  const [autoAdvance, setAutoAdvance] = useState<boolean>(false);

  const stringInfo = useMemo(() => getRiffStringIndices(tuning), [tuning]);
  const preferFlats = useMemo(
    () => shouldUseFlats(rootPc, activeScale),
    [rootPc, activeScale],
  );

  const selectedStep = riffLab.steps[selectedStepIdx] ?? riffLab.steps[0];
  const selectedOpenMidi =
    selectedStep?.stringRole === "mid"
      ? (tuning.midiNotes[stringInfo.midStringIdx] ?? 45)
      : (tuning.midiNotes[stringInfo.lowStringIdx] ?? 33);

  const scaleFretSet = useMemo(
    () =>
      new Set(
        getScaleFretsOnString(selectedOpenMidi, rootPc, activeScale, 12),
      ),
    [activeScale, rootPc, selectedOpenMidi],
  );

  // Precompute resolved lead + diatonic 3rd harmony for all 16 steps
  const resolvedSteps = useMemo(() => {
    return riffLab.steps.map((step) => {
      const lead = resolveRiffStepLead(step, tuning, rootPc, activeScale);
      const harmony =
        riffLab.harmonizerEnabled && lead && !lead.isChug
          ? computeDiatonicThirdHarmony({
              melodyMidi: lead.midi,
              melodyStringIndex: lead.stringIndex,
              melodyFret: lead.fret,
              rootPc,
              scale: activeScale,
              tuning,
              direction: riffLab.harmonyDirection,
              maxFrets,
            })
          : null;
      return { step, lead, harmony };
    });
  }, [
    activeScale,
    maxFrets,
    riffLab.harmonizerEnabled,
    riffLab.harmonyDirection,
    riffLab.steps,
    rootPc,
    tuning,
  ]);

  const updateStepAt = (idx: number, nextStep: RiffStep) => {
    onUpdateRiffLab((prev) => ({
      ...prev,
      steps: prev.steps.map((s, i) => (i === idx ? nextStep : s)),
    }));
    onPreviewStep(nextStep);
    if (autoAdvance) {
      setSelectedStepIdx((idx + 1) % 16);
    }
  };

  const handleLoadPattern = (pattern: RiffPattern) => {
    onUpdateRiffLab((prev) => ({
      ...prev,
      subdivision: pattern.subdivision,
      steps: pattern.steps.map((s) => ({ ...s })),
    }));
  };

  const handleRandomizeRiff = () => {
    const generated = generateRandomMetalRiff({
      rootPc,
      scale: activeScale,
      tuning,
      subdivision: riffLab.subdivision,
    });
    onUpdateRiffLab((prev) => ({
      ...prev,
      steps: generated,
    }));
  };

  const handleResetToPedal = () => {
    onUpdateRiffLab((prev) => ({
      ...prev,
      steps: Array.from({ length: 16 }, () => ({
        kind: "chug",
        fret: 0,
        stringRole: "low",
        palmMute: true,
      })),
    }));
  };

  const handleSaveCurrentRiff = () => {
    const rootName = formatPitchClass(rootPc, preferFlats);
    const id = `riff_${Date.now().toString(36)}`;
    const count = riffLab.savedRiffs.length + 1;
    const newPattern: RiffPattern = {
      id,
      name: `${rootName} ${activeScale.shortName} #${count}`,
      subdivision: riffLab.subdivision,
      steps: riffLab.steps.map((s) => ({ ...s })),
    };
    onUpdateRiffLab((prev) => ({
      ...prev,
      savedRiffs: [newPattern, ...prev.savedRiffs].slice(0, 8),
    }));
  };

  const handleDeleteSavedRiff = (id: string) => {
    onUpdateRiffLab((prev) => ({
      ...prev,
      savedRiffs: prev.savedRiffs.filter((r) => r.id !== id),
    }));
  };

  const setStepFret = (fret: number) => {
    if (!selectedStep) return;
    if (fret === 0 && selectedStep.kind === "chug") {
      updateStepAt(selectedStepIdx, {
        kind: "chug",
        fret: 0,
        stringRole: "low",
        palmMute: true,
      });
      return;
    }
    const nextRole: RiffStringRole =
      selectedStep.kind === "rest" || selectedStep.kind === "chug"
        ? "mid"
        : selectedStep.stringRole;
    updateStepAt(selectedStepIdx, {
      kind: "note",
      fret,
      stringRole: nextRole,
      palmMute: false,
    });
  };

  const activeStepIdx = activeHighlight?.stepIndex ?? -1;

  return (
    <section
      aria-label="Drop A Pedal-Point Riff Sandbox and Diatonic 3rd Harmonizer"
      className="rounded-2xl border border-amber-400/35 bg-zinc-900/90 p-3 sm:p-4 space-y-3.5 shadow-[0_0_28px_rgba(251,191,36,0.06)]"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            id="btn-riff-lab-play"
            type="button"
            onClick={onTogglePlay}
            aria-pressed={isPlaying}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition-colors touch-manipulation ${
              isPlaying
                ? "bg-amber-400 text-zinc-950 shadow-[0_0_16px_rgba(251,191,36,0.45)]"
                : "bg-zinc-100 text-zinc-950 hover:bg-white"
            }`}
          >
            {isPlaying ? (
              <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            )}
            <span>{isPlaying ? "Stop Riff" : "Play Riff"}</span>
          </button>

          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-amber-200">
              Riff Lab · Pedal-Point Sequencer
            </h2>
            <p className="text-[11px] text-zinc-400">
              {bpm} BPM · Str {stringInfo.lowGuitarNumber} chug pedal + Str{" "}
              {stringInfo.midGuitarNumber} melody
            </p>
          </div>
        </div>

        {/* Right Controls: Subdivision, Twin-Guitar 3rds, Drums, Randomize, Close */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* 16th / 8th toggle */}
          <div
            role="group"
            aria-label="Riff step subdivision"
            className="inline-flex h-8 items-center rounded-lg border border-zinc-800 bg-zinc-950 p-0.5"
          >
            {(["16th", "8th"] as const).map((sub) => {
              const active = riffLab.subdivision === sub;
              return (
                <button
                  key={sub}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onUpdateRiffLab((prev) => ({ ...prev, subdivision: sub }))
                  }
                  className={`h-7 rounded-md px-2 font-mono text-[11px] font-semibold transition-colors ${
                    active
                      ? "bg-zinc-800 text-zinc-100"
                      : "text-zinc-500 hover:text-zinc-200"
                  }`}
                >
                  {sub}
                </button>
              );
            })}
          </div>

          {/* Twin-Guitar Diatonic 3rd Harmonizer Toggle */}
          <button
            id="btn-riff-harmonizer"
            type="button"
            aria-pressed={riffLab.harmonizerEnabled}
            onClick={() =>
              onUpdateRiffLab((prev) => ({
                ...prev,
                harmonizerEnabled: !prev.harmonizerEnabled,
              }))
            }
            title="Auto-harmonize every melody note two scale steps higher in stereo (Left: Lead, Right: 3rd Harmony)"
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors touch-manipulation ${
              riffLab.harmonizerEnabled
                ? "border-fuchsia-400/70 bg-fuchsia-500/20 text-fuchsia-200 shadow-[0_0_12px_rgba(232,121,249,0.2)]"
                : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700"
            }`}
          >
            <GitFork className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Twin 3rds</span>
          </button>

          {riffLab.harmonizerEnabled && (
            <button
              type="button"
              onClick={() =>
                onUpdateRiffLab((prev) => ({
                  ...prev,
                  harmonyDirection:
                    prev.harmonyDirection === "above"
                      ? ("below" as RiffHarmonyDirection)
                      : ("above" as RiffHarmonyDirection),
                }))
              }
              title="Switch diatonic 3rd harmony above (+2 scale steps) or below (-2 scale steps)"
              className="inline-flex h-8 items-center rounded-lg border border-fuchsia-400/40 bg-zinc-950 px-2 font-mono text-[11px] font-bold text-fuchsia-300 hover:border-fuchsia-400/70"
            >
              {riffLab.harmonyDirection === "above" ? "+3rd" : "-3rd"}
            </button>
          )}

          {/* Metal Drum Sync Toggle */}
          <button
            type="button"
            aria-pressed={riffLab.withDrums}
            onClick={() =>
              onUpdateRiffLab((prev) => ({
                ...prev,
                withDrums: !prev.withDrums,
              }))
            }
            title="Sync active metal drum groove with riff playback"
            className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors touch-manipulation ${
              riffLab.withDrums
                ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Drum className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Drums</span>
          </button>

          {/* Randomize Metal Riff */}
          <button
            id="btn-randomize-riff"
            type="button"
            onClick={handleRandomizeRiff}
            title="Generate a fresh pedal-point riff in the active scale"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-xs font-semibold text-zinc-200 hover:border-amber-400/50 hover:text-amber-200 touch-manipulation"
          >
            <Dices className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Random</span>
          </button>

          <button
            type="button"
            onClick={handleResetToPedal}
            title="Fill all 16 steps with open-7th palm-muted 0 chugs"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Riff Lab"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Starter & Saved Riff Templates Strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 mr-0.5">
          Riffs:
        </span>
        {STARTER_RIFF_PATTERNS.map((pat) => (
          <button
            key={pat.id}
            type="button"
            onClick={() => handleLoadPattern(pat)}
            className="rounded-lg border border-zinc-800 bg-zinc-950/90 px-2 py-1 text-[11px] font-medium text-zinc-300 hover:border-amber-400/50 hover:text-amber-200 transition-colors"
          >
            {pat.name}
          </button>
        ))}
        {riffLab.savedRiffs.map((saved) => (
          <div
            key={saved.id}
            className="inline-flex items-center rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-[11px] text-cyan-200"
          >
            <button
              type="button"
              onClick={() => handleLoadPattern(saved)}
              className="px-2 py-1 font-medium hover:text-white"
            >
              {saved.name}
            </button>
            <button
              type="button"
              onClick={() => handleDeleteSavedRiff(saved.id)}
              aria-label={`Delete saved riff ${saved.name}`}
              className="pr-1.5 pl-0.5 text-cyan-300/70 hover:text-rose-300"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={handleSaveCurrentRiff}
          title="Save current 16-step riff into your synced library"
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-800/70 px-2 py-1 text-[11px] font-semibold text-zinc-200 hover:border-emerald-400/50 hover:text-emerald-200"
        >
          <BookmarkPlus className="h-3 w-3" aria-hidden="true" />
          Save
        </button>
      </div>

      {/* 16-Step Sequencer Grid */}
      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8 xl:grid-cols-[repeat(16,minmax(0,1fr))]">
        {resolvedSteps.map(({ step, lead, harmony }, idx) => {
          const isSelected = idx === selectedStepIdx;
          const isPlayingStep = idx === activeStepIdx;
          const isBeatStart = idx % 4 === 0;
          const beatNum = Math.floor(idx / 4) + 1;

          return (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setSelectedStepIdx(idx);
                onPreviewStep(step);
              }}
              aria-label={`Step ${idx + 1}: ${
                step.kind === "rest"
                  ? "Rest"
                  : step.kind === "chug"
                    ? `Chug fret ${step.fret}`
                    : `Note fret ${step.fret} on string ${lead?.guitarNumber ?? 5}`
              }`}
              className={`relative flex min-h-[68px] flex-col items-center justify-between rounded-xl border p-1.5 text-center transition-all touch-manipulation ${
                isPlayingStep
                  ? "border-cyan-300 bg-cyan-400/20 shadow-[0_0_16px_rgba(34,211,238,0.35)] scale-[1.03]"
                  : isSelected
                    ? "border-amber-400 bg-amber-400/15 ring-1 ring-amber-400/50"
                    : step.kind === "note"
                      ? "border-cyan-500/40 bg-zinc-950/90 hover:border-cyan-400/70"
                      : step.kind === "chug"
                        ? "border-zinc-800 bg-zinc-950/75 hover:border-amber-500/50"
                        : "border-zinc-800/60 bg-zinc-950/40 opacity-65 hover:opacity-100"
              }`}
            >
              {/* Top step / beat index */}
              <div className="flex w-full items-center justify-between text-[9px] font-mono">
                <span
                  className={
                    isBeatStart
                      ? "font-bold text-amber-300"
                      : "text-zinc-600"
                  }
                >
                  {isBeatStart ? `B${beatNum}` : idx + 1}
                </span>
                {lead && (
                  <span className="text-[8px] font-semibold text-zinc-500">
                    S{lead.guitarNumber}
                  </span>
                )}
              </div>

              {/* Center Lead Fret Value */}
              <div className="flex flex-col items-center leading-none">
                {step.kind === "rest" ? (
                  <span className="font-mono text-sm font-bold text-zinc-600">
                    —
                  </span>
                ) : step.kind === "chug" ? (
                  <span className="font-mono text-sm font-black text-amber-300">
                    {step.fret}
                    <span className="ml-0.5 text-[9px] font-bold text-amber-400/80">
                      pm
                    </span>
                  </span>
                ) : (
                  <span className="font-mono text-base font-black text-cyan-200">
                    {step.fret}
                    {step.palmMute && (
                      <span className="ml-0.5 text-[8px] text-amber-300">
                        p
                      </span>
                    )}
                  </span>
                )}
              </div>

              {/* Bottom Harmony Fret (Twin-Guitar 3rds) or Note Name */}
              <div className="min-h-[14px] text-[9px] font-mono leading-tight">
                {harmony ? (
                  <span className="rounded bg-fuchsia-500/20 px-1 py-0.5 font-bold text-fuchsia-200">
                    {harmony.fret}
                    <span className="opacity-75">·S{harmony.guitarNumber}</span>
                  </span>
                ) : lead ? (
                  <span className="text-zinc-500">{lead.noteName}</span>
                ) : (
                  <span className="text-zinc-700">rest</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Step Editor Bar */}
      {selectedStep && (
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/90 p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-md bg-amber-400/15 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                Step {selectedStepIdx + 1}
              </span>

              <button
                type="button"
                onClick={() =>
                  updateStepAt(selectedStepIdx, {
                    kind: "chug",
                    fret: 0,
                    stringRole: "low",
                    palmMute: true,
                  })
                }
                className={`h-7 rounded-lg border px-2 text-[11px] font-semibold transition-colors ${
                  selectedStep.kind === "chug"
                    ? "border-amber-400/70 bg-amber-400/20 text-amber-100"
                    : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700"
                }`}
              >
                0 PM Chug (Str {stringInfo.lowGuitarNumber})
              </button>

              <button
                type="button"
                onClick={() =>
                  updateStepAt(selectedStepIdx, {
                    kind: "rest",
                    fret: 0,
                    stringRole: "low",
                    palmMute: true,
                  })
                }
                className={`h-7 rounded-lg border px-2 text-[11px] font-semibold transition-colors ${
                  selectedStep.kind === "rest"
                    ? "border-zinc-500 bg-zinc-800 text-zinc-100"
                    : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Rest (—)
              </button>

              {selectedStep.kind !== "rest" && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      updateStepAt(selectedStepIdx, {
                        ...selectedStep,
                        kind:
                          selectedStep.kind === "chug" &&
                          selectedStep.stringRole === "low"
                            ? "note"
                            : selectedStep.kind,
                        stringRole:
                          selectedStep.stringRole === "low" ? "mid" : "low",
                      })
                    }
                    className="h-7 rounded-lg border border-zinc-800 bg-zinc-900 px-2 font-mono text-[11px] font-semibold text-cyan-200 hover:border-cyan-400/50"
                  >
                    Str{" "}
                    {selectedStep.stringRole === "mid"
                      ? `${stringInfo.midGuitarNumber} (Mid)`
                      : `${stringInfo.lowGuitarNumber} (Low)`}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateStepAt(selectedStepIdx, {
                        ...selectedStep,
                        kind: selectedStep.palmMute ? "note" : selectedStep.kind,
                        palmMute: !selectedStep.palmMute,
                      })
                    }
                    className={`h-7 rounded-lg border px-2 text-[11px] font-semibold ${
                      selectedStep.palmMute
                        ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                        : "border-zinc-800 bg-zinc-900 text-zinc-300"
                    }`}
                  >
                    {selectedStep.palmMute ? "Palm-Muted" : "Ring Open"}
                  </button>
                </>
              )}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-400 select-none">
              <input
                type="checkbox"
                checked={autoAdvance}
                onChange={(e) => setAutoAdvance(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-zinc-700 bg-zinc-900 accent-amber-400"
              />
              Auto-step
            </label>
          </div>

          {/* Quick-Tap Frets 0..12 (Scale frets highlighted in cyan/emerald) */}
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 mr-1">
              Fret:
            </span>
            {ALL_CHROMATIC_FRETS.map((f) => {
              const inScale = scaleFretSet.has(f);
              const isActiveFret =
                selectedStep.kind !== "rest" && selectedStep.fret === f;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => setStepFret(f)}
                  className={`h-7 min-w-[28px] rounded-lg border px-1.5 font-mono text-xs font-bold transition-colors touch-manipulation ${
                    isActiveFret
                      ? "border-cyan-300 bg-cyan-400/25 text-white"
                      : inScale
                        ? "border-emerald-500/45 bg-emerald-500/10 text-emerald-200 hover:border-emerald-400"
                        : "border-zinc-800/80 bg-zinc-900/60 text-zinc-500 hover:border-zinc-700 hover:text-zinc-300"
                  }`}
                >
                  {f}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Compact Twin-Guitar Harmonizer Readout */}
      {riffLab.harmonizerEnabled && (
        <div className="rounded-xl border border-fuchsia-400/25 bg-fuchsia-500/[0.06] px-3 py-2 text-[11px]">
          <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
            <span className="font-semibold text-fuchsia-200">
              Twin-Guitar Diatonic 3rds (Stereo L/R)
            </span>
            <span className="text-[10px] text-zinc-400">
              <span className="text-cyan-300 font-semibold">Cyan</span> = Lead
              G1 ·{" "}
              <span className="text-fuchsia-300 font-semibold">Fuchsia</span> =
              {riffLab.harmonyDirection === "above" ? " +2" : " -2"} scale-step
              Harmony G2
            </span>
          </div>
          <div className="overflow-x-auto font-mono text-[11px] leading-relaxed">
            <div className="whitespace-nowrap text-cyan-200/90">
              <span className="inline-block w-14 text-zinc-500">G1 (L):</span>
              {resolvedSteps.map(({ step, lead }, i) => (
                <span
                  key={`g1-${i}`}
                  className={`inline-block w-7 text-center ${
                    i === activeStepIdx
                      ? "rounded bg-cyan-400/30 font-bold text-white"
                      : ""
                  }`}
                >
                  {step.kind === "rest"
                    ? "·"
                    : step.kind === "chug"
                      ? `${step.fret}p`
                      : lead?.fret}
                </span>
              ))}
            </div>
            <div className="whitespace-nowrap text-fuchsia-200/90">
              <span className="inline-block w-14 text-zinc-500">G2 (R):</span>
              {resolvedSteps.map(({ harmony }, i) => (
                <span
                  key={`g2-${i}`}
                  className={`inline-block w-7 text-center ${
                    i === activeStepIdx && harmony
                      ? "rounded bg-fuchsia-400/35 font-bold text-white"
                      : harmony
                        ? ""
                        : "text-zinc-600"
                  }`}
                >
                  {harmony ? harmony.fret : "·"}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* One-Finger Drop A Power Chord Mood Progressions (7–6–5) */}
      <div className="flex flex-wrap items-center gap-2 border-t border-zinc-800/80 pt-2.5">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300 shrink-0">
          <Flame className="h-3.5 w-3.5" aria-hidden="true" />
          <span>1-Finger Drop A Barres:</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {DROP_A_BARRE_PROGRESSIONS.map((preset) => {
            const isActive = activeProgressionId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectDropABarrePreset(preset, true)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs transition-colors touch-manipulation ${
                  isActive
                    ? "border-amber-400/80 bg-amber-400/15 text-amber-100"
                    : "border-zinc-800 bg-zinc-950 text-zinc-200 hover:border-amber-400/50 hover:text-amber-100"
                }`}
              >
                <span className="font-semibold">{preset.name}</span>
                <span className="font-mono text-[11px] text-amber-300/90">
                  {preset.romanLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
