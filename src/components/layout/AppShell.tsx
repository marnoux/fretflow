import type { ReactNode } from "react";
import {
  BookMarked,
  Clock,
  Cloud,
  CloudAlert,
  CloudOff,
  Download,
  Ear,
  Loader2,
  Music2,
  Settings,
  Sun,
  Timer,
  WifiOff,
} from "lucide-react";
import type { MobileTab } from "../../types/practice";
import type { SyncStatus } from "../../context/PracticeContext";
import { formatCompactHeaderTime } from "../../utils/featureUsage";

interface AppShellProps {
  isOnline: boolean;
  isWakeLocked: boolean;
  canPromptInstall: boolean;
  storageWarning: string | null;
  syncStatus: SyncStatus;
  syncMessage: string | null;
  userEmail: string;
  userName: string;
  activeMobileTab: MobileTab;
  todayPracticeSeconds: number;
  isPracticeRecording: boolean;
  onSelectWorkspaceTab: (tab: MobileTab) => void;
  onPromptInstall: () => void;
  onOpenPracticeStats: () => void;
  onOpenQuickLog: () => void;
  onOpenSettings: () => void;
  onRefreshSync: () => void;
  topBanner?: ReactNode;
  playWorkspaceSlot: ReactNode;
  trainWorkspaceSlot: ReactNode;
  heroSlot: ReactNode;
  practiceMenuSlot: ReactNode;
  leftColumnSlot: ReactNode;
  rightColumnSlot: ReactNode;
  mobileProjectsSlot: ReactNode;
  mobileRiffsSlot: ReactNode;
  mobileBottomDock: ReactNode;
}

/**
 * Responsive application shell:
 * - Play mode: Full-width interactive Scale Player fretboard & chord deck.
 * - Practice mode:
 *   - Desktop (lg+): Calm 2-column workspace (left: Timer + Tempo/Ladder; right: Projects + Polish + Riffs).
 *   - Mobile (<lg): Single-screen tab switcher with thumb-zone bottom dock and safe-area padding.
 */
