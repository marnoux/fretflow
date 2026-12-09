import { useEffect, useRef } from "react";
import { Hand, Minus, Play, Plus, Square, X } from "lucide-react";
import type { BeatSoundMode, PlayTimeSignature } from "../../types/scalePlayer";
import { PLAY_TIME_SIGNATURES } from "../../utils/musicTheory";
import { METAL_GROOVES } from "../../utils/metalGrooves";

interface BeatSettingsPopoverProps {
  isOpen: boolean;
  isBeatPlaying: boolean;
  beatSound: BeatSoundMode;
  bpm: number;
  timeSignature: PlayTimeSignature;
  barsPerChord: number;
  onClose: () => void;
  onToggleBeat: () => void;
  onChangeBeatSound: (sound: BeatSoundMode) => void;
  onChangeBpm: (bpm: number) => void;
  onTapTempo: () => void;
  onChangeTimeSignature: (sig: PlayTimeSignature) => void;
  onChangeBarsPerChord: (bars: number) => void;
}

const SOUND_OPTIONS: readonly { id: BeatSoundMode; label: string }[] = [
  { id: "click", label: "Click" },
  { id: "groove-4-4", label: "Groove 4/4" },
  { id: "groove-6-8", label: "Groove 6/8" },
  { id: "groove-7-4", label: "Groove 7/4" },
];

export function BeatSettingsPopover({
  isOpen,
  isBeatPlaying,
  beatSound,
  bpm,
  timeSignature,
  barsPerChord,
  onClose,
  onToggleBeat,
  onChangeBeatSound,
  onChangeBpm,
  onTapTempo,
  onChangeTimeSignature,
  onChangeBarsPerChord,
}: BeatSettingsPopoverProps) {
  const ref = useRef<HTMLDivElement | null>(null);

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
      aria-label="Beat settings"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/75 p-0 sm:p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl animate-slide-up"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-zinc-100">Beat</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleBeat}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                isBeatPlaying
                  ? "bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
                  : "border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
              }`}
            >
              {isBeatPlaying ? (
                <>
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                  Stop beat
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                  Start beat
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close beat settings"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Sound */}
        <div className="mt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Standard
          </p>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {SOUND_OPTIONS.map((opt) => {
              const active = beatSound === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeBeatSound(opt.id)}
                  aria-pressed={active}
                  className={`min-h-9 rounded-xl border text-xs font-medium transition-colors touch-manipulation ${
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
        </div>

        {/* Metal Drum Grooves */}
        <div className="mt-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300/90">
            Metal Grooves (4/4)
          </p>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {METAL_GROOVES.map((g) => {
              const active = beatSound === g.id;
              return (
                <button
                  key={g.id}
                  id={`btn-beat-${g.id}`}
                  type="button"
                  title={g.description}
                  onClick={() => onChangeBeatSound(g.id)}
                  aria-pressed={active}
                  className={`min-h-9 rounded-xl border px-2 text-xs font-medium transition-colors touch-manipulation ${
                    active
                      ? "border-amber-400/70 bg-amber-400/15 text-amber-200"
                      : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
                  }`}
                >
                  {g.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* BPM + Tap tempo */}
        <div className="mt-4">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="play-bpm-slider"
              className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
            >
              BPM
            </label>
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-bold text-zinc-100 tabular-nums">
                {bpm} BPM
              </span>
              <button
                id="btn-play-tap-tempo"
                type="button"
                onClick={onTapTempo}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 text-xs font-medium text-zinc-200 hover:border-amber-400/50 hover:text-amber-200 active:scale-95 touch-manipulation"
                title="Tap repeatedly to set tempo"
              >
                <Hand className="h-3.5 w-3.5" aria-hidden="true" />
                Tap
              </button>
            </div>
          </div>

          <input
            id="play-bpm-slider"
            type="range"
            min={60}
            max={200}
            step={1}
            value={Math.max(60, Math.min(200, bpm))}
            onChange={(e) => onChangeBpm(Number(e.target.value))}
            className="calm-slider mt-2.5 w-full"
          />
          <div className="mt-1 flex justify-between text-[10px] font-mono text-zinc-500">
            <span>60</span>
            <span>135</span>
            <span>200</span>
          </div>
        </div>

        {/* Time Signature */}
        <div className="mt-4">
          <label
            htmlFor="play-time-signature"
            className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
          >
            Time Signature
          </label>
          <select
            id="play-time-signature"
            value={timeSignature}
            onChange={(e) =>
              onChangeTimeSignature(e.target.value as PlayTimeSignature)
            }
            className="mt-1.5 h-10 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm font-medium text-zinc-100 focus:border-zinc-600 focus:outline-none"
          >
            {PLAY_TIME_SIGNATURES.map((sig) => (
              <option key={sig} value={sig}>
                {sig}
              </option>
            ))}
          </select>
        </div>

        {/* Change chord every */}
        <div className="mt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Change chord every
          </p>
          <div className="mt-2 flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-2 py-1.5">
            <button
              type="button"
              onClick={() => onChangeBarsPerChord(Math.max(1, barsPerChord - 1))}
              disabled={barsPerChord <= 1}
              aria-label="Fewer bars per chord"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="text-sm font-semibold text-zinc-100 tabular-nums">
              {barsPerChord} {barsPerChord === 1 ? "bar" : "bars"}
            </span>
            <button
              type="button"
              onClick={() =>
                onChangeBarsPerChord(Math.min(16, barsPerChord + 1))
              }
              disabled={barsPerChord >= 16}
              aria-label="More bars per chord"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
