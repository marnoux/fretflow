import { useEffect } from "react";
import {
  Check,
  ChevronLeft,
  Copy,
  Flame,
  Pencil,
  Plus,
  Shuffle,
  Trash2,
} from "lucide-react";
import type {
  CustomProgression,
  DiatonicChord,
  PitchClass,
  ProgressionPreset,
  ScaleDefinition,
} from "../../types/scalePlayer";
import {
  DROP_A_BARRE_PROGRESSIONS,
  formatPitchClass,
  formatProgressionRomans,
} from "../../utils/musicTheory";

interface ProgressionDrawerProps {
  isOpen: boolean;
  rootPc: PitchClass;
  mainScale: ScaleDefinition;
  diatonicChords: DiatonicChord[];
  suggestedProgressions: ProgressionPreset[];
  customProgressions: CustomProgression[];
  activeProgressionId: string;
  onClose: () => void;
  onSelectProgression: (id: string, autoStart?: boolean) => void;
  onSelectDropABarrePreset: (preset: ProgressionPreset) => void;
  onSelectAuto: () => void;
  onNewCustom: () => void;
  onEditCustom: (prog: CustomProgression) => void;
  onEditCopyOfPreset: (preset: ProgressionPreset) => void;
  onDeleteCustom: (id: string) => void;
}

export function ProgressionDrawer({
  isOpen,
  rootPc,
  mainScale,
  diatonicChords,
  suggestedProgressions,
  customProgressions,
  activeProgressionId,
  onClose,
  onSelectProgression,
  onSelectDropABarrePreset,
  onSelectAuto,
  onNewCustom,
  onEditCustom,
  onEditCopyOfPreset,
  onDeleteCustom,
}: ProgressionDrawerProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="progression-drawer-title"
      className="fixed inset-0 z-50 flex justify-end bg-zinc-950/75 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-zinc-800 bg-zinc-950 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close progression drawer"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <h2
              id="progression-drawer-title"
              className="text-base font-semibold text-zinc-100"
            >
              Select Progression
            </h2>
          </div>
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-6">
          {/* My progressions */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                  My progressions
                </h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Build your own loop, one chord per beat or per bar.
                </p>
              </div>
              <button
                id="btn-new-custom-progression"
                type="button"
                onClick={onNewCustom}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                New progression
              </button>
            </div>

            {customProgressions.length > 0 && (
              <div className="space-y-1.5">
                {customProgressions.map((prog) => {
                  const selected = activeProgressionId === prog.id;
                  return (
                    <div
                      key={prog.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${
                        selected
                          ? "border-emerald-400/60 bg-emerald-400/10"
                          : "border-zinc-800 bg-zinc-900/70"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectProgression(prog.id, false);
                          onClose();
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`truncate text-sm font-semibold ${
                              selected ? "text-emerald-200" : "text-zinc-100"
                            }`}
                          >
                            {prog.name}
                          </span>
                          {selected && (
                            <Check
                              className="h-3.5 w-3.5 text-emerald-400 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-400">
                          {prog.timeSignature} · {prog.loopBars}{" "}
                          {prog.loopBars === 1 ? "bar" : "bars"} ·{" "}
                          {prog.steps.length} chords
                        </p>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onEditCustom(prog)}
                          aria-label={`Edit ${prog.name}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCustom(prog.id)}
                          aria-label={`Delete ${prog.name}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-rose-500/40 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Drop A 1-Finger Power Chord Barre Progressions (7–6–5) */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-1.5">
              <Flame
                className="h-3.5 w-3.5 text-amber-400 shrink-0"
                aria-hidden="true"
              />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                Drop A 1-Finger Barre (Strings 7–6–5)
              </h3>
            </div>
            <div className="space-y-1.5">
              {DROP_A_BARRE_PROGRESSIONS.map((preset) => {
                const selected = activeProgressionId === preset.id;
                const chordSummary = (preset.barreFrets ?? [])
                  .map(
                    (f) =>
                      `${formatPitchClass((((rootPc + f) % 12) + 12) % 12 as PitchClass, true)}5`,
                  )
                  .join(" → ");
                return (
                  <div
                    key={preset.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition-colors ${
                      selected
                        ? "border-amber-400/70 bg-amber-400/10"
                        : "border-zinc-800/90 bg-zinc-900/70 hover:border-amber-400/40"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectDropABarrePreset(preset);
                        onClose();
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-sm font-semibold ${
                            selected ? "text-amber-200" : "text-zinc-100"
                          }`}
                        >
                          {preset.name}
                        </span>
                        {preset.moodTag && (
                          <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                            {preset.moodTag}
                          </span>
                        )}
                        {selected && (
                          <Check
                            className="h-3.5 w-3.5 text-amber-400 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <p className="mt-1 font-mono text-xs text-zinc-300">
                        {preset.romanLabel}
                        <span className="ml-2 text-zinc-500">
                          ({chordSummary})
                        </span>
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => onEditCopyOfPreset(preset)}
                      aria-label={`Edit a copy of ${preset.name}`}
                      title={`Edit a copy of ${preset.name}`}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-100"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Suggested for active scale */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
              Suggested for {mainScale.shortName}
            </h3>

            {/* AUTO card */}
            <button
              id="btn-progression-auto"
              type="button"
              onClick={() => {
                onSelectAuto();
                onClose();
              }}
              className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-3 text-left transition-colors touch-manipulation ${
                activeProgressionId === "auto"
                  ? "border-emerald-400/70 bg-emerald-400/15 text-emerald-100"
                  : "border-zinc-800 bg-zinc-900/80 text-zinc-100 hover:border-zinc-700 hover:bg-zinc-900"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
                  <Shuffle className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <span className="text-sm font-bold tracking-wide">AUTO</span>
                  <p className="text-xs text-zinc-400">
                    Continuous random diatonic chords from this scale
                  </p>
                </div>
              </div>
              {activeProgressionId === "auto" && (
                <Check
                  className="h-4 w-4 text-emerald-400 shrink-0"
                  aria-hidden="true"
                />
              )}
            </button>

            {/* Named progressions */}
            <div className="space-y-1.5">
              {suggestedProgressions.map((preset) => {
                const selected = activeProgressionId === preset.id;
                const dynamicRomans = formatProgressionRomans(
                  preset.degrees,
                  diatonicChords,
                );
                return (
                  <div
                    key={preset.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition-colors ${
                      selected
                        ? "border-emerald-400/60 bg-emerald-400/10"
                        : "border-zinc-800/90 bg-zinc-900/60 hover:border-zinc-700"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectProgression(preset.id, false);
                        onClose();
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-sm font-semibold ${
                            selected ? "text-emerald-200" : "text-zinc-100"
                          }`}
                        >
                          {preset.name}
                        </span>
                        {selected && (
                          <Check
                            className="h-3.5 w-3.5 text-emerald-400 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <p className="mt-0.5 font-mono text-xs text-zinc-400">
                        {dynamicRomans}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => onEditCopyOfPreset(preset)}
                      aria-label={`Edit a copy of ${preset.name}`}
                      title={`Edit a copy of ${preset.name}`}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-100"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
