import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  BarChart3,
  CheckCircle2,
  Cloud,
  CloudAlert,
  CloudOff,
  Download,
  Keyboard,
  Loader2,
  LogOut,
  Play,
  RefreshCw,
  Share,
  SlidersHorizontal,
  Smartphone,
  Square,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import type { UserPreferences } from "../../types/practice";
import type { FeatureUsageState } from "../../types/featureUsage";
import type { SyncStatus } from "../../context/PracticeContext";
import { FEATURE_CATALOG, classifyFeatureUsage } from "../../utils/featureUsage";
import {
  getVoiceCacheStatus,
  preloadAllVoiceClips,
  speakVoiceClip,
  stopVoiceCoach,
  unlockVoiceCoach,
  type VoiceCacheStatus,
} from "../../utils/voiceCoach";
import { FeatureUsagePanel } from "./FeatureUsagePanel";

interface SettingsModalProps {
  isOpen: boolean;
  initialTab?: "preferences" | "usage";
  preferences: UserPreferences;
  featureUsage: FeatureUsageState;
  canPromptInstall: boolean;
  showIosTip: boolean;
  isStandalone: boolean;
  userEmail: string;
  userName: string;
  syncStatus: SyncStatus;
  onClose: () => void;
  onUpdatePreferences: (partial: Partial<UserPreferences>) => void;
  onResetFeatureUsage: () => void;
  onExportJson: () => string;
  onImportJson: (jsonText: string) => { ok: boolean; message: string };
  onPromptInstall: () => void;
  onRefreshSync: () => void;
  onLogout: () => void;
}

const HYPERFOCUS_OPTIONS = [
  { label: "Off", minutes: 0 },
  { label: "30m", minutes: 30 },
  { label: "35m", minutes: 35 },
  { label: "40m", minutes: 40 },
  { label: "45m", minutes: 45 },
] as const;

const STEP_OPTIONS = [2, 5, 10] as const;
const REPS_OPTIONS = [2, 3, 4, 5] as const;

