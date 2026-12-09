import { FolderKanban, Mic, Music2, Timer } from "lucide-react";
import type { MobileTab } from "../../types/practice";

interface MobileTabNavProps {
  activeTab: MobileTab;
  onSelectTab: (tab: MobileTab) => void;
  riffCount: number;
  pinnedCount: number;
}

export function MobileTabNav({
  activeTab,
  onSelectTab,
  riffCount,
  pinnedCount,
}: MobileTabNavProps) {
  const tabs: {
    id: MobileTab;
    label: string;
    badge?: number;
    icon: typeof Timer;
  }[] = [
    { id: "play", label: "Play", icon: Music2 },
    { id: "practice", label: "Practice", icon: Timer },
    {
      id: "projects",
      label: "Projects",
      badge: pinnedCount,
      icon: FolderKanban,
    },
    { id: "riffs", label: "Riffs", badge: riffCount, icon: Mic },
  ];

  return (
    <nav
      aria-label="Mobile workspace sections"
      className="grid grid-cols-4 border-t border-zinc-800/80 px-2 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))]"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            id={`mobile-tab-${tab.id}`}
            type="button"
            onClick={() => onSelectTab(tab.id)}
            aria-current={isActive ? "page" : undefined}
            className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl text-xs font-medium transition-colors touch-manipulation ${
              isActive ? "text-amber-300" : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span>{tab.label}</span>
            {tab.badge !== undefined && tab.badge > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                  isActive
                    ? "bg-amber-400/20 text-amber-300"
                    : "bg-zinc-800 text-zinc-400"
                }`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
