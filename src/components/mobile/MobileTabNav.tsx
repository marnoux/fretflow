import { Ear, FolderKanban, Mic, Music2, Timer } from "lucide-react";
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
    activeColor: string;
  }[] = [
    { id: "play", label: "Play", icon: Music2, activeColor: "text-emerald-300" },
    { id: "train", label: "Train", icon: Ear, activeColor: "text-indigo-300" },
    {
      id: "practice",
      label: "Practice",
      icon: Timer,
      activeColor: "text-amber-300",
    },
    {
      id: "projects",
      label: "Projects",
      badge: pinnedCount,
      icon: FolderKanban,
      activeColor: "text-amber-300",
    },
    {
      id: "riffs",
      label: "Riffs",
      badge: riffCount,
      icon: Mic,
      activeColor: "text-amber-300",
    },
  ];

  return (
    <nav
      aria-label="Mobile workspace sections"
      className="grid grid-cols-5 border-t border-zinc-800/80 px-1.5 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))]"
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
            className={`relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium transition-colors touch-manipulation ${
              isActive
                ? tab.activeColor
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <span className="relative inline-flex">
              <Icon className="h-4 w-4" aria-hidden="true" />
              {tab.badge !== undefined && tab.badge > 0 && (
                <span
                  className={`absolute -right-2.5 -top-1.5 rounded-full px-1 text-[9px] leading-tight tabular-nums ${
                    isActive
                      ? "bg-amber-400/20 text-amber-300"
                      : "bg-zinc-800 text-zinc-400"
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </span>
            <span>{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