export function SettingsModal({
  isOpen,
  initialTab = "preferences",
  preferences,
  featureUsage,
  canPromptInstall,
  showIosTip,
  isStandalone,
  userEmail,
  userName,
  syncStatus,
  onClose,
  onUpdatePreferences,
  onResetFeatureUsage,
  onExportJson,
  onImportJson,
  onPromptInstall,
  onRefreshSync,
  onLogout,
}: SettingsModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<"preferences" | "usage">(
    initialTab,
  );
  const [importStatus, setImportStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [voiceCache, setVoiceCache] = useState<VoiceCacheStatus | null>(null);
  const [isCachingVoice, setIsCachingVoice] = useState(false);
  const [voiceCacheProgress, setVoiceCacheProgress] = useState<{
    loaded: number;
    total: number;
  } | null>(null);
  const [isPreviewingVoice, setIsPreviewingVoice] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setActiveTab(initialTab);
    setImportStatus(null);
    let alive = true;
    void getVoiceCacheStatus().then((status) => {
      if (alive) {
        setVoiceCache(status);
      }
    });
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => {
      alive = false;
      stopVoiceCoach();
      setIsPreviewingVoice(false);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [initialTab, isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleExport = () => {
    const json = onExportJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const link = document.createElement("a");
    link.href = url;
    link.download = `fretflow-backup-${dateStamp}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setImportStatus({
      ok: true,
      message: "Backup downloaded as JSON.",
    });
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) {
      return;
    }
    try {
      const text = await file.text();
      const result = onImportJson(text);
      setImportStatus(result);
    } catch {
      setImportStatus({
        ok: false,
        message: "Could not read the selected file.",
      });
    }
  };

  const handlePreviewVoice = () => {
    if (isPreviewingVoice) {
      stopVoiceCoach();
      setIsPreviewingVoice(false);
      return;
    }
    unlockVoiceCoach();
    setIsPreviewingVoice(true);
    speakVoiceClip("voice-preview", {
      volume: preferences.masterVolume,
      onEnd: () => setIsPreviewingVoice(false),
    });
  };

  const handleDownloadVoicePack = async () => {
    if (isCachingVoice) return;
    setIsCachingVoice(true);
    try {
      await preloadAllVoiceClips((p) => setVoiceCacheProgress(p));
      const status = await getVoiceCacheStatus();
      setVoiceCache(status);
    } finally {
      setIsCachingVoice(false);
      setVoiceCacheProgress(null);
    }
  };

  const unusedCount = FEATURE_CATALOG.reduce(
    (acc, def) =>
      classifyFeatureUsage(featureUsage.features[def.id]) === "unused"
        ? acc + 1
        : acc,
    0,
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/80 backdrop-blur-sm sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={`w-full rounded-t-2xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 p-5 sm:p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl max-h-[88dvh] overflow-y-auto animate-slide-up transition-[max-width] ${
          activeTab === "usage" ? "max-w-2xl" : "max-w-lg"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <h2
            id="settings-modal-title"
            className="text-base font-semibold text-zinc-100"
          >
            Settings &amp; Practice Stats
          </h2>
          <button
            id="btn-close-settings"
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Settings Sub-Tabs: Preferences | Practice & Usage */}
        <div
          role="tablist"
          aria-label="Settings sections"
          className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-zinc-950/90 p-1"
        >
          <button
            id="settings-tab-preferences"
            type="button"
            role="tab"
            aria-selected={activeTab === "preferences"}
            onClick={() => setActiveTab("preferences")}
            className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors touch-manipulation ${
              activeTab === "preferences"
                ? "bg-zinc-800 text-zinc-100 shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Preferences</span>
          </button>
          <button
            id="settings-tab-usage"
            type="button"
            role="tab"
            aria-selected={activeTab === "usage"}
            onClick={() => setActiveTab("usage")}
            className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors touch-manipulation ${
              activeTab === "usage"
                ? "bg-zinc-800 text-teal-200 shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Practice &amp; Usage</span>
            <span className="hidden sm:inline rounded-md bg-zinc-900/90 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 tabular-nums">
              {unusedCount} unused
            </span>
          </button>
        </div>

        {activeTab === "usage" ? (
          <div className="mt-5">
            <FeatureUsagePanel
              featureUsage={featureUsage}
              onReset={onResetFeatureUsage}
            />
          </div>
        ) : (
        <div className="mt-5 space-y-5">
          {/* Account & PocketBase Sync */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                  {syncStatus === "syncing" || syncStatus === "loading" ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin text-amber-400"
                      aria-hidden="true"
                    />
                  ) : syncStatus === "error" ? (
                    <CloudAlert
                      className="h-3.5 w-3.5 text-amber-400"
                      aria-hidden="true"
                    />
                  ) : syncStatus === "offline" ? (
                    <CloudOff
                      className="h-3.5 w-3.5 text-zinc-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <Cloud
                      className="h-3.5 w-3.5 text-teal-400"
                      aria-hidden="true"
                    />
                  )}
                  <span>Account &amp; Cloud Sync</span>
                </div>
                <p className="mt-1 truncate text-xs font-medium text-zinc-200">
                  {userName || userEmail}
                </p>
                {userName && userEmail && (
                  <p className="truncate text-[11px] text-zinc-400">
                    {userEmail}
                  </p>
                )}
                <p className="mt-1 text-[11px] text-zinc-500">
                  {syncStatus === "syncing" || syncStatus === "loading"
                    ? "Syncing with PocketBase…"
                    : syncStatus === "error"
                      ? "Sync issue — try refreshing below."
                      : syncStatus === "offline"
                        ? "Offline — changes cached locally."
                        : "Synced to PocketBase across devices."}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  id="btn-settings-sync-now"
                  type="button"
                  onClick={onRefreshSync}
                  disabled={syncStatus === "syncing" || syncStatus === "loading"}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-800 disabled:opacity-50 touch-manipulation"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Sync
                </button>
                <button
                  id="btn-settings-sign-out"
                  type="button"
                  onClick={onLogout}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-300 transition-colors hover:border-amber-500/40 hover:text-amber-200 touch-manipulation"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  Sign out
                </button>
              </div>
            </div>
          </div>

          {/* Hyperfocus guardrail interval */}
          <div>
            <p className="text-xs font-medium text-zinc-200">
              Hyperfocus Check-In Interval
            </p>
            <p className="mt-0.5 text-xs text-zinc-400">
              Gentle reminder to stretch wrists &amp; hydrate across sprints.
            </p>
            <div className="mt-2.5 grid grid-cols-5 gap-1.5">
              {HYPERFOCUS_OPTIONS.map((opt) => {
                const selected =
                  preferences.hyperfocusCheckInMinutes === opt.minutes;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() =>
                      onUpdatePreferences({
                        hyperfocusCheckInMinutes: opt.minutes,
                      })
                    }
                    className={`min-h-10 rounded-xl border text-xs font-medium tabular-nums transition-colors ${
                      selected
                        ? "border-teal-400/60 bg-teal-400/15 text-teal-200"
                        : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* BPM Ladder settings */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium text-zinc-200">
                BPM Ladder Step
              </p>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {STEP_OPTIONS.map((step) => {
                  const selected = preferences.bpmLadderStep === step;
                  return (
                    <button
                      key={step}
                      type="button"
                      onClick={() =>
                        onUpdatePreferences({ bpmLadderStep: step })
                      }
                      className={`min-h-10 rounded-xl border text-xs font-medium tabular-nums transition-colors ${
                        selected
                          ? "border-amber-400/60 bg-amber-400/15 text-amber-200"
                          : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      ±{step}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-zinc-200">
                Clean Reps to Level Up
              </p>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {REPS_OPTIONS.map((reps) => {
                  const selected = preferences.bpmLadderRepsRequired === reps;
                  return (
                    <button
                      key={reps}
                      type="button"
                      onClick={() =>
                        onUpdatePreferences({ bpmLadderRepsRequired: reps })
                      }
                      className={`min-h-10 rounded-xl border text-xs font-medium tabular-nums transition-colors ${
                        selected
                          ? "border-teal-400/60 bg-teal-400/15 text-teal-200"
                          : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {reps}x
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Master Volume */}
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="slider-master-volume"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200"
              >
                <Volume2
                  className="h-3.5 w-3.5 text-zinc-400"
                  aria-hidden="true"
                />
                Master Audio Volume
              </label>
              <span className="font-mono text-xs text-zinc-400 tabular-nums">
                {Math.round(preferences.masterVolume * 100)}%
              </span>
            </div>
            <input
              id="slider-master-volume"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={preferences.masterVolume}
              onChange={(e) =>
                onUpdatePreferences({ masterVolume: Number(e.target.value) })
              }
              className="calm-slider mt-2 w-full"
            />
          </div>

          {/* Kokoro Voice Coach Offline Pack */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                  <Volume2
                    className="h-3.5 w-3.5 text-indigo-400"
                    aria-hidden="true"
                  />
                  <span>Voice Coach (Kokoro Neural Pack)</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  Pre-generated studio voice clips played through Web Audio for
                  Circle of Fifths, Ear Trainer Pocket Mode, Closed-Eye Viz, and
                  Micro-Sprints.
                </p>
                {voiceCache?.cacheSupported && (
                  <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
                    {voiceCache.isFullyCached ? (
                      <>
                        <CheckCircle2
                          className="h-3.5 w-3.5 text-teal-400"
                          aria-hidden="true"
                        />
                        <span className="text-teal-300">
                          Offline ready ({voiceCache.cachedCount}/
                          {voiceCache.totalCount} clips cached)
                        </span>
                      </>
                    ) : (
                      <span>
                        {voiceCache.cachedCount}/{voiceCache.totalCount} clips
                        cached offline (auto-caches as you listen)
                      </span>
                    )}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                id="btn-test-voice-coach"
                type="button"
                onClick={handlePreviewVoice}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition-colors hover:bg-indigo-500/25 touch-manipulation"
              >
                {isPreviewingVoice ? (
                  <>
                    <Square
                      className="h-3 w-3 fill-current"
                      aria-hidden="true"
                    />
                    Stop Preview
                  </>
                ) : (
                  <>
                    <Play
                      className="h-3 w-3 fill-current"
                      aria-hidden="true"
                    />
                    Test Voice
                  </>
                )}
              </button>

              {voiceCache?.cacheSupported && !voiceCache.isFullyCached && (
                <button
                  id="btn-download-voice-pack"
                  type="button"
                  disabled={isCachingVoice}
                  onClick={() => void handleDownloadVoicePack()}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-800 disabled:opacity-60 touch-manipulation"
                >
                  {isCachingVoice ? (
                    <>
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin text-indigo-300"
                        aria-hidden="true"
                      />
                      {voiceCacheProgress
                        ? `Caching ${voiceCacheProgress.loaded}/${voiceCacheProgress.total}…`
                        : "Caching…"}
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Download All for Offline
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Export / Import JSON */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
            <p className="text-xs font-semibold text-zinc-100">
              Backup &amp; Migrate Data (JSON)
            </p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Your projects, practice logs, riffs, scale player, and ear
              training progress sync automatically to PocketBase. You can also
              export or restore a JSON snapshot anytime.
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                id="btn-export-json"
                type="button"
                onClick={handleExport}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-zinc-100 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-white touch-manipulation"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export JSON
              </button>

              <button
                id="btn-import-json"
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-800 touch-manipulation"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Import JSON
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            {importStatus && (
              <p
                className={`mt-2.5 text-xs ${
                  importStatus.ok ? "text-teal-300" : "text-amber-300"
                }`}
              >
                {importStatus.message}
              </p>
            )}
          </div>

          {/* Install guidance */}
          {(canPromptInstall || showIosTip || isStandalone) && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                {showIosTip ? (
                  <Share
                    className="h-3.5 w-3.5 text-teal-400"
                    aria-hidden="true"
                  />
                ) : (
                  <Smartphone
                    className="h-3.5 w-3.5 text-teal-400"
                    aria-hidden="true"
                  />
                )}
                <span>Offline App Installation</span>
              </div>

              {isStandalone ? (
                <p className="mt-1 text-xs text-teal-300">
                  Running as an installed standalone PWA — offline ready.
                </p>
              ) : canPromptInstall ? (
                <div className="mt-2 flex items-center justify-between gap-3">
                  <p className="text-xs text-zinc-400">
                    Install to your home screen or desktop for instant offline
                    access.
                  </p>
                  <button
                    id="btn-settings-install-app"
                    type="button"
                    onClick={onPromptInstall}
                    className="shrink-0 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-300"
                  >
                    Install App
                  </button>
                </div>
              ) : (
                <p className="mt-1 text-xs text-zinc-400">
                  Tap <span className="font-medium text-zinc-200">Share</span> →{" "}
                  <span className="font-medium text-zinc-200">
                    Add to Home Screen
                  </span>{" "}
                  for full-screen offline use.
                </p>
              )}
            </div>
          )}

          {/* Desktop keyboard shortcuts */}
          <div className="hidden sm:block rounded-xl border border-zinc-800/80 bg-zinc-950/50 p-3.5">
            <div className="flex items-center gap-2 text-xs font-medium text-zinc-300">
              <Keyboard
                className="h-3.5 w-3.5 text-zinc-400"
                aria-hidden="true"
              />
              <span>Desktop Keyboard Shortcuts</span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs text-zinc-400">
              <div className="flex items-center justify-between rounded-lg bg-zinc-900/80 px-2.5 py-1.5">
                <span>Play / Pause Tempo</span>
                <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200">
                  Space
                </kbd>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-zinc-900/80 px-2.5 py-1.5">
                <span>Log Clean Rep</span>
                <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200">
                  C
                </kbd>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-zinc-900/80 px-2.5 py-1.5">
                <span>Log Miss Rep</span>
                <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200">
                  M
                </kbd>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-zinc-900/80 px-2.5 py-1.5">
                <span>Record / Stop Riff</span>
                <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200">
                  R
                </kbd>
              </div>
            </div>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
