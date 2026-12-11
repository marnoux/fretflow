import { useEffect, useState } from "react";
import {
  Check,
  Minus,
  Plus,
  RotateCcw,
  Save,
  Volume2,
  X,
} from "lucide-react";
import type {
  ChordSoundPreset,
  FretboardDisplaySettings,
  FretboardPalette,
  FretboardSoundPreset,
  MixerState,
  PitchClass,
  StringCount,
  TuningConfig,
} from "../../types/scalePlayer";
import {
  SHARP_NAMES,
  createDefaultTuningConfig,
  getPresetsForStringCount,
  getTuningPresetById,
  midiToNoteWithOctave,
  midiToPitchClass,
  setStringPitchClass,
} from "../../utils/tunings";

interface PlaySettingsModalProps {
  isOpen: boolean;
  tuning: TuningConfig;
  display: FretboardDisplaySettings;
  mixer: MixerState;
  onClose: () => void;
  onUpdateTuning: (tuning: TuningConfig) => void;
  onUpdateDisplay: (partial: Partial<FretboardDisplaySettings>) => void;
  onUpdateMixer: (partial: Partial<MixerState>) => void;
  onReplayGuide: () => void;
  onTestStringMidi: (midi: number) => void;
}

const STRING_COUNTS: readonly StringCount[] = [4, 5, 6, 7, 8, 9];

const QUICK_TUNING_IDS = [
  "7-drop-a",
  "7-standard-b",
  "6-standard-e",
  "6-drop-d",
  "6-drop-c",
  "8-standard-f-sharp",
] as const;

const PALETTE_OPTIONS: readonly {
  id: FretboardPalette;
  label: string;
  swatches: [string, string, string];
}[] = [
  { id: "classic", label: "Classic", swatches: ["#34d399", "#facc15", "#a1a1aa"] },
  {
    id: "original",
    label: "Original",
    swatches: ["#4ade80", "#fbbf24", "#71717a"],
  },
  { id: "ember", label: "Ember", swatches: ["#fb923c", "#f43f5e", "#a8a29e"] },
];

const CHORD_SOUNDS: readonly { id: ChordSoundPreset; label: string }[] = [
  { id: "default", label: "Default" },
  { id: "pad", label: "Pad" },
  { id: "piano", label: "Piano" },
  { id: "guitar", label: "Guitar" },
  { id: "high-gain", label: "High-Gain" },
];

const FRETBOARD_SOUNDS: readonly { id: FretboardSoundPreset; label: string }[] =
  [
    { id: "piano", label: "Piano" },
    { id: "guitar", label: "Guitar" },
    { id: "high-gain", label: "High-Gain" },
  ];

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3.5 py-2.5">
      <div className="min-w-0">
        <p className="text-xs font-medium text-zinc-100">{label}</p>
        <p className="mt-0.5 text-[11px] text-zinc-400">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
          checked ? "bg-emerald-500" : "bg-zinc-700"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
            checked ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}

