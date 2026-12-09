import { Volume2 } from "lucide-react";
import type { ScaleDegreeSemitone } from "../../types/earTrainer";
import { SCALE_DEGREES_BY_SEMITONE } from "../../utils/earTrainerTheory";

export interface DegreePillProps {
  semitone: ScaleDegreeSemitone;
  status?: "neutral" | "correct" | "incorrect" | "active";
  noteName?: string;
  size?: "sm" | "md" | "lg";
  onPlay?: () => void;
}

export function DegreePill({
  semitone,
  status = "neutral",
  noteName,
  size = "md",
  onPlay,
}: DegreePillProps) {
  const meta = SCALE_DEGREES_BY_SEMITONE[semitone];

  const sizeClass =
    size === "sm"
      ? "h-7 min-w-[2.1rem] px-2 text-xs gap-1"
      : size === "lg"
        ? "h-11 min-w-[3.25rem] px-3.5 text-base gap-2"
        : "h-9 min-w-[2.6rem] px-2.5 text-sm gap-1.5";

  let borderColor = `${meta.color}85`;
  let bg = `${meta.color}22`;
  let textColor = "#f4f4f5";
  let shadow = "none";

  if (status === "correct") {
    borderColor = "#22c55e";
    bg = "rgba(34,197,94,0.22)";
    textColor = "#dcfce7";
    shadow = "0 0 12px rgba(34,197,94,0.3)";
  } else if (status === "incorrect") {
    borderColor = "#ef4444";
    bg = "rgba(239,68,68,0.22)";
    textColor = "#fee2e2";
    shadow = "0 0 12px rgba(239,68,68,0.25)";
  } else if (status === "active") {
    borderColor = meta.color;
    bg = `${meta.color}40`;
    textColor = "#ffffff";
    shadow = `0 0 14px ${meta.glow}`;
  }

  const content = (
    <>
      <span
        className="h-2 w-2 rounded-full shrink-0"
        style={{
          backgroundColor:
            status === "correct"
              ? "#22c55e"
              : status === "incorrect"
                ? "#ef4444"
                : meta.color,
        }}
      />
      <span className="font-semibold tracking-tight">{meta.label}</span>
      {noteName && (
        <span className="text-[11px] font-normal opacity-75">{noteName}</span>
      )}
      {onPlay && <Volume2 className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />}
    </>
  );

  if (onPlay) {
    return (
      <button
        type="button"
        onClick={onPlay}
        title={`Replay degree ${meta.label}`}
        className={`inline-flex items-center justify-center rounded-full border font-medium transition-transform hover:scale-105 active:scale-95 touch-manipulation ${sizeClass}`}
        style={{
          borderColor,
          backgroundColor: bg,
          color: textColor,
          boxShadow: shadow,
        }}
      >
        {content}
      </button>
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full border font-medium ${sizeClass}`}
      style={{
        borderColor,
        backgroundColor: bg,
        color: textColor,
        boxShadow: shadow,
      }}
    >
      {content}
    </span>
  );
}
