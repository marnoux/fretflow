import { useEffect } from "react";
import { X } from "lucide-react";
import type { BassMode, ChordVoicing } from "../../types/scalePlayer";

interface VoicingSettingsPopoverProps {
  isOpen: boolean;
  voicing: ChordVoicing;
  bassMode: BassMode;
  onClose: () => void;
  onChangeVoicing: (voicing: ChordVoicing) => void;
  onChangeBassMode: (bassMode: BassMode) => void;
}

const VOICING_OPTIONS: readonly {
  id: ChordVoicing;
  label: string;
  desc: string;
}[] = [
  { id: "drone", label: "1 · Drone", desc: "Root pedal only" },
  { id: "power", label: "5 · Drop Barre", desc: "1-finger power chord (7–6–5)" },
  { id: "triad", label: "3 · Triad", desc: "Root, 3rd & 5th" },
  { id: "seventh", label: "7 · 7th", desc: "Rich 4-note 7th chords" },
];

const BASS_OPTIONS: readonly { id: BassMode; label: string; desc: string }[] = [
  { id: "none", label: "No", desc: "Chords only" },
  { id: "static", label: "Static", desc: "Pedal on scale root" },
  { id: "follow", label: "Follow chords", desc: "Moves with each chord" },
];

export function VoicingSettingsPopover({
  isOpen,
  voicing,
  bassMode,
  onClose,
  onChangeVoicing,
  onChangeBassMode,
}: VoicingSettingsPopoverProps) {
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
      aria-label="Chord and bass settings"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/75 p-0 sm:p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl animate-slide-up">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-zinc-100">
            Chord &amp; Bass
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chord and bass settings"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Chord
          </p>
          <div className="mt-2 space-y-1.5">
            {VOICING_OPTIONS.map((opt) => {
              const active = voicing === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeVoicing(opt.id)}
                  aria-pressed={active}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-colors touch-manipulation ${
                    active
                      ? opt.id === "seventh"
                        ? "border-purple-400/60 bg-purple-500/15 text-purple-200"
                        : opt.id === "power"
                          ? "border-amber-400/70 bg-amber-500/15 text-amber-200"
                          : "border-emerald-400/60 bg-emerald-400/15 text-emerald-200"
                      : "border-zinc-800 bg-zinc-950 text-zinc-200 hover:border-zinc-700"
                  }`}
                >
                  <span className="text-xs font-semibold">{opt.label}</span>
                  <span className="text-[11px] text-zinc-400">{opt.desc}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Bass
          </p>
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {BASS_OPTIONS.map((opt) => {
              const active = bassMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeBassMode(opt.id)}
                  aria-pressed={active}
                  title={opt.desc}
                  className={`min-h-10 rounded-xl border px-2 text-xs font-medium transition-colors touch-manipulation ${
                    active
                      ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-200"
                      : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-zinc-500">
            {BASS_OPTIONS.find((b) => b.id === bassMode)?.desc}
          </p>
        </div>
      </div>
    </div>
  );
}