export function PlaySettingsModal({
  isOpen,
  tuning,
  display,
  mixer,
  onClose,
  onUpdateTuning,
  onUpdateDisplay,
  onUpdateMixer,
  onReplayGuide,
  onTestStringMidi,
}: PlaySettingsModalProps) {
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSavedNotice(false);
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

  const presetsForCount = getPresetsForStringCount(tuning.stringCount);

  const handleSelectStringCount = (count: StringCount) => {
    const presets = getPresetsForStringCount(count);
    const first = presets[0];
    if (first) {
      onUpdateTuning({
        ...tuning,
        stringCount: count,
        presetId: first.id,
        midiNotes: [...first.midiNotes],
      });
    }
  };

  const handleSelectPreset = (presetId: string) => {
    if (presetId === "custom-saved" && tuning.customSaved) {
      onUpdateTuning({
        ...tuning,
        stringCount: tuning.customSaved.stringCount,
        presetId: "custom",
        midiNotes: [...tuning.customSaved.midiNotes],
      });
      return;
    }
    if (presetId === "custom") {
      onUpdateTuning({
        ...tuning,
        presetId: "custom",
      });
      return;
    }
    const preset = getTuningPresetById(presetId);
    if (preset) {
      onUpdateTuning({
        ...tuning,
        stringCount: preset.stringCount,
        presetId: preset.id,
        midiNotes: [...preset.midiNotes],
      });
    }
  };

  const handleChangeStringPc = (stringIdx: number, pc: PitchClass) => {
    const nextMidis = [...tuning.midiNotes];
    nextMidis[stringIdx] = setStringPitchClass(nextMidis[stringIdx], pc);
    onUpdateTuning({
      ...tuning,
      presetId: "custom",
      midiNotes: nextMidis,
    });
  };

  const handleNudgeStringSemitone = (stringIdx: number, delta: number) => {
    const nextMidis = [...tuning.midiNotes];
    nextMidis[stringIdx] = Math.max(
      18,
      Math.min(84, nextMidis[stringIdx] + delta),
    );
    onUpdateTuning({
      ...tuning,
      presetId: "custom",
      midiNotes: nextMidis,
    });
  };

  const handleSaveCustomTuning = () => {
    const label = tuning.midiNotes
      .map((m) => SHARP_NAMES[midiToPitchClass(m)])
      .join(" ");
    onUpdateTuning({
      ...tuning,
      customSaved: {
        stringCount: tuning.stringCount,
        midiNotes: [...tuning.midiNotes],
        label: `${tuning.stringCount}-str (${label})`,
      },
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleResetTuning = () => {
    const def = createDefaultTuningConfig();
    onUpdateTuning({
      ...def,
      customSaved: tuning.customSaved,
    });
  };

  const noteMixerRows: {
    key: keyof MixerState["noteMixer"];
    label: string;
  }[] = [
    { key: "drone", label: "Drone (bass)" },
    { key: "root", label: "Root" },
    { key: "third", label: "Third" },
    { key: "fifth", label: "Fifth" },
    { key: "seventh", label: "Seventh" },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="play-settings-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/80 sm:p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-t-2xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl animate-slide-up">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <h2
            id="play-settings-title"
            className="text-base font-semibold text-zinc-100"
          >
            Scale Player Settings &amp; Tuning
          </h2>
          <div className="flex items-center gap-2">
            <button
              id="btn-play-settings-done"
              type="button"
              onClick={onClose}
              className="inline-flex h-8 items-center rounded-lg bg-zinc-100 px-3.5 text-xs font-semibold text-zinc-950 hover:bg-white"
            >
              Done
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-6">
          {/* 1. TUNING SECTION */}
          <section className="space-y-3.5">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                Tuning
              </h3>
              <p className="mt-0.5 text-xs text-zinc-400">
                Choose 4–9 strings, pick a preset (including 7-string Drop A),
                or tune any string manually.
              </p>
            </div>

            {/* Quick preset shortcuts */}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_TUNING_IDS.map((id) => {
                const preset = getTuningPresetById(id);
                if (!preset) return null;
                const active = tuning.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    aria-pressed={active}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors touch-manipulation ${
                      active
                        ? "border-emerald-400/70 bg-emerald-400/15 text-emerald-200"
                        : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
                    }`}
                  >
                    {preset.shortName}
                  </button>
                );
              })}
            </div>

            {/* Number of Strings & Preset combobox */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="tuning-string-count"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
                >
                  Number of Strings
                </label>
                <select
                  id="tuning-string-count"
                  value={tuning.stringCount}
                  onChange={(e) =>
                    handleSelectStringCount(
                      Number(e.target.value) as StringCount,
                    )
                  }
                  className="mt-1.5 h-10 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm font-medium text-zinc-100 focus:border-zinc-600 focus:outline-none"
                >
                  {STRING_COUNTS.map((cnt) => (
                    <option key={cnt} value={cnt}>
                      {cnt} Strings
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="tuning-preset-select"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
                >
                  Tuning Preset
                </label>
                <select
                  id="tuning-preset-select"
                  value={tuning.presetId}
                  onChange={(e) => handleSelectPreset(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm font-medium text-zinc-100 focus:border-zinc-600 focus:outline-none"
                >
                  {presetsForCount.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.description})
                    </option>
                  ))}
                  {tuning.customSaved && (
                    <option value="custom-saved">
                      Saved Custom: {tuning.customSaved.label}
                    </option>
                  )}
                  <option value="custom">Custom (manual)</option>
                </select>
              </div>
            </div>

            {/* Per-string tuners (Low to High) */}
            <div>
              <p className="mb-2 text-[11px] font-medium text-zinc-400">
                Strings (lowest / thickest to highest / thinnest) — click
                speaker to audition
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {tuning.midiNotes.map((midi, idx) => {
                  // Standard guitar numbering: highest string is String 1, lowest is String N
                  const guitarStringNumber = tuning.stringCount - idx;
                  const pc = midiToPitchClass(midi);
                  return (
                    <div
                      key={idx}
                      className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-semibold text-zinc-400">
                          String {guitarStringNumber}
                        </span>
                        <button
                          type="button"
                          onClick={() => onTestStringMidi(midi)}
                          aria-label={`Hear string ${guitarStringNumber} (${midiToNoteWithOctave(midi)})`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-emerald-300"
                        >
                          <Volume2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>

                      <select
                        aria-label={`String ${guitarStringNumber} note`}
                        value={pc}
                        onChange={(e) =>
                          handleChangeStringPc(
                            idx,
                            Number(e.target.value) as PitchClass,
                          )
                        }
                        className="h-8 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2 text-xs font-bold text-zinc-100"
                      >
                        {SHARP_NAMES.map((name, nPc) => (
                          <option key={nPc} value={nPc}>
                            {name}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => handleNudgeStringSemitone(idx, -1)}
                          aria-label={`Tune string ${guitarStringNumber} down a half step`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
                        >
                          <Minus className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <span className="font-mono text-[11px] font-semibold text-emerald-300">
                          {midiToNoteWithOctave(midi)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleNudgeStringSemitone(idx, 1)}
                          aria-label={`Tune string ${guitarStringNumber} up a half step`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSaveCustomTuning}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
              >
                {savedNotice ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Tuning saved
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    Save Tuning
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleResetTuning}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs font-medium text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset to Default (7-str Drop A)
              </button>
            </div>
          </section>

          {/* 2. FRETBOARD SECTION */}
          <section className="space-y-2.5 border-t border-zinc-800 pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
              Fretboard
            </h3>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="text-xs font-medium text-zinc-100">
                  Visible frets
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-400">
                  Show only the first 12 frets or the full 24-fret neck.
                </p>
              </div>
              <div
                role="group"
                aria-label="Visible frets"
                className="inline-flex shrink-0 items-center rounded-lg border border-zinc-800 bg-zinc-900 p-0.5"
              >
                {([12, 24] as const).map((count) => {
                  const active = display.fretCount === count;
                  return (
                    <button
                      key={count}
                      id={`btn-settings-frets-${count}`}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onUpdateDisplay({ fretCount: count })}
                      className={`h-7 rounded-md px-2.5 text-xs font-semibold transition-colors touch-manipulation ${
                        active
                          ? "bg-emerald-500/20 text-emerald-200 shadow-sm ring-1 ring-emerald-400/50"
                          : "text-zinc-400 hover:text-zinc-100"
                      }`}
                    >
                      {count} frets
                    </button>
                  );
                })}
              </div>
            </div>
            <ToggleRow
              label="Left-handed mode"
              description="Flip the fretboard so the nut is on the right."
              checked={display.leftHanded}
              onChange={(leftHanded) => onUpdateDisplay({ leftHanded })}
            />
            <ToggleRow
              label="Fret position dots"
              description={
                display.fretCount === 12
                  ? "Edge markers along frets 3, 5, 7, 9, and 12."
                  : "Edge markers along frets 3, 5, 7, 9, 12, 15, 17, 19, 21, and 24."
              }
              checked={display.showFretPositionDots}
              onChange={(showFretPositionDots) =>
                onUpdateDisplay({ showFretPositionDots })
              }
            />
            <ToggleRow
              label="Neck inlays"
              description="Pearl dots between the strings to anchor your eyes across the neck."
              checked={display.showNeckInlays}
              onChange={(showNeckInlays) => onUpdateDisplay({ showNeckInlays })}
            />
          </section>

          {/* 3. PALETTE SECTION */}
          <section className="space-y-3 border-t border-zinc-800 pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
              Palette
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {PALETTE_OPTIONS.map((p) => {
                const active = display.palette === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onUpdateDisplay({ palette: p.id })}
                    aria-pressed={active}
                    className={`flex flex-col items-center gap-2 rounded-xl border p-3 transition-colors ${
                      active
                        ? "border-emerald-400/70 bg-emerald-400/10 text-emerald-200"
                        : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700"
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      {p.swatches.map((hex, i) => (
                        <span
                          key={i}
                          className="h-3.5 w-3.5 rounded-[4px]"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <span className="text-xs font-semibold">{p.label}</span>
                  </button>
                );
              })}
            </div>

            <ToggleRow
              label="Colour by degree"
              description="Give every scale degree (1–7) its own colour in All view, and colour chord squares in Safe view."
              checked={display.colourByDegree}
              onChange={(colourByDegree) => onUpdateDisplay({ colourByDegree })}
            />
            <ToggleRow
              label="Money notes"
              description="Fill the notes that sound best on each backing chord."
              checked={display.moneyNotes}
              onChange={(moneyNotes) => onUpdateDisplay({ moneyNotes })}
            />
          </section>

          {/* 4. AUDIO & NOTE MIXER SECTION */}
          <section className="space-y-4 border-t border-zinc-800 pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
              Audio &amp; Note Mixer
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Chord sound
                </p>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {CHORD_SOUNDS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onUpdateMixer({ chordSound: s.id })}
                      className={`min-h-8 rounded-lg border text-xs font-medium ${
                        mixer.chordSound === s.id
                          ? s.id === "high-gain"
                            ? "border-amber-400/70 bg-amber-400/15 text-amber-200"
                            : "border-emerald-400/60 bg-emerald-400/15 text-emerald-200"
                          : "border-zinc-800 bg-zinc-950 text-zinc-300"
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Fretboard sound
                </p>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {FRETBOARD_SOUNDS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onUpdateMixer({ fretboardSound: s.id })}
                      className={`min-h-8 rounded-lg border text-xs font-medium ${
                        mixer.fretboardSound === s.id
                          ? s.id === "high-gain"
                            ? "border-amber-400/70 bg-amber-400/15 text-amber-200"
                            : "border-emerald-400/60 bg-emerald-400/15 text-emerald-200"
                          : "border-zinc-800 bg-zinc-950 text-zinc-300"
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="settings-reverb-mix" className="text-zinc-300">
                    Reverb Mix
                  </label>
                  <span className="font-mono text-zinc-400 tabular-nums">
                    {mixer.reverbMix}%
                  </span>
                </div>
                <input
                  id="settings-reverb-mix"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={mixer.reverbMix}
                  onChange={(e) =>
                    onUpdateMixer({ reverbMix: Number(e.target.value) })
                  }
                  className="calm-slider mt-1.5 w-full"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="settings-reverb-decay"
                    className="text-zinc-300"
                  >
                    Reverb Decay
                  </label>
                  <span className="font-mono text-zinc-400 tabular-nums">
                    {mixer.reverbDecay.toFixed(1)}s
                  </span>
                </div>
                <input
                  id="settings-reverb-decay"
                  type="range"
                  min={0.3}
                  max={4.0}
                  step={0.1}
                  value={mixer.reverbDecay}
                  onChange={(e) =>
                    onUpdateMixer({ reverbDecay: Number(e.target.value) })
                  }
                  className="calm-slider mt-1.5 w-full"
                />
              </div>
            </div>

            {/* Note Mixer */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5 space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Note Mixer
              </p>
              {noteMixerRows.map((row) => (
                <div key={row.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <label
                      htmlFor={`note-mixer-${row.key}`}
                      className="text-zinc-300"
                    >
                      {row.label}
                    </label>
                    <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                      {mixer.noteMixer[row.key]}%
                    </span>
                  </div>
                  <input
                    id={`note-mixer-${row.key}`}
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={mixer.noteMixer[row.key]}
                    onChange={(e) =>
                      onUpdateMixer({
                        noteMixer: {
                          ...mixer.noteMixer,
                          [row.key]: Number(e.target.value),
                        },
                      })
                    }
                    className="calm-slider w-full"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* 5. TIPS SECTION */}
          <section className="space-y-2.5 border-t border-zinc-800 pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
              Tips
            </h3>
            <ToggleRow
              label="Show tips"
              description="Small hints when you start out and when exploring chords."
              checked={display.showTips}
              onChange={(showTips) => onUpdateDisplay({ showTips })}
            />
            <div className="flex items-center justify-between rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3.5 py-2.5">
              <div>
                <p className="text-xs font-medium text-zinc-100">
                  Replay the guide
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-400">
                  Bring back the &ldquo;Start here&rdquo; chord hint on the Play
                  view.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onReplayGuide();
                  onClose();
                }}
                className="inline-flex h-8 items-center rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-semibold text-zinc-100 hover:bg-zinc-800"
              >
                Replay
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
