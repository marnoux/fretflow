import { Flame } from "lucide-react";
import type { MasteryFlames } from "../../types/earTrainer";

interface FlameBadgeProps {
  flames: MasteryFlames;
  size?: "sm" | "md";
}

/**
 * 3-flame mastery indicator matching Sonofield's mode/level mastery display.
 */
export function FlameBadge({ flames, size = "sm" }: FlameBadgeProps) {
  const iconClass = size === "md" ? "h-4 w-4" : "h-3.5 w-3.5";

  return (
    <span
      aria-label={`${flames} of 3 mastery flames`}
      className="inline-flex items-center gap-0.5"
    >
      {([1, 2, 3] as const).map((idx) => {
        const lit = flames >= idx;
        return (
          <Flame
            key={idx}
            className={`${iconClass} transition-colors ${
              lit
                ? idx === 3
                  ? "text-amber-300 fill-amber-400/90 drop-shadow-[0_0_6px_rgba(251,191,36,0.55)]"
                  : "text-orange-400 fill-orange-400/80"
                : "text-zinc-700"
            }`}
            aria-hidden="true"
          />
        );
      })}
    </span>
  );
}
