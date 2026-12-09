import { useState } from "react";
import { Flame, Plus, Trash2, X } from "lucide-react";
import type {
  EarTrainerMode,
  EarTrainerPreset,
  MasteryFlames,
  ScaleDegreeSemitone,
} from "../../types/earTrainer";
import {
  METAL_BUCKET_PRESETS,
  PATH_PRESETS,
} from "../../utils/earTrainerPresets";
import { SCALE_DEGREES_BY_SEMITONE } from "../../utils/earTrainerTheory";
import { SonofieldCircle } from "./SonofieldCircle";
import { FlameBadge } from "./FlameBadge";

interface PresetPickerModalProps {
  isOpen: boolean;
  mode: EarTrainerMode;
  activePresetId: string;
  customPresets: readonly EarTrainerPreset[];
  levelMastery: Record<string, MasteryFlames>;
  onSelectPreset: (presetId: string) => void;
  onCreateCustomPreset: (preset: {
    name: string;
    degrees: ScaleDegreeSemitone[];
  }) => void;
  onDeleteCustomPreset: (presetId: string) => void;
  onPreviewDegree?: (semitone: ScaleDegreeSemitone) => void;
  onClose: () => void;
}

export function PresetPickerModal({
  isOpen,
  mode,
  activePresetId,
  customPresets,
  levelMastery,
  onSelectPreset,
  onCreateCustomPreset,
  onDeleteCustomPreset,
  onPreviewDegree,
  onClose,
}: PresetPickerModalProps) {
  const [isCreating, setIsCreating] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customDegrees, setCustomDegrees] = useState<ScaleDegreeSemitone[]>([
    0, 3, 4, 7,
  ]);

  if (!isOpen) return null;

  const toggleCustomDegree = (semitone: ScaleDegreeSemitone) => {
    onPreviewDegree?.(semitone);
    setCustomDegrees((prev) => {
      if (prev.includes(semitone)) {
        if (prev.length <= 2) return prev; // Keep at least 2 degrees
        return prev.filter((d) => d !== semitone);
      }
      return [...prev, semitone].sort((a, b) => a - b);
    });
  };

  const handleSaveCustom = () => {
    const trimmed = customName.trim();
    const labelStr = customDegrees
      .map((d) => SCALE_DEGREES_BY_SEMITONE[d].label)
      .join(" ");
    onCreateCustomPreset({
      name: trimmed || `Custom (${labelStr})`,
      degrees: customDegrees,
    });
    setCustomName("");
    setIsCreating(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose level or preset"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88dvh] w-full max-w-xl flex-col rounded-t-3xl sm:rounded-3xl border border-zinc-800 bg-zinc-950 shadow-2xl animate-slide-up">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              {isCreating ? "Create Custom Preset" : "The Path & Presets"}
            </h2>
            <p className="text-xs text-zinc-400">
              {isCreating
                ? "Tap at least 2 degrees on the circle to build your own drill"
                : "Follow the guided levels step by step, or jump anywhere"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (isCreating) {
                setIsCreating(false);
              } else {
                onClose();
              }
            }}
            aria-label="Close"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {isCreating ? (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="custom-preset-name"
                  className="block text-xs font-medium text-zinc-400 mb-1.5"
                >
                  Preset Name
                </label>
                <input
                  id="custom-preset-name"
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="e.g., Minor Blues + ♯4, Jazz Extensions..."
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:border-indigo-400 focus:outline-none"
                />
              </div>

              <div className="py-1">
                <SonofieldCircle
                  size="md"
                  activeDegrees={customDegrees}
                  allowInactiveClick
                  onSelectDegree={toggleCustomDegree}
                  centerContent={
                    <div className="px-2">
                      <div className="text-xl font-semibold text-zinc-100 tabular-nums">
                        {customDegrees.length}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        degrees active
                      </div>
                    </div>
                  }
                />
              </div>

              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {customDegrees.map((d) => {
                  const meta = SCALE_DEGREES_BY_SEMITONE[d];
                  return (
                    <span
                      key={d}
                      className="rounded-full border px-2.5 py-0.5 text-xs font-medium"
                      style={{
                        borderColor: `${meta.color}88`,
                        backgroundColor: `${meta.color}20`,
                        color: "#f4f4f5",
                      }}
                    >
                      {meta.label}
                    </span>
                  );
                })}
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreating(false)}
                  className="flex-1 h-11 rounded-xl border border-zinc-800 bg-zinc-900 text-sm font-medium text-zinc-300 hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveCustom}
                  className="flex-1 h-11 rounded-xl bg-indigo-500 text-sm font-semibold text-white hover:bg-indigo-400 transition-colors"
                >
                  Save & Use Preset
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Custom Presets Section */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Custom Presets
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsCreating(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-1 text-xs font-medium text-indigo-200 hover:bg-indigo-500/25 transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New Custom
                  </button>
                </div>

                {customPresets.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 px-3.5 py-2.5 text-xs text-zinc-500">
                    Create custom degree sets anytime to target specific colors
                    (e.g., ♭3 vs 3, or ♯4 vs 5).
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {customPresets.map((preset) => {
                      const isSelected = preset.id === activePresetId;
                      const flames =
                        levelMastery[`${mode}:${preset.id}`] ?? 0;
                      return (
                        <div
                          key={preset.id}
                          className={`flex items-center justify-between gap-2 rounded-2xl border p-3 transition-colors ${
                            isSelected
                              ? "border-indigo-400/60 bg-indigo-500/15"
                              : "border-zinc-800/90 bg-zinc-900/70 hover:border-zinc-700"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelectPreset(preset.id);
                              onClose();
                            }}
                            className="flex-1 text-left min-w-0"
                          >
                            <div className="flex items-center gap-2">
                              <span className="truncate text-sm font-semibold text-zinc-100">
                                {preset.name}
                              </span>
                              {mode !== "freeplay" && mode !== "pocket" && (
                                <FlameBadge flames={flames} />
                              )}
                            </div>
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {preset.degrees.map((d) => {
                                const m = SCALE_DEGREES_BY_SEMITONE[d];
                                return (
                                  <span
                                    key={d}
                                    className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                                    style={{
                                      backgroundColor: `${m.color}26`,
                                      color: "#e4e4e7",
                                    }}
                                  >
                                    {m.label}
                                  </span>
                                );
                              })}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCustomPreset(preset.id)}
                            aria-label={`Delete ${preset.name}`}
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-red-500/15 hover:text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Metal Emotional Bucket Presets */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <Flame className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                    Metal Emotional Buckets &amp; Drop A Scales
                  </span>
                </div>
                <div className="space-y-1.5">
                  {METAL_BUCKET_PRESETS.map((preset) => {
                    const isSelected = preset.id === activePresetId;
                    const flames = levelMastery[`${mode}:${preset.id}`] ?? 0;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          onSelectPreset(preset.id);
                          onClose();
                        }}
                        className={`w-full rounded-2xl border p-3.5 text-left transition-colors ${
                          isSelected
                            ? "border-amber-400/70 bg-amber-400/15"
                            : "border-zinc-800/90 bg-zinc-900/70 hover:border-amber-400/40 hover:bg-zinc-900"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-zinc-100">
                            {preset.name}
                          </span>
                          {mode !== "freeplay" &&
                            mode !== "pocket" &&
                            mode !== "metal-sandbox" && (
                              <FlameBadge flames={flames} />
                            )}
                        </div>
                        <p className="mt-0.5 text-xs text-zinc-400">
                          {preset.subtitle}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {preset.degrees.map((d) => {
                            const m = SCALE_DEGREES_BY_SEMITONE[d];
                            return (
                              <span
                                key={d}
                                className="rounded-md border px-1.5 py-0.5 text-[10px] font-semibold"
                                style={{
                                  borderColor: `${m.color}55`,
                                  backgroundColor: `${m.color}20`,
                                  color: "#f4f4f5",
                                }}
                              >
                                {m.label}
                              </span>
                            );
                          })}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Guided Path Levels */}
              <div className="space-y-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  The Path (12 Guided Levels)
                </span>
                <div className="space-y-1.5">
                  {PATH_PRESETS.map((preset) => {
                    const isSelected = preset.id === activePresetId;
                    const flames = levelMastery[`${mode}:${preset.id}`] ?? 0;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          onSelectPreset(preset.id);
                          onClose();
                        }}
                        className={`w-full rounded-2xl border p-3.5 text-left transition-colors ${
                          isSelected
                            ? "border-indigo-400/60 bg-indigo-500/15"
                            : "border-zinc-800/90 bg-zinc-900/60 hover:border-zinc-700 hover:bg-zinc-900"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-zinc-100">
                            {preset.name}
                          </span>
                          {mode !== "freeplay" && mode !== "pocket" && (
                            <FlameBadge flames={flames} />
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-zinc-400">
                          {preset.subtitle}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {preset.degrees.map((d) => {
                            const m = SCALE_DEGREES_BY_SEMITONE[d];
                            return (
                              <span
                                key={d}
                                className="rounded-md border px-1.5 py-0.5 text-[10px] font-semibold"
                                style={{
                                  borderColor: `${m.color}55`,
                                  backgroundColor: `${m.color}20`,
                                  color: "#f4f4f5",
                                }}
                              >
                                {m.label}
                              </span>
                            );
                          })}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
