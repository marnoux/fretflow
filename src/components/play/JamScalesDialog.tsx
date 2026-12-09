import { useEffect } from "react";
import { Check, Music, X } from "lucide-react";
import type { PitchClass, ScaleDefinition } from "../../types/scalePlayer";
import { formatRootName } from "../../utils/musicTheory";

interface JamScalesDialogProps {
  isOpen: boolean;
  rootPc: PitchClass;
  mainScale: ScaleDefinition;
  activeJamScaleId: string | null;
  progressionName: string;
  compatibleScales: ScaleDefinition[];
  onClose: () => void;
  onSelectJamScale: (scaleId: string | null) => void;
}

export function JamScalesDialog({
  isOpen,
  rootPc,
  mainScale,
  activeJamScaleId,
  progressionName,
  compatibleScales,
  onClose,
  onSelectJamScale,
}: JamScalesDialogProps) {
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

  const activeEffectiveId = activeJamScaleId ?? mainScale.id;
  const rootLabel = formatRootName(rootPc, mainScale);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="jam-scales-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-5 shadow-2xl animate-slide-up">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Music className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <h2
                id="jam-scales-title"
                className="text-base font-semibold text-zinc-100"
              >
                Compatible Scales
              </h2>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Play over{" "}
              <span className="font-medium text-zinc-200">
                {progressionName}
              </span>{" "}
              — the chords stay on{" "}
              <span className="font-medium text-zinc-200">
                {rootLabel} {mainScale.name}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close compatible scales"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 max-h-80 space-y-1.5 overflow-y-auto pr-0.5">
          {compatibleScales.map((scale) => {
            const isMain = scale.id === mainScale.id;
            const selected = scale.id === activeEffectiveId;
            return (
              <button
                key={scale.id}
                type="button"
                onClick={() => {
                  onSelectJamScale(isMain ? null : scale.id);
                  onClose();
                }}
                className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors touch-manipulation ${
                  selected
                    ? "border-emerald-400/60 bg-emerald-400/12 text-emerald-200"
                    : "border-zinc-800 bg-zinc-950/70 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800/80"
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">
                      {formatRootName(rootPc, scale)} {scale.name}
                    </span>
                    {isMain && (
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                        Main
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    {scale.description}
                  </p>
                </div>
                {selected && (
                  <Check
                    className="h-4 w-4 shrink-0 text-emerald-400"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        <p className="mt-3 text-[11px] text-zinc-500">
          Tip: Press <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-zinc-300">C</kbd> /{" "}
          <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-zinc-300">X</kbd> to cycle compatible jam scales while playing.
        </p>
      </div>
    </div>
  );
}
