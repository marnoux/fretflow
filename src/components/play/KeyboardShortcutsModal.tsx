import { useEffect } from "react";
import { Keyboard, X } from "lucide-react";

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const PLAY_SHORTCUTS: readonly { label: string; keys: string }[] = [
  { label: "Play / stop progression", keys: "Space" },
  { label: "Play a chord", keys: "1 – 7" },
  { label: "Chord 1 / 2, bass up", keys: "8 / 9" },
  { label: "Stop all audio", keys: "0" },
  { label: "Play / pause progression", keys: "Enter" },
  { label: "Key down / up", keys: "← →" },
  { label: "Key and scale selector", keys: "R" },
  { label: "Next / previous jam scale", keys: "C / X" },
  { label: "Chord / Safe / All view", keys: "S" },
  { label: "Drone / power / triad / 7th", keys: "T" },
  { label: "Metronome / beat", keys: "M" },
  { label: "Lock the neck", keys: "L" },
  { label: "2D / 3D player's view", keys: "P" },
  { label: "Surprise me", keys: "D" },
];

const GENERAL_SHORTCUTS: readonly { label: string; keys: string }[] = [
  { label: "Mixer", keys: "V" },
  { label: "Shortcuts", keys: "?" },
  { label: "Close drawer / modal", keys: "Esc" },
];

export function KeyboardShortcutsModal({
  isOpen,
  onClose,
}: KeyboardShortcutsModalProps) {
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
      aria-label="Keyboard shortcuts"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/75 p-0 sm:p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-t-2xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl max-h-[88dvh] overflow-y-auto animate-slide-up">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Keyboard
              className="h-4 w-4 text-emerald-400"
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold text-zinc-100">
              Keyboard shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-5">
          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Play
            </h3>
            <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {PLAY_SHORTCUTS.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/70 px-3 py-2 text-xs"
                >
                  <span className="text-zinc-300">{item.label}</span>
                  <kbd className="shrink-0 rounded-md border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-zinc-100">
                    {item.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Panels &amp; Controls
            </h3>
            <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {GENERAL_SHORTCUTS.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/70 px-3 py-2 text-xs"
                >
                  <span className="text-zinc-300">{item.label}</span>
                  <kbd className="shrink-0 rounded-md border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-zinc-100">
                    {item.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
