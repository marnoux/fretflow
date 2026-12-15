import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  BookOpen,
  Compass,
  Flame,
  Headphones,
  Home,
  Mic,
  Music,
  Music2,
  Piano,
  SlidersHorizontal,
} from "lucide-react";
import type {
  EarTrainerInstrument,
  EarTrainerMode,
  EarTrainerPreset,
  EarTrainerSettings,
  EarTrainerSubTab,
  MasteryFlames,
  ScaleDegreeSemitone,
  TrainingSessionRecord,
} from "../../types/earTrainer";
import { createEmptyModeBucket } from "../../utils/earTrainerDefaults";
import { findPresetById, PATH_PRESETS } from "../../utils/earTrainerPresets";
import { EarTrainerAudioEngine } from "../../utils/earTrainerAudio";
import { usePractice } from "../../context/PracticeContext";
import {
  signalPracticeActivity,
  useActiveFeatureDwell,
} from "../../hooks/useFeatureTracking";
import type { FeatureId } from "../../types/featureUsage";
import { ExerciseSessionView } from "./ExerciseSessionView";
import { OpenADroneSandbox } from "./OpenADroneSandbox";
import { PresetPickerModal } from "./PresetPickerModal";
import {
  TrainSettingsModal,
  TrainSettingsPanel,
} from "./TrainSettingsDrawer";
import { TrainGuideView } from "./TrainGuideView";
import { TrainStatsView } from "./TrainStatsView";
import { FlameBadge } from "./FlameBadge";

const EAR_MODE_FEATURE: Record<EarTrainerMode, FeatureId> = {
  degrees: "train.ear_degrees",
  melodies: "train.ear_melodies",
  voice: "train.ear_voice",
  pocket: "train.ear_pocket",
  freeplay: "train.ear_freeplay",
  "metal-sandbox": "train.ear_metal_sandbox",
};

interface EarTrainerViewProps {
  isActive: boolean;
  disableShortcuts: boolean;
  globalMasterVolume: number;
  onAudioActiveChange?: (active: boolean) => void;
  onLogEarTrainingSession?: (payload: {
    section: string;
    durationSeconds: number;
    note?: string;
  }) => void;
}

const MODE_CARDS: readonly {
  id: EarTrainerMode;
  title: string;
  subtitle: string;
  accentBg: string;
  accentText: string;
  accentBorder: string;
  hasMastery: boolean;
  icon: typeof Music;
}[] = [
  {
    id: "metal-sandbox",
    title: "OPEN-A METAL SANDBOX",
    subtitle: "Distorted Open-A drone, 4 Emotional Buckets & Riff Roulette",
    accentBg: "bg-amber-500/15",
    accentText: "text-amber-300",
    accentBorder: "group-hover:border-amber-400/55",
    hasMastery: false,
    icon: Flame,
  },
  {
    id: "degrees",
    title: "DEGREES",
    subtitle: "Feel single scale degrees over a steady tonic drone",
    accentBg: "bg-emerald-500/15",
    accentText: "text-emerald-300",
    accentBorder: "group-hover:border-emerald-400/45",
    hasMastery: true,
    icon: Music,
  },
  {
    id: "melodies",
    title: "MELODIES",
    subtitle: "Identify short melodic phrases & compare side by side",
    accentBg: "bg-sky-500/15",
    accentText: "text-sky-300",
    accentBorder: "group-hover:border-sky-400/45",
    hasMastery: true,
    icon: Music2,
  },
  {
    id: "voice",
    title: "VOICE",
    subtitle: "Sing any prompted degree into the mic with live tuner",
    accentBg: "bg-purple-500/15",
    accentText: "text-purple-300",
    accentBorder: "group-hover:border-purple-400/45",
    hasMastery: true,
    icon: Mic,
  },
  {
    id: "pocket",
    title: "POCKET MODE",
    subtitle: "Hands-free spoken ear training for walks & commutes",
    accentBg: "bg-cyan-500/15",
    accentText: "text-cyan-300",
    accentBorder: "group-hover:border-cyan-400/45",
    hasMastery: false,
    icon: Headphones,
  },
  {
    id: "freeplay",
    title: "FREE PLAY",
    subtitle: "Open sandbox — explore feeling-states & octaves freely",
    accentBg: "bg-indigo-500/15",
    accentText: "text-indigo-300",
    accentBorder: "group-hover:border-indigo-400/45",
    hasMastery: false,
    icon: Piano,
  },
];