export function AppShell({
  isOnline,
  isWakeLocked,
  canPromptInstall,
  storageWarning,
  syncStatus,
  syncMessage,
  userEmail,
  userName,
  activeMobileTab,
  todayPracticeSeconds,
  isPracticeRecording,
  onSelectWorkspaceTab,
  onPromptInstall,
  onOpenPracticeStats,
  onOpenQuickLog,
  onOpenSettings,
  onRefreshSync,
  topBanner,
  playWorkspaceSlot,
  trainWorkspaceSlot,
  heroSlot,
  practiceMenuSlot,
  leftColumnSlot,
  rightColumnSlot,
  mobileProjectsSlot,
  mobileRiffsSlot,
  mobileBottomDock,
}: AppShellProps) {
  const isPlayView = activeMobileTab === "play";
  const isTrainView = activeMobileTab === "train";
  const isPracticeView = !isPlayView && !isTrainView;
  const compactTodayTime = formatCompactHeaderTime(todayPracticeSeconds);

  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-100 overscroll-y-none flex flex-col">
      {/* Sticky calm header with top safe-area inset */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md pt-[env(safe-area-inset-top)]">
        <div
          className={`mx-auto flex h-14 items-center justify-between gap-2 px-4 sm:px-6 ${
            isPlayView ? "max-w-7xl" : "max-w-6xl"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icon.svg"
              alt=""
              className="h-7 w-7 shrink-0 rounded-lg"
            />
            <span className="truncate text-sm sm:text-base font-semibold tracking-tight text-zinc-100">
              FretFlow
            </span>

            {!isOnline ? (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/30 bg-teal-400/10 px-2.5 py-0.5 text-[11px] font-medium text-teal-300"
              >
                <WifiOff className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">
                  Offline — cached locally
                </span>
                <span className="sm:hidden">Offline</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={onRefreshSync}
                title={`PocketBase sync (${userName || userEmail}) — click to refresh`}
                className={`hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                  syncStatus === "error"
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                    : syncStatus === "offline"
                      ? "border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                      : "border-zinc-800 bg-zinc-900/90 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                }`}
              >
                {syncStatus === "syncing" || syncStatus === "loading" ? (
                  <>
                    <Loader2
                      className="h-3 w-3 shrink-0 animate-spin text-amber-400"
                      aria-hidden="true"
                    />
                    <span>Syncing</span>
                  </>
                ) : syncStatus === "error" ? (
                  <>
                    <CloudAlert
                      className="h-3 w-3 shrink-0 text-amber-400"
                      aria-hidden="true"
                    />
                    <span>Sync issue</span>
                  </>
                ) : syncStatus === "offline" ? (
                  <>
                    <CloudOff
                      className="h-3 w-3 shrink-0 text-zinc-400"
                      aria-hidden="true"
                    />
                    <span>Cached</span>
                  </>
                ) : (
                  <>
                    <Cloud
                      className="h-3 w-3 shrink-0 text-teal-400"
                      aria-hidden="true"
                    />
                    <span>Synced</span>
                  </>
                )}
              </button>
            )}

            {isWakeLocked && (
              <span
                title="Screen Wake Lock active during practice"
                className="hidden md:inline-flex items-center gap-1 rounded-full bg-zinc-900 border border-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400"
              >
                <Sun className="h-3 w-3 text-amber-400" aria-hidden="true" />
                Screen awake
              </span>
            )}
          </div>

          {/* Primary Workspace Switcher (md+): Play | Train | Practice */}
          <nav
            aria-label="Primary workspace"
            className="hidden md:inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900/90 p-1"
          >
            <button
              id="nav-desktop-play"
              type="button"
              onClick={() => onSelectWorkspaceTab("play")}
              aria-current={isPlayView ? "page" : undefined}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors touch-manipulation ${
                isPlayView
                  ? "bg-zinc-800 text-emerald-300 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <Music2 className="h-3.5 w-3.5" aria-hidden="true" />
              Play
            </button>
            <button
              id="nav-desktop-train"
              type="button"
              onClick={() => onSelectWorkspaceTab("train")}
              aria-current={isTrainView ? "page" : undefined}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors touch-manipulation ${
                isTrainView
                  ? "bg-zinc-800 text-indigo-300 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <Ear className="h-3.5 w-3.5" aria-hidden="true" />
              Train
            </button>
            <button
              id="nav-desktop-practice"
              type="button"
              onClick={() => onSelectWorkspaceTab("practice")}
              aria-current={isPracticeView ? "page" : undefined}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors touch-manipulation ${
                isPracticeView
                  ? "bg-zinc-800 text-amber-300 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <Timer className="h-3.5 w-3.5" aria-hidden="true" />
              Practice
            </button>
          </nav>

          <div className="flex items-center gap-1.5">
            {canPromptInstall && (
              <button
                id="btn-header-install"
                type="button"
                onClick={onPromptInstall}
                className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-800 touch-manipulation"
              >
                <Download
                  className="h-3.5 w-3.5 text-teal-400"
                  aria-hidden="true"
                />
                Install App
              </button>
            )}

            <button
              id="btn-header-practice-time"
              type="button"
              onClick={onOpenPracticeStats}
              title={
                isPracticeRecording
                  ? "Actively logging practice time — click for breakdown & feature audit"
                  : "Practice time logged today (paused while idle) — click for breakdown & feature audit"
              }
              aria-label={`Practice time today: ${compactTodayTime}${isPracticeRecording ? ", actively logging" : ", paused"}. Open practice time and feature usage breakdown.`}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 sm:px-3 text-xs font-medium transition-colors touch-manipulation ${
                isPracticeRecording
                  ? "border-teal-400/40 bg-teal-500/10 text-teal-100 hover:border-teal-300/60"
                  : "border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-teal-400/40 hover:text-teal-200"
              }`}
            >
              {isPracticeRecording ? (
                <span
                  className="h-2 w-2 shrink-0 rounded-full bg-teal-400 animate-pulse"
                  aria-hidden="true"
                />
              ) : (
                <Clock
                  className="h-3.5 w-3.5 shrink-0 text-zinc-400"
                  aria-hidden="true"
                />
              )}
              <span
                className={`hidden sm:inline ${
                  isPracticeRecording ? "text-teal-300/90" : "text-zinc-400"
                }`}
              >
                Today
              </span>
              <span className="font-mono tabular-nums">{compactTodayTime}</span>
            </button>

            <button
              id="btn-header-quick-log"
              type="button"
              onClick={onOpenQuickLog}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-amber-400/40 hover:text-amber-200 touch-manipulation"
            >
              <BookMarked
                className="h-3.5 w-3.5 text-amber-400"
                aria-hidden="true"
              />
              <span>Quick Log</span>
            </button>

            <button
              id="btn-header-settings"
              type="button"
              onClick={onOpenSettings}
              aria-label="Open preferences and backup settings"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100 touch-manipulation"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main
        className={`mx-auto w-full flex-1 px-3.5 sm:px-6 pt-4 ${
          isPlayView || isTrainView
            ? "max-w-7xl pb-28 md:pb-8"
            : "max-w-6xl pb-36 lg:pb-10"
        }`}
      >
        {storageWarning && (
          <div
            role="status"
            className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200"
          >
            {storageWarning}
          </div>
        )}

        {syncMessage && !storageWarning && (
          <div
            role="status"
            className="mb-3 rounded-xl border border-teal-400/30 bg-teal-400/10 px-3.5 py-2.5 text-xs text-teal-200"
          >
            {syncMessage}
          </div>
        )}

        {topBanner && <div className="mb-3.5">{topBanner}</div>}

        {isPlayView ? (
          playWorkspaceSlot
        ) : isTrainView ? (
          trainWorkspaceSlot
        ) : (
          <>
            {/* Desktop Layout (lg+): Full 2-column workspace */}
            <div className="hidden lg:block space-y-5">
              {heroSlot}
              {practiceMenuSlot}
              <div className="grid grid-cols-12 gap-5 items-start">
                <div className="col-span-7 space-y-5">{leftColumnSlot}</div>
                <div className="col-span-5 space-y-5">{rightColumnSlot}</div>
              </div>
            </div>

            {/* Mobile Layout (<lg): Lightweight single-screen tab views */}
            <div className="lg:hidden space-y-3.5">
              {activeMobileTab === "practice" && (
                <>
                  {heroSlot}
                  <div className="space-y-3.5">{leftColumnSlot}</div>
                  <div className="pt-1">{practiceMenuSlot}</div>
                </>
              )}

              {activeMobileTab === "projects" && (
                <div className="space-y-3.5">{mobileProjectsSlot}</div>
              )}

              {activeMobileTab === "riffs" && (
                <div className="space-y-3.5">{mobileRiffsSlot}</div>
              )}
            </div>
          </>
        )}
      </main>

      {/* Fixed Thumb-Zone Bottom Dock on Mobile (hidden on md+ in Play/Train views so nothing is occluded) */}
      <footer
        className={`fixed inset-x-0 bottom-0 z-30 border-t border-zinc-800/90 bg-zinc-950/95 backdrop-blur-md ${
          isPlayView || isTrainView ? "md:hidden" : "lg:hidden"
        }`}
      >
        {mobileBottomDock}
      </footer>
    </div>
  );
}
