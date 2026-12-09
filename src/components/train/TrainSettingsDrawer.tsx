import { Volume2, X } from "lucide-react";
import type {
  EarTrainerInstrument,
  EarTrainerSettings,
} from "../../types/earTrainer";

const INSTRUMENTS: readonly {
  id: EarTrainerInstrument;
  label: string;
  desc: string;
}[] = [
  { id: "warm", label: "Warm Synth", desc: "Pure, balanced tone" },
  { id: "piano", label: "Piano", desc: "Clear acoustic partials" },
  { id: "guitar", label: "Guitar", desc: "Plucked nylon/steel feel" },
  { id: "high-gain", label: "High-Gain Metal", desc: "Distorted 4×12 amp tone" },
  { id: "flute", label: "Flute", desc: "Airy, vocal woodwind" },
  { id: "strings", label: "Strings", desc: "Bowed ensemble sustain" },
  { id: "choir", label: "Choir", desc: "Warm vocal vowel pad" },
];

export interface TrainSettingsPanelProps {
  settings: EarTrainerSettings;
  onUpdateSettings: (patch: Partial<EarTrainerSettings>) => void;
  onPreviewInstrument?: (instrument: EarTrainerInstrument) => void;
}

export function TrainSettingsPanel({
  settings,
  onUpdateSettings,
  onPreviewInstrument,
}: TrainSettingsPanelProps) {
  return (
    <div className="space-y-6">
      {/* Instrument Timbre */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Instrument Sound
          </h3>
          <span className="text-[11px] text-zinc-500">Tap to preview</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {INSTRUMENTS.map((inst) => {
            const active = settings.instrument === inst.id;
            return (
              <button
                key={inst.id}
                type="button"
                onClick={() => {
                  onUpdateSettings({ instrument: inst.id });
                  onPreviewInstrument?.(inst.id);
                }}
                className={`flex flex-col items-start rounded-2xl border p-3 text-left transition-colors touch-manipulation ${
                  active
                    ? "border-indigo-400/60 bg-indigo-500/15 text-zinc-100"
                    : "border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-700"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="text-xs font-semibold">{inst.label}</span>
                  <Volume2
                    className={`h-3.5 w-3.5 ${active ? "text-indigo-300" : "text-zinc-600"}`}
                  />
                </div>
                <span className="mt-0.5 text-[11px] text-zinc-500">
                  {inst.desc}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Drone & Audio Balance */}
      <section className="space-y-3 rounded-2xl border border-zinc-800/90 bg-zinc-900/50 p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Tonic Drone & Tuning
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <span className="block text-xs text-zinc-400 mb-1.5">
              Drone Voicing
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
              {(
                [
                  { id: "root-fifth", label: "Root + 5th" },
                  { id: "root-only", label: "Root Only" },
                  { id: "distorted-a", label: "High-Gain" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ droneMode: opt.id })}
                  className={`h-8 rounded-lg text-xs font-medium transition-colors ${
                    settings.droneMode === opt.id
                      ? opt.id === "distorted-a"
                        ? "bg-amber-400/20 text-amber-200"
                        : "bg-zinc-800 text-indigo-200"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs text-zinc-400 mb-1.5">
              Intonation
            </span>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
              {(
                [
                  { id: "equal", label: "12-TET" },
                  { id: "just", label: "Just Intonation" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ tuning: opt.id })}
                  className={`h-8 rounded-lg text-xs font-medium transition-colors ${
                    settings.tuning === opt.id
                      ? "bg-zinc-800 text-emerald-200"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Volume Sliders */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <label className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-300">Drone Level</span>
              <span className="tabular-nums text-zinc-500">
                {Math.round(settings.droneVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(settings.droneVolume * 100)}
              onChange={(e) =>
                onUpdateSettings({ droneVolume: Number(e.target.value) / 100 })
              }
              className="calm-slider w-full"
            />
          </label>

          <label className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-300">Prompt Note Level</span>
              <span className="tabular-nums text-zinc-500">
                {Math.round(settings.noteVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              value={Math.round(settings.noteVolume * 100)}
              onChange={(e) =>
                onUpdateSettings({ noteVolume: Number(e.target.value) / 100 })
              }
              className="calm-slider w-full"
            />
          </label>
        </div>
      </section>

      {/* Exercise Flow */}
      <section className="space-y-3.5 rounded-2xl border border-zinc-800/90 bg-zinc-900/50 p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Session & Melodies
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <span className="block text-xs text-zinc-400 mb-1.5">
              Questions per Session
            </span>
            <div className="grid grid-cols-5 gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
              {[10, 15, 20, 30, 0].map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => onUpdateSettings({ questionCount: count })}
                  className={`h-8 rounded-lg text-xs font-medium tabular-nums transition-colors ${
                    settings.questionCount === count
                      ? "bg-zinc-800 text-indigo-200"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {count === 0 ? "∞" : count}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs text-zinc-400 mb-1.5">
              Octave Range
            </span>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
              {([1, 2] as const).map((span) => (
                <button
                  key={span}
                  type="button"
                  onClick={() => onUpdateSettings({ octaveSpan: span })}
                  className={`h-8 rounded-lg text-xs font-medium transition-colors ${
                    settings.octaveSpan === span
                      ? "bg-zinc-800 text-indigo-200"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {span === 1 ? "1 Octave" : "2 Octaves"}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs text-zinc-400 mb-1.5">
              Melodies Length
            </span>
            <div className="grid grid-cols-4 gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
              {[2, 3, 4, 5].map((len) => (
                <button
                  key={len}
                  type="button"
                  onClick={() => onUpdateSettings({ melodyLength: len })}
                  className={`h-8 rounded-lg text-xs font-medium tabular-nums transition-colors ${
                    settings.melodyLength === len
                      ? "bg-zinc-800 text-sky-200"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {len} notes
                </button>
              ))}
            </div>
          </div>

          <label className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Melody Tempo</span>
              <span className="tabular-nums text-zinc-300">
                {settings.melodyTempoBpm} BPM
              </span>
            </div>
            <input
              type="range"
              min={68}
              max={145}
              step={2}
              value={settings.melodyTempoBpm}
              onChange={(e) =>
                onUpdateSettings({ melodyTempoBpm: Number(e.target.value) })
              }
              className="calm-slider w-full"
            />
          </label>
        </div>

        <div className="space-y-2 pt-1">
          <ToggleRow
            label="Auto-advance on correct answer"
            description="Skip manual swipe when you nail the degree"
            checked={settings.autoAdvanceOnCorrect}
            onChange={(val) => onUpdateSettings({ autoAdvanceOnCorrect: val })}
          />
          <ToggleRow
            label="Show feeling-state descriptors"
            description="Display emotional keywords (e.g., warm · glowing) after reveal"
            checked={settings.showFeelingHints}
            onChange={(val) => onUpdateSettings({ showFeelingHints: val })}
          />
          <ToggleRow
            label="Play tonic cadence on key change"
            description="Gentle 1–5–1 anchor when switching keys"
            checked={settings.playCadenceOnKeyChange}
            onChange={(val) =>
              onUpdateSettings({ playCadenceOnKeyChange: val })
            }
          />
        </div>
      </section>

      {/* Voice & Pocket Mode Settings */}
      <section className="space-y-3.5 rounded-2xl border border-zinc-800/90 bg-zinc-900/50 p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Voice & Pocket Mode
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <span className="block text-xs text-zinc-400 mb-1.5">
              Voice Pitch Tolerance
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
              {[
                { cents: 25, label: "±25¢ Strict" },
                { cents: 35, label: "±35¢ Std" },
                { cents: 45, label: "±45¢ Easy" },
              ].map((opt) => (
                <button
                  key={opt.cents}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ voiceToleranceCents: opt.cents })
                  }
                  className={`h-8 rounded-lg text-[11px] font-medium transition-colors ${
                    settings.voiceToleranceCents === opt.cents
                      ? "bg-zinc-800 text-purple-200"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs text-zinc-400 mb-1.5">
              Pocket Think Pause
            </span>
            <div className="grid grid-cols-4 gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
              {[2, 3, 4, 5].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onUpdateSettings({ pocketThinkSeconds: sec })}
                  className={`h-8 rounded-lg text-xs font-medium tabular-nums transition-colors ${
                    settings.pocketThinkSeconds === sec
                      ? "bg-zinc-800 text-cyan-200"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs text-zinc-400 mb-1.5">
              Pocket Key Rotation (in Random Key)
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
              {[
                { val: 0, label: "Stay" },
                { val: 5, label: "Every 5" },
                { val: 10, label: "Every 10" },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ pocketAutoRotateKeyEvery: opt.val })
                  }
                  className={`h-8 rounded-lg text-xs font-medium transition-colors ${
                    settings.pocketAutoRotateKeyEvery === opt.val
                      ? "bg-zinc-800 text-cyan-200"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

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
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/70 px-3.5 py-2.5 text-left transition-colors hover:border-zinc-700"
    >
      <div className="min-w-0">
        <div className="text-xs font-medium text-zinc-200">{label}</div>
        <div className="text-[11px] text-zinc-500">{description}</div>
      </div>
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
          checked ? "bg-indigo-500" : "bg-zinc-700"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-4" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  );
}

export function TrainSettingsModal({
  isOpen,
  settings,
  onUpdateSettings,
  onPreviewInstrument,
  onClose,
}: TrainSettingsPanelProps & {
  isOpen: boolean;
  onClose: () => void;
}) {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ear trainer settings"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88dvh] w-full max-w-2xl flex-col rounded-t-3xl sm:rounded-3xl border border-zinc-800 bg-zinc-950 shadow-2xl animate-slide-up">
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              Sound & Exercise Settings
            </h2>
            <p className="text-xs text-zinc-400">
              Tune the drone, instrument timbre, and session pace
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <TrainSettingsPanel
            settings={settings}
            onUpdateSettings={onUpdateSettings}
            onPreviewInstrument={onPreviewInstrument}
          />
        </div>
      </div>
    </div>
  );
}
