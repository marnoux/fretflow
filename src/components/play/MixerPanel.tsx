import { useEffect } from "react";
import { RotateCcw, Sliders, Volume2, VolumeX, X } from "lucide-react";
import type {
  ChordSoundPreset,
  FretboardSoundPreset,
  MixerState,
} from "../../types/scalePlayer";

interface MixerPanelProps {
  isOpen: boolean;
  mixer: MixerState;
  onClose: () => void;
  onUpdateMixer: (partial: Partial<MixerState>) => void;
  onResetLevels: () => void;
  onOpenAllSettings: () => void;
}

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

function formatDb(db: number): string {
  if (db <= -36) return "-∞ dB";
  return `${db > 0 ? "+" : ""}${db} dB`;
}

export function MixerPanel({
  isOpen,
  mixer,
  onClose,
  onUpdateMixer,
  onResetLevels,
  onOpenAllSettings,
}: MixerPanelProps) {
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

  const channels: {
    id: string;
    label: string;
    db: number;
    muted: boolean;
    onChangeDb: (val: number) => void;
    onToggleMute: () => void;
  }[] = [
    {
      id: "chords",
      label: "Chords",
      db: mixer.chordsDb,
      muted: mixer.chordsMuted,
      onChangeDb: (val) => onUpdateMixer({ chordsDb: val }),
      onToggleMute: () => onUpdateMixer({ chordsMuted: !mixer.chordsMuted }),
    },
    {
      id: "fretboard",
      label: "Fretboard notes",
      db: mixer.fretboardDb,
      muted: mixer.fretboardMuted,
      onChangeDb: (val) => onUpdateMixer({ fretboardDb: val }),
      onToggleMute: () =>
        onUpdateMixer({ fretboardMuted: !mixer.fretboardMuted }),
    },
    {
      id: "beat",
      label: "Beat",
      db: mixer.beatDb,
      muted: mixer.beatMuted,
      onChangeDb: (val) => onUpdateMixer({ beatDb: val }),
      onToggleMute: () => onUpdateMixer({ beatMuted: !mixer.beatMuted }),
    },
    {
      id: "master",
      label: "Master volume",
      db: mixer.masterDb,
      muted: mixer.masterMuted,
      onChangeDb: (val) => onUpdateMixer({ masterDb: val }),
      onToggleMute: () => onUpdateMixer({ masterMuted: !mixer.masterMuted }),
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mixer"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/75 p-0 sm:p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-t-2xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl max-h-[90dvh] overflow-y-auto animate-slide-up">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <h2 className="text-base font-semibold text-zinc-100">Mixer</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close mixer"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* 4 Volume channels */}
        <div className="mt-4 space-y-3.5">
          {channels.map((ch) => (
            <div key={ch.id} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={`mixer-${ch.id}`}
                  className="text-xs font-medium text-zinc-200"
                >
                  {ch.label}
                </label>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                    {ch.muted ? "Muted" : formatDb(ch.db)}
                  </span>
                  <button
                    type="button"
                    onClick={ch.onToggleMute}
                    aria-label={`Mute ${ch.label}`}
                    aria-pressed={ch.muted}
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${
                      ch.muted
                        ? "border-rose-500/50 bg-rose-500/15 text-rose-300"
                        : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100"
                    }`}
                  >
                    {ch.muted ? (
                      <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
              <input
                id={`mixer-${ch.id}`}
                type="range"
                min={-36}
                max={6}
                step={1}
                value={ch.db}
                onChange={(e) => ch.onChangeDb(Number(e.target.value))}
                className="calm-slider w-full"
              />
            </div>
          ))}
        </div>

        {/* Sound selectors */}
        <div className="mt-5 space-y-3.5 border-t border-zinc-800 pt-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Chord sound
            </p>
            <div className="mt-2 grid grid-cols-3 sm:grid-cols-5 gap-1.5">
              {CHORD_SOUNDS.map((s) => {
                const active = mixer.chordSound === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onUpdateMixer({ chordSound: s.id })}
                    aria-pressed={active}
                    className={`min-h-9 rounded-xl border px-1 text-xs font-medium transition-colors ${
                      active
                        ? s.id === "high-gain"
                          ? "border-amber-400/70 bg-amber-400/15 text-amber-200"
                          : "border-emerald-400/60 bg-emerald-400/15 text-emerald-200"
                        : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700"
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Fretboard sound
            </p>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {FRETBOARD_SOUNDS.map((s) => {
                const active = mixer.fretboardSound === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onUpdateMixer({ fretboardSound: s.id })}
                    aria-pressed={active}
                    className={`min-h-9 rounded-xl border text-xs font-medium transition-colors ${
                      active
                        ? s.id === "high-gain"
                          ? "border-amber-400/70 bg-amber-400/15 text-amber-200"
                          : "border-emerald-400/60 bg-emerald-400/15 text-emerald-200"
                        : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700"
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Reverb */}
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="mixer-reverb"
                className="text-xs font-medium text-zinc-200"
              >
                Reverb
              </label>
              <span className="font-mono text-xs text-zinc-400 tabular-nums">
                {mixer.reverbMix}%
              </span>
            </div>
            <input
              id="mixer-reverb"
              type="range"
              min={0}
              max={100}
              step={1}
              value={mixer.reverbMix}
              onChange={(e) =>
                onUpdateMixer({ reverbMix: Number(e.target.value) })
              }
              className="calm-slider mt-2 w-full"
            />
          </div>
        </div>

        {/* Footer actions */}
        <div className="mt-5 flex items-center justify-between gap-2 border-t border-zinc-800 pt-4">
          <button
            type="button"
            onClick={onResetLevels}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs font-medium text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset levels
          </button>

          <button
            id="btn-mixer-all-settings"
            type="button"
            onClick={() => {
              onClose();
              onOpenAllSettings();
            }}
            className="inline-flex h-9 items-center rounded-xl bg-zinc-100 px-3.5 text-xs font-semibold text-zinc-950 hover:bg-white"
          >
            All settings (Tuning &amp; Display)
          </button>
        </div>
      </div>
    </div>
  );
}