export function EarTrainerView({
  isActive,
  disableShortcuts,
  globalMasterVolume,
  onAudioActiveChange,
  onLogEarTrainingSession,
}: EarTrainerViewProps) {
  const {
    earTrainerState: state,
    setEarTrainerState: setState,
    trackFeatureUse,
  } = usePractice();

  // Persistent single audio engine for the Train workspace
  const engineRef = useRef<EarTrainerAudioEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new EarTrainerAudioEngine();
  }
  const audioEngine = engineRef.current;

  useEffect(() => {
    audioEngine.applyVolumes(
      state.settings.droneVolume,
      state.settings.noteVolume,
      globalMasterVolume,
    );
  }, [
    audioEngine,
    globalMasterVolume,
    state.settings.droneVolume,
    state.settings.noteVolume,
  ]);

  useEffect(() => {
    return () => {
      audioEngine.dispose();
    };
  }, [audioEngine]);

  // Navigation inside Train: either Hub subtab (home/stats/guide/settings) OR an active exercise mode
  const [subTab, setSubTab] = useState<EarTrainerSubTab>("home");
  const [activeMode, setActiveMode] = useState<EarTrainerMode | null>(null);
  const [isPresetModalOpen, setIsPresetModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);

  useActiveFeatureDwell(
    activeMode ? [EAR_MODE_FEATURE[activeMode]] : [],
    { active: isActive && activeMode !== null, keepAlive: activeMode !== null },
  );

  // Stop all audio cleanly if the user navigates away from the Train workspace tab
  useEffect(() => {
    if (!isActive) {
      audioEngine.stopDrone(0.15);
      audioEngine.stopChugPulse();
      audioEngine.stopActiveNotes();
      onAudioActiveChange?.(false);
    }
  }, [audioEngine, isActive, onAudioActiveChange]);

  const handleUpdateSettings = useCallback(
    (patch: Partial<EarTrainerSettings>) => {
      setState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          ...patch,
        },
      }));
    },
    [],
  );

  const handlePreviewInstrument = useCallback(
    (instrument: EarTrainerInstrument) => {
      audioEngine.unlock();
      audioEngine.playMelody(
        state.settings.fixedRootPc,
        [
          { semitone: 0, octaveOffset: 0 },
          { semitone: 4, octaveOffset: 0 },
          { semitone: 7, octaveOffset: 0 },
        ],
        {
          instrument,
          tuning: state.settings.tuning,
          tempoBpm: 144,
          stopPrevious: true,
        },
      );
    },
    [audioEngine, state.settings.fixedRootPc, state.settings.tuning],
  );

  const handleSelectPreset = useCallback(
    (presetId: string) => {
      if (!activeMode) return;
      setState((prev) => ({
        ...prev,
        activePresetByMode: {
          ...prev.activePresetByMode,
          [activeMode]: presetId,
        },
      }));
    },
    [activeMode],
  );

  const handleCreateCustomPreset = useCallback(
    (payload: { name: string; degrees: ScaleDegreeSemitone[] }) => {
      const newPreset: EarTrainerPreset = {
        id: `custom_${Date.now().toString(36)}`,
        name: payload.name,
        subtitle: `${payload.degrees.length} custom degrees`,
        degrees: payload.degrees,
        isCustom: true,
      };
      setState((prev) => ({
        ...prev,
        customPresets: [newPreset, ...prev.customPresets],
        activePresetByMode: activeMode
          ? {
              ...prev.activePresetByMode,
              [activeMode]: newPreset.id,
            }
          : prev.activePresetByMode,
      }));
    },
    [activeMode],
  );

  const handleDeleteCustomPreset = useCallback((presetId: string) => {
    setState((prev) => {
      const nextCustom = prev.customPresets.filter((p) => p.id !== presetId);
      const nextActiveByMode = { ...prev.activePresetByMode };
      (Object.keys(nextActiveByMode) as EarTrainerMode[]).forEach((m) => {
        if (nextActiveByMode[m] === presetId) {
          nextActiveByMode[m] = PATH_PRESETS[2].id;
        }
      });
      return {
        ...prev,
        customPresets: nextCustom,
        activePresetByMode: nextActiveByMode,
      };
    });
  }, []);

  const handleRecordDegreeOutcome = useCallback(
    (
      mode: "degrees" | "melodies" | "voice",
      semitone: ScaleDegreeSemitone,
      isCorrect: boolean,
    ) => {
      signalPracticeActivity("train");
      setState((prev) => {
        const bucket = prev.statsByMode[mode];
        const prevDeg = bucket.byDegree[semitone];
        const nextDeg = {
          attempts: prevDeg.attempts + 1,
          correct: prevDeg.correct + (isCorrect ? 1 : 0),
          recent: [...prevDeg.recent, (isCorrect ? 1 : 0) as 0 | 1].slice(-20),
        };
        return {
          ...prev,
          statsByMode: {
            ...prev.statsByMode,
            [mode]: {
              ...bucket,
              totalAttempts: bucket.totalAttempts + 1,
              totalCorrect: bucket.totalCorrect + (isCorrect ? 1 : 0),
              byDegree: {
                ...bucket.byDegree,
                [semitone]: nextDeg,
              },
            },
          },
        };
      });
    },
    [],
  );

  const handleCompleteSession = useCallback((record: TrainingSessionRecord) => {
    setState((prev) => {
      const masteryKey = `${record.mode}:${record.presetId}`;
      const existingFlames = prev.levelMastery[masteryKey] ?? 0;
      const nextFlames = Math.max(
        existingFlames,
        record.flamesEarned,
      ) as MasteryFlames;

      const nextStatsByMode = { ...prev.statsByMode };
      if (
        record.mode === "degrees" ||
        record.mode === "melodies" ||
        record.mode === "voice"
      ) {
        nextStatsByMode[record.mode] = {
          ...nextStatsByMode[record.mode],
          sessionsCompleted: nextStatsByMode[record.mode].sessionsCompleted + 1,
        };
      }

      return {
        ...prev,
        levelMastery: {
          ...prev.levelMastery,
          [masteryKey]: nextFlames,
        },
        statsByMode: nextStatsByMode,
        recentSessions: [record, ...prev.recentSessions].slice(0, 40),
      };
    });
  }, []);

  const handlePocketPromptHeard = useCallback(() => {
    setState((prev) => ({
      ...prev,
      pocketPromptsHeard: prev.pocketPromptsHeard + 1,
    }));
  }, []);

  const handleResetStats = useCallback(() => {
    setState((prev) => ({
      ...prev,
      levelMastery: {},
      statsByMode: {
        degrees: createEmptyModeBucket(),
        melodies: createEmptyModeBucket(),
        voice: createEmptyModeBucket(),
      },
      pocketPromptsHeard: 0,
      recentSessions: [],
    }));
  }, []);

  const handleAudioRunningChange = useCallback(
    (running: boolean) => {
      onAudioActiveChange?.(running);
    },
    [onAudioActiveChange],
  );

  // Compute summary flames per mode for the Home screen mode cards
  const modeSummaryFlames = useMemo<Record<EarTrainerMode, MasteryFlames>>(() => {
    const computeFor = (m: "degrees" | "melodies" | "voice"): MasteryFlames => {
      let totalFlames = 0;
      for (const p of PATH_PRESETS) {
        totalFlames += state.levelMastery[`${m}:${p.id}`] ?? 0;
      }
      // Show progressive 1, 2, 3 flames on the home card as the user progresses along The Path
      if (totalFlames >= 18) return 3;
      if (totalFlames >= 6) return 2;
      if (totalFlames >= 1) return 1;
      return 0;
    };
    return {
      degrees: computeFor("degrees"),
      melodies: computeFor("melodies"),
      voice: computeFor("voice"),
      pocket: 0,
      freeplay: 0,
      "metal-sandbox": 0,
    };
  }, [state.levelMastery]);

  const activePreset = useMemo(() => {
    const modeKey = activeMode ?? "degrees";
    return findPresetById(
      state.activePresetByMode[modeKey],
      state.customPresets,
    );
  }, [activeMode, state.activePresetByMode, state.customPresets]);

  // --- ACTIVE EXERCISE SCREEN ---
  if (activeMode === "metal-sandbox") {
    return (
      <>
        <OpenADroneSandbox
          settings={state.settings}
          audioEngine={audioEngine}
          isActive={isActive}
          globalMasterVolume={globalMasterVolume}
          disableShortcuts={disableShortcuts || isSettingsModalOpen}
          onLogToPractice={onLogEarTrainingSession}
          onUpdateSettings={handleUpdateSettings}
          onOpenSettings={() => setIsSettingsModalOpen(true)}
          onAudioRunningChange={handleAudioRunningChange}
          onExit={() => setActiveMode(null)}
        />

        <TrainSettingsModal
          isOpen={isSettingsModalOpen}
          settings={state.settings}
          onUpdateSettings={handleUpdateSettings}
          onPreviewInstrument={handlePreviewInstrument}
          onClose={() => setIsSettingsModalOpen(false)}
        />
      </>
    );
  }

  if (activeMode !== null) {
    return (
      <>
        <ExerciseSessionView
          mode={activeMode}
          preset={activePreset}
          settings={state.settings}
          audioEngine={audioEngine}
          isActive={isActive}
          disableShortcuts={
            disableShortcuts || isPresetModalOpen || isSettingsModalOpen
          }
          onUpdateSettings={handleUpdateSettings}
          onOpenPresetPicker={() => setIsPresetModalOpen(true)}
          onOpenSettings={() => setIsSettingsModalOpen(true)}
          onSelectPreset={handleSelectPreset}
          onRecordDegreeOutcome={handleRecordDegreeOutcome}
          onCompleteSession={handleCompleteSession}
          onPocketPromptHeard={handlePocketPromptHeard}
          onLogToPractice={onLogEarTrainingSession}
          onAudioRunningChange={handleAudioRunningChange}
          onExit={() => setActiveMode(null)}
        />

        <PresetPickerModal
          isOpen={isPresetModalOpen}
          mode={activeMode}
          activePresetId={activePreset.id}
          customPresets={state.customPresets}
          levelMastery={state.levelMastery}
          onSelectPreset={handleSelectPreset}
          onCreateCustomPreset={handleCreateCustomPreset}
          onDeleteCustomPreset={handleDeleteCustomPreset}
          onPreviewDegree={(semitone) => {
            audioEngine.unlock();
            audioEngine.playDegree(state.settings.fixedRootPc, semitone, {
              instrument: state.settings.instrument,
              tuning: state.settings.tuning,
              duration: 0.9,
              stopPrevious: true,
            });
          }}
          onClose={() => setIsPresetModalOpen(false)}
        />

        <TrainSettingsModal
          isOpen={isSettingsModalOpen}
          settings={state.settings}
          onUpdateSettings={handleUpdateSettings}
          onPreviewInstrument={handlePreviewInstrument}
          onClose={() => setIsSettingsModalOpen(false)}
        />
      </>
    );
  }

  // --- TRAIN HUB / STATS / GUIDE / SETTINGS ---
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Subtle Top Sub-Navigation Pill Bar (Home · Stats · Guide · Settings) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {/* Sonofield-inspired 12-dot rainbow ring mini emblem */}
          <span
            aria-hidden="true"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 shadow-inner"
          >
            <svg viewBox="0 0 36 36" className="h-6 w-6">
              {[
                "#6366f1",
                "#8b5cf6",
                "#c026d3",
                "#ec4899",
                "#f43f5e",
                "#f97316",
                "#eab308",
                "#84cc16",
                "#22c55e",
                "#10b981",
                "#06b6d4",
                "#38bdf8",
              ].map((color, idx) => {
                const rad = ((-90 + idx * 30) * Math.PI) / 180;
                return (
                  <circle
                    key={color}
                    cx={18 + 11.5 * Math.cos(rad)}
                    cy={18 + 11.5 * Math.sin(rad)}
                    r="2.1"
                    fill={color}
                  />
                );
              })}
            </svg>
          </span>
          <div>
            <h1 className="text-base sm:text-lg font-bold tracking-[0.14em] bg-gradient-to-r from-emerald-300 via-cyan-300 via-55% to-indigo-400 bg-clip-text text-transparent">
              EAR TRAINER
            </h1>
            <p className="text-[11px] text-zinc-400">
              Feeling-first scale degree training over a tonic drone
            </p>
          </div>
        </div>

        <nav
          aria-label="Ear trainer sections"
          className="inline-flex items-center gap-1 rounded-full border border-zinc-800 bg-zinc-900/90 p-1"
        >
          {(
            [
              { id: "home", label: "Home", icon: Home },
              { id: "stats", label: "Stats", icon: BarChart3 },
              { id: "guide", label: "Guide", icon: BookOpen },
              { id: "settings", label: "Settings", icon: SlidersHorizontal },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                id={`train-subtab-${item.id}`}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors touch-manipulation ${
                  active
                    ? "bg-zinc-800 text-zinc-100 shadow-sm"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Subtab Views */}
      {subTab === "home" && (
        <div className="relative overflow-hidden rounded-3xl border border-zinc-800/80 bg-zinc-950 p-5 sm:p-7 shadow-2xl">
          {/* Calm ambient spectrum backdrop matching Sonofield's Home Screen */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 h-64 w-[80%] -translate-x-1/2 rounded-full opacity-25 blur-3xl"
            style={{
              background:
                "linear-gradient(90deg, rgba(16,185,129,0.5) 0%, rgba(6,182,212,0.45) 38%, rgba(99,102,241,0.55) 72%, rgba(192,38,211,0.45) 100%)",
            }}
          />

          <div className="relative mx-auto max-w-md space-y-3">
            {MODE_CARDS.map((card) => {
              const Icon = card.icon;
              const currentPreset = findPresetById(
                state.activePresetByMode[card.id],
                state.customPresets,
              );
              return (
                <button
                  key={card.id}
                  id={`train-mode-${card.id}`}
                  type="button"
                  onClick={() => {
                    audioEngine.unlock();
                    trackFeatureUse(EAR_MODE_FEATURE[card.id]);
                    setActiveMode(card.id);
                  }}
                  className={`group flex w-full items-center justify-between gap-3.5 rounded-2xl border border-zinc-800/90 bg-zinc-900/75 px-4 py-3.5 text-left backdrop-blur-md transition-all hover:bg-zinc-900 active:scale-[0.99] touch-manipulation ${card.accentBorder}`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span
                      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${card.accentBg} ${card.accentText}`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold tracking-[0.08em] text-zinc-100">
                          {card.title}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-zinc-400">
                        {card.subtitle}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                        {currentPreset.name}
                      </p>
                    </div>
                  </div>

                  {card.hasMastery && (
                    <div className="shrink-0">
                      <FlameBadge flames={modeSummaryFlames[card.id]} />
                    </div>
                  )}
                </button>
              );
            })}

            {/* Quick link to the Guided Tour for beginners */}
            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => setSubTab("guide")}
                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800/80 bg-zinc-900/60 px-3.5 py-1.5 text-xs text-zinc-400 hover:border-indigo-400/40 hover:text-indigo-200 transition-colors"
              >
                <Compass className="h-3.5 w-3.5 text-indigo-300" />
                New to feeling-states? Take the interactive 12-degree tour
              </button>
            </div>
          </div>
        </div>
      )}

      {subTab === "stats" && (
        <TrainStatsView state={state} onResetStats={handleResetStats} />
      )}

      {subTab === "guide" && (
        <TrainGuideView
          settings={state.settings}
          audioEngine={audioEngine}
          isActive={isActive && subTab === "guide"}
          onAudioRunningChange={handleAudioRunningChange}
        />
      )}

      {subTab === "settings" && (
        <div className="rounded-3xl border border-zinc-800/90 bg-zinc-950 p-5 sm:p-6">
          <TrainSettingsPanel
            settings={state.settings}
            onUpdateSettings={handleUpdateSettings}
            onPreviewInstrument={handlePreviewInstrument}
          />
        </div>
      )}
    </div>
  );
}
