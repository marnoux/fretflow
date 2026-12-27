import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookMarked, Loader2 } from "lucide-react";
import { useAuth } from "./context/AuthContext";
import { PracticeProvider, usePractice } from "./context/PracticeContext";
import { useMetronome } from "./hooks/useMetronome";
import { useVisualTimer } from "./hooks/useVisualTimer";
import { useRiffRecorder } from "./hooks/useRiffRecorder";
import { useWakeLock } from "./hooks/useWakeLock";
import { usePwaInstall } from "./hooks/usePwaInstall";
import {
  signalPracticeActivity,
  useActiveFeatureDwell,
  usePracticeClock,
} from "./hooks/useFeatureTracking";
import type { FeatureId, FeatureWorkspace } from "./types/featureUsage";
import { getLocalDateKey } from "./utils/featureUsage";
import type {
  ClickMode,
  MobileTab,
  PracticeBucket,
  PracticeGrooveStyle,
  TempoMode,
  TempoRampConfig,
} from "./types/practice";
import type { PitchClass } from "./types/scalePlayer";
import {
  MICRO_SPRINT_CIRCUITS,
  getCircuitById,
  getCircuitTotalMinutes,
  getSprintCompleteClipId,
  getSprintSkipClipId,
  getSprintStartClipId,
  getSprintSwitchClipId,
  prefetchCircuitVoiceClips,
  speakSprintTransition,
  stopSprintVoice,
  unlockSprintVoice,
  type MicroSprintBlock,
} from "./utils/microSprints";
import type {
  ConstraintActionKind,
  CreativeConstraint,
} from "./utils/realRiffWarmups";
import { LoginScreen } from "./components/auth/LoginScreen";
import { AppShell } from "./components/layout/AppShell";
import { SettingsModal } from "./components/layout/SettingsModal";
import { TwoMinuteHero } from "./components/quickstart/TwoMinuteHero";
import { PracticeMenu } from "./components/quickstart/PracticeMenu";
import { VisualTimerRing } from "./components/timer/VisualTimerRing";
import { MicroSprintCircuitCard } from "./components/timer/MicroSprintCircuitCard";
import { HyperfocusModal } from "./components/timer/HyperfocusModal";
import { TempoEngine } from "./components/tempo/TempoEngine";
import { MetronomeDialog } from "./components/tempo/MetronomeDialog";
import { BpmLadderControl } from "./components/tempo/BpmLadderControl";
import { MetalDrillDeck } from "./components/practice/MetalDrillDeck";
import { ProjectRotator } from "./components/projects/ProjectRotator";
import { PolishSprintBanner } from "./components/projects/PolishSprintBanner";
import { QuickLogDrawer } from "./components/memory/QuickLogDrawer";
import { RiffCaptureBar } from "./components/memory/RiffCaptureBar";
import { BottomPracticeBar } from "./components/mobile/BottomPracticeBar";
import { MobileTabNav } from "./components/mobile/MobileTabNav";
import { InstallPromptBanner } from "./components/mobile/InstallPromptBanner";
import { ScalePlayerView } from "./components/play/ScalePlayerView";
import { TrainWorkspaceView } from "./components/train/TrainWorkspaceView";

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  return target.isContentEditable;
}

function AuthenticatedApp() {
  const { user, logout } = useAuth();
  const {
    state,
    dispatch,
    setScalePlayerState,
    addRiffClipWithBlob,
    featureUsage,
    trackFeatureUse,
    resetFeatureUsage,
    activeProject,
    pinnedProjects,
    parkedProjects,
    lastResumeLine,
    storageWarning,
    isHydrating,
    syncStatus,
    syncMessage,
    refreshFromServer,
    exportStateJson,
    importStateJson,
  } = usePractice();

  const [activeMobileTab, setActiveMobileTab] = useState<MobileTab>("play");
  const [isPlayAudioActive, setIsPlayAudioActive] = useState(false);
  const [isTrainAudioActive, setIsTrainAudioActive] = useState(false);
  const [isQuickLogOpen, setIsQuickLogOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<
    "preferences" | "usage"
  >("preferences");
  const [quickLogDuration, setQuickLogDuration] = useState(0);
  const [quickLogSectionHint, setQuickLogSectionHint] = useState<
    string | undefined
  >(undefined);

  // Micro-Sprint Auto-Rotating Circuit state
  const [selectedCircuitId, setSelectedCircuitId] = useState<string>(
    MICRO_SPRINT_CIRCUITS[0].id,
  );
  const [isCircuitActive, setIsCircuitActive] = useState(false);
  const [circuitBlockIndex, setCircuitBlockIndex] = useState(0);
  const [circuitVoiceCues, setCircuitVoiceCues] = useState(true);

  // Cross-workspace deep link for 60s Note Hunt from Creative Constraint Roller
  const [noteHuntLaunchRequest, setNoteHuntLaunchRequest] = useState<{
    targetPc: PitchClass;
    nonce: number;
  } | null>(null);

  const circuitStateRef = useRef({
    active: false,
    circuitId: MICRO_SPRINT_CIRCUITS[0].id,
    blockIdx: 0,
    voice: true,
    masterVolume: 0.85,
  });
  circuitStateRef.current = {
    active: isCircuitActive,
    circuitId: selectedCircuitId,
    blockIdx: circuitBlockIndex,
    voice: circuitVoiceCues,
    masterVolume: state.preferences.masterVolume,
  };

  const practiceWorkspaceRef = useRef<HTMLDivElement | null>(null);
  const projectsAnchorRef = useRef<HTMLDivElement | null>(null);

  const handleModeChange = useCallback(
    (mode: TempoMode) => {
      dispatch({
        type: "UPDATE_PREFERENCES",
        payload: { preferredTempoMode: mode },
      });
    },
    [dispatch],
  );

  const handleClickModeChange = useCallback(
    (clickMode: ClickMode) => {
      dispatch({
        type: "UPDATE_PREFERENCES",
        payload: { preferredClickMode: clickMode },
      });
    },
    [dispatch],
  );

  // Determine sensible starting BPM from active project's last logged BPM or 100
  const initialBpm = (() => {
    const projectLog = state.logs.find(
      (l) => l.projectId === state.activeProjectId && l.cleanBpm !== null,
    );
    return projectLog?.cleanBpm ?? 100;
  })();

  const metronome = useMetronome({
    initialBpm,
    mode: state.preferences.preferredTempoMode,
    onModeChange: handleModeChange,
    clickMode: state.preferences.preferredClickMode,
    onClickModeChange: handleClickModeChange,
    masterVolume: state.preferences.masterVolume,
    ladderStep: state.preferences.bpmLadderStep,
    ladderRepsRequired: state.preferences.bpmLadderRepsRequired,
  });

  const isPolishSprintRef = useRef(false);
  const timerSelectPresetRef = useRef<
    ((minutes: number | null, opts?: { autoStart?: boolean; polish?: boolean }) => void) | null
  >(null);

  const applyCircuitBlock = useCallback(
    (block: MicroSprintBlock, autoStartTempo = false) => {
      dispatch({ type: "SET_ACTIVE_BUCKET", bucket: block.bucket });
      if (block.suggestedBpm) {
        metronome.setBpm(block.suggestedBpm);
      }
      if (block.suggestedGroove) {
        metronome.setGrooveStyle(block.suggestedGroove);
      }
      metronome.updateBurstConfig({ enabled: Boolean(block.enableBurst) });
      if (metronome.rampConfig.enabled) {
        metronome.updateRampConfig({ enabled: false });
      }
      if (autoStartTempo && !metronome.isPlaying) {
        metronome.start();
      }
      timerSelectPresetRef.current?.(block.minutes, {
        autoStart: true,
        polish: false,
      });
    },
    [dispatch, metronome],
  );

  const handleSprintComplete = useCallback(
    (completedDurationSeconds: number) => {
      metronome.playCompleteCue();

      // Auto-rotate to the next 2-minute micro-sprint block when a circuit is running
      const cState = circuitStateRef.current;
      if (cState.active) {
        const circuit = getCircuitById(cState.circuitId);
        const nextIdx = cState.blockIdx + 1;
        if (nextIdx < circuit.blocks.length) {
          const nextBlock = circuit.blocks[nextIdx];
          setCircuitBlockIndex(nextIdx);
          if (cState.voice) {
            speakSprintTransition(
              `Switch! Next ${nextBlock.minutes} minutes: ${nextBlock.title}`,
              {
                clipId: getSprintSwitchClipId(nextBlock.id),
                volume: cState.masterVolume,
              },
            );
          }
          // Brief delay so the chime rings cleanly before restarting the 2:00 ring
          window.setTimeout(() => {
            applyCircuitBlock(nextBlock, false);
          }, 550);
          return;
        }

        // Circuit fully completed!
        setIsCircuitActive(false);
        setCircuitBlockIndex(0);
        if (cState.voice) {
          speakSprintTransition(`Circuit complete! Great job on ${circuit.name}.`, {
            clipId: getSprintCompleteClipId(circuit.id),
            volume: cState.masterVolume,
          });
        }
        setQuickLogDuration(getCircuitTotalMinutes(circuit) * 60);
        setQuickLogSectionHint(
          `${circuit.name} (${circuit.blocks.map((b) => b.title).join(" → ")})`,
        );
        setIsQuickLogOpen(true);
        return;
      }

      setQuickLogDuration(completedDurationSeconds);
      setQuickLogSectionHint(
        isPolishSprintRef.current
          ? "Polish sprint — transitions & micro-timing"
          : undefined,
      );
      setIsQuickLogOpen(true);
    },
    [applyCircuitBlock, metronome],
  );

  const timer = useVisualTimer({
    initialMinutes: state.preferences.defaultSprintMinutes,
    hyperfocusCheckInMinutes: state.preferences.hyperfocusCheckInMinutes,
    onSprintComplete: handleSprintComplete,
  });

  timerSelectPresetRef.current = timer.selectPreset;

  const handleStartCircuit = useCallback(
    (circuitId: string) => {
      metronome.unlockAudio();
      unlockSprintVoice();
      const circuit = getCircuitById(circuitId);
      const firstBlock = circuit.blocks[0];
      if (!firstBlock) return;
      prefetchCircuitVoiceClips(circuit);
      setSelectedCircuitId(circuitId);
      setIsCircuitActive(true);
      setCircuitBlockIndex(0);
      if (circuitVoiceCues) {
        speakSprintTransition(
          `Starting ${circuit.name}. First 2 minutes: ${firstBlock.title}`,
          {
            clipId: getSprintStartClipId(circuit.id),
            volume: state.preferences.masterVolume,
          },
        );
      }
      applyCircuitBlock(firstBlock, true);
    },
    [
      applyCircuitBlock,
      circuitVoiceCues,
      metronome,
      state.preferences.masterVolume,
    ],
  );

  const handleSkipCircuitBlock = useCallback(() => {
    unlockSprintVoice();
    const circuit = getCircuitById(selectedCircuitId);
    const nextIdx = circuitBlockIndex + 1;
    if (nextIdx >= circuit.blocks.length) {
      setIsCircuitActive(false);
      setCircuitBlockIndex(0);
      stopSprintVoice();
      timer.pause();
      return;
    }
    const nextBlock = circuit.blocks[nextIdx];
    setCircuitBlockIndex(nextIdx);
    if (circuitVoiceCues) {
      speakSprintTransition(`Next: ${nextBlock.title}`, {
        clipId: getSprintSkipClipId(nextBlock.id),
        volume: state.preferences.masterVolume,
      });
    }
    applyCircuitBlock(nextBlock, false);
  }, [
    applyCircuitBlock,
    circuitBlockIndex,
    circuitVoiceCues,
    selectedCircuitId,
    state.preferences.masterVolume,
    timer,
  ]);

  const handleStopCircuit = useCallback(() => {
    setIsCircuitActive(false);
    setCircuitBlockIndex(0);
    stopSprintVoice();
    timer.pause();
  }, [timer]);

  const handleLoadWarmupTempo = useCallback(
    (payload: { bpm: number; groove: PracticeGrooveStyle; title: string }) => {
      metronome.unlockAudio();
      metronome.setBpm(payload.bpm);
      metronome.setGrooveStyle(payload.groove);
      metronome.updateBurstConfig({ enabled: false });
      if (metronome.rampConfig.enabled) {
        metronome.updateRampConfig({ enabled: false });
      }
      if (!metronome.isPlaying) {
        metronome.start();
      }
      setQuickLogSectionHint(payload.title);
      setActiveMobileTab("practice");
      window.requestAnimationFrame(() => {
        practiceWorkspaceRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        });
      });
    },
    [metronome],
  );

  const handleExecuteConstraint = useCallback(
    (constraint: CreativeConstraint, action: ConstraintActionKind) => {
      if (action.type === "apply-island") {
        setScalePlayerState((prev) => ({
          ...prev,
          rootPc: 9,
          scaleId: action.scaleId ?? prev.scaleId,
          display: {
            ...prev.display,
            focusOverlay: "island",
            islandStringSpan: 2,
            islandLowerStringIdx: action.lowerStringIdx,
            islandStartFret: action.startFret,
          },
        }));
        setActiveMobileTab("play");
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      if (action.type === "launch-note-hunt") {
        setNoteHuntLaunchRequest({
          targetPc: action.targetPc,
          nonce: Date.now(),
        });
        setActiveMobileTab("train");
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      // load-groove constraint right in Practice
      metronome.unlockAudio();
      metronome.setBpm(action.bpm);
      metronome.setGrooveStyle(action.groove);
      metronome.updateBurstConfig({ enabled: Boolean(action.enableBurst) });
      if (metronome.rampConfig.enabled) {
        metronome.updateRampConfig({ enabled: false });
      }
      if (!metronome.isPlaying) {
        metronome.start();
      }
      setIsCircuitActive(false);
      timer.selectPreset(action.minutes, { autoStart: true, polish: false });
      setQuickLogSectionHint(`${constraint.title}: ${constraint.prompt}`);
      setActiveMobileTab("practice");
      window.requestAnimationFrame(() => {
        practiceWorkspaceRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        });
      });
    },
    [metronome, setScalePlayerState, timer],
  );

  useEffect(() => {
    isPolishSprintRef.current = timer.isPolishSprint;
  }, [timer.isPolishSprint]);

  const recorder = useRiffRecorder({
    userId: user?.id ?? "",
    clips: state.riffClips,
    activeProjectId: state.activeProjectId,
    activeProjectTitle: activeProject?.title ?? null,
    onAddClip: addRiffClipWithBlob,
    onDeleteClip: (id) => dispatch({ type: "DELETE_RIFF_CLIP", id }),
  });

  const pwa = usePwaInstall();

  // Keep screen awake whenever practicing (timer, metronome, recording, scale player, or ear trainer active)
  const isPracticeActivityActive =
    timer.isRunning ||
    metronome.isPlaying ||
    recorder.isRecording ||
    isPlayAudioActive ||
    isTrainAudioActive;

  const { isLocked: isWakeLocked } = useWakeLock(isPracticeActivityActive);

  // Single deduplicated wall-clock practice timer credited to the currently visible workspace
  const activeWorkspace: FeatureWorkspace =
    activeMobileTab === "play"
      ? "play"
      : activeMobileTab === "train"
        ? "train"
        : "practice";

  const isPracticeRecording = usePracticeClock(activeWorkspace, {
    isRunning: isPracticeActivityActive,
    enabled: !isHydrating,
    flushSignal: isSettingsOpen,
  });

  const todayPracticeSeconds =
    featureUsage.dailyPractice?.[getLocalDateKey()]?.total ?? 0;

  // Track active dwell time for running Practice engines (timer, circuits, metronome, speed-burst, recorder)
  const activePracticeDwellFeatures = useMemo<FeatureId[]>(() => {
    const ids: FeatureId[] = [];
    if (timer.isRunning) {
      ids.push("practice.timer");
      if (timer.isPolishSprint) {
        ids.push("practice.polish_sprint");
      }
    }
    if (isCircuitActive) {
      ids.push("practice.micro_sprints");
    }
    if (metronome.isPlaying) {
      ids.push("practice.metronome");
      if (metronome.burstConfig.enabled) {
        ids.push("practice.speed_burst");
      }
      if (metronome.rampConfig.enabled) {
        ids.push("practice.tempo_ramp");
      }
    }
    if (recorder.isRecording) {
      ids.push("practice.riff_recorder");
    }
    return ids;
  }, [
    isCircuitActive,
    metronome.burstConfig.enabled,
    metronome.isPlaying,
    metronome.rampConfig.enabled,
    recorder.isRecording,
    timer.isPolishSprint,
    timer.isRunning,
  ]);

  useActiveFeatureDwell(activePracticeDwellFeatures, {
    active: activePracticeDwellFeatures.length > 0,
    keepAlive: true,
  });

  const handleTrackedToggleMetronome = useCallback(() => {
    if (!metronome.isPlaying) {
      trackFeatureUse("practice.metronome");
      if (metronome.burstConfig.enabled) {
        trackFeatureUse("practice.speed_burst");
      }
      if (metronome.rampConfig.enabled) {
        trackFeatureUse("practice.tempo_ramp");
      }
    }
    metronome.togglePlay();
  }, [metronome, trackFeatureUse]);

  const handleTrackedUpdateRampConfig = useCallback(
    (patch: Partial<TempoRampConfig>) => {
      if (patch.enabled === true && !metronome.rampConfig.enabled) {
        trackFeatureUse("practice.tempo_ramp");
      }
      metronome.updateRampConfig(patch);
    },
    [metronome, trackFeatureUse],
  );

  const handleTrackedCleanRep = useCallback(() => {
    trackFeatureUse("practice.bpm_ladder");
    signalPracticeActivity("practice");
    if (metronome.rampConfig.enabled) {
      metronome.updateRampConfig({ enabled: false });
    }
    metronome.recordClean();
  }, [metronome, trackFeatureUse]);

  const handleTrackedMissRep = useCallback(() => {
    trackFeatureUse("practice.bpm_ladder");
    signalPracticeActivity("practice");
    if (metronome.rampConfig.enabled) {
      metronome.updateRampConfig({ enabled: false });
    }
    metronome.recordMiss();
  }, [metronome, trackFeatureUse]);

  const handleTrackedToggleRecord = useCallback(() => {
    if (!recorder.isRecording) {
      trackFeatureUse("practice.riff_recorder");
    }
    recorder.toggleRecording();
  }, [recorder, trackFeatureUse]);

  /**
   * "Just Play 2 Minutes" zero-friction bypass:
   * - Unlocks Web Audio synchronously inside click/tap handler
   * - Selects active project (or falls back to first pinned / Free Play)
   * - Starts 2:00 visual countdown immediately and focuses workspace
   */
  const handleJustPlayTwoMinutes = useCallback(() => {
    trackFeatureUse("practice.two_min_hero");
    trackFeatureUse("practice.timer");
    metronome.unlockAudio();

    if (!state.activeProjectId && pinnedProjects.length > 0) {
      dispatch({
        type: "SET_ACTIVE_PROJECT",
        projectId: pinnedProjects[0].id,
      });
    }

    timer.selectPreset(2, { autoStart: true, polish: false });
    setActiveMobileTab("practice");

    window.requestAnimationFrame(() => {
      practiceWorkspaceRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    });
  }, [
    dispatch,
    metronome,
    pinnedProjects,
    state.activeProjectId,
    timer,
    trackFeatureUse,
  ]);

  const handleSelectBucket = useCallback(
    (bucket: PracticeBucket, suggestedMinutes: number | null) => {
      trackFeatureUse("practice.menu_buckets");
      dispatch({ type: "SET_ACTIVE_BUCKET", bucket });
      if (!timer.isRunning) {
        timer.selectPreset(suggestedMinutes, {
          autoStart: false,
          polish: false,
        });
      }
    },
    [dispatch, timer, trackFeatureUse],
  );

  const handleStartPolishSprint = useCallback(() => {
    trackFeatureUse("practice.polish_sprint");
    trackFeatureUse("practice.timer");
    metronome.unlockAudio();
    dispatch({ type: "SET_ACTIVE_BUCKET", bucket: "repertoire" });
    if (activeProject && !activeProject.isPolishFocus) {
      dispatch({
        type: "UPDATE_PROJECT",
        payload: { id: activeProject.id, isPolishFocus: true },
      });
    }
    timer.selectPreset(10, { autoStart: true, polish: true });
    setActiveMobileTab("practice");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [activeProject, dispatch, metronome, timer, trackFeatureUse]);

  const handleOpenQuickLog = useCallback(() => {
    trackFeatureUse("practice.quick_log");
    setQuickLogDuration(Math.round(timer.elapsedSeconds));
    setQuickLogSectionHint(
      timer.isPolishSprint
        ? "Polish sprint — transitions & micro-timing"
        : undefined,
    );
    setIsQuickLogOpen(true);
  }, [timer.elapsedSeconds, timer.isPolishSprint, trackFeatureUse]);

  const handleTimerToggle = useCallback(() => {
    if (!timer.isRunning) {
      trackFeatureUse("practice.timer");
    }
    metronome.unlockAudio();
    timer.toggle();
  }, [metronome, timer, trackFeatureUse]);

  const handleHyperfocusSwitchProject = useCallback(() => {
    timer.dismissHyperfocusModal();
    setActiveMobileTab("projects");
    window.requestAnimationFrame(() => {
      projectsAnchorRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
  }, [timer]);

  const handleHyperfocusWrapUp = useCallback(() => {
    timer.dismissHyperfocusModal();
    timer.pause();
    metronome.stop();
    setQuickLogDuration(Math.round(timer.elapsedSeconds));
    setIsQuickLogOpen(true);
  }, [metronome, timer]);

  // Desktop keyboard shortcuts for Practice workspace (disabled while in Play/Train view, typing, or modal open)
  useEffect(() => {
    if (activeMobileTab === "play" || activeMobileTab === "train") {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        isQuickLogOpen ||
        isSettingsOpen ||
        timer.showHyperfocusModal ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isTypingTarget(event.target)
      ) {
        return;
      }

      if (event.code === "Space") {
        event.preventDefault();
        handleTrackedToggleMetronome();
        return;
      }

      const key = event.key.toLowerCase();
      if (key === "c") {
        event.preventDefault();
        handleTrackedCleanRep();
      } else if (key === "m") {
        event.preventDefault();
        handleTrackedMissRep();
      } else if (key === "r") {
        event.preventDefault();
        handleTrackedToggleRecord();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    activeMobileTab,
    handleTrackedCleanRep,
    handleTrackedMissRep,
    handleTrackedToggleMetronome,
    handleTrackedToggleRecord,
    isQuickLogOpen,
    isSettingsOpen,
    timer.showHyperfocusModal,
  ]);

  const heroNode = (
    <TwoMinuteHero
      activeProject={activeProject}
      lastResumeLine={lastResumeLine}
      isTimerRunning={timer.isRunning}
      isPolishSprint={timer.isPolishSprint}
      onJustPlayTwoMinutes={handleJustPlayTwoMinutes}
      onOpenProjects={() => {
        trackFeatureUse("practice.projects");
        setActiveMobileTab("projects");
        projectsAnchorRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }}
    />
  );

  const practiceMenuNode = (
    <PracticeMenu
      activeBucket={state.activeBucket}
      onSelectBucket={handleSelectBucket}
    />
  );

  const leftColumnNode = (
    <div ref={practiceWorkspaceRef} className="space-y-4 lg:space-y-5">
      <VisualTimerRing
        targetSeconds={timer.targetSeconds}
        remainingSeconds={timer.remainingSeconds}
        elapsedSeconds={timer.elapsedSeconds}
        progress={timer.progress}
        isUntimed={timer.isUntimed}
        isRunning={timer.isRunning}
        isCompleted={timer.isCompleted}
        isPolishSprint={timer.isPolishSprint}
        activeBucket={state.activeBucket}
        cumulativeSessionSeconds={timer.cumulativeSessionSeconds}
        hyperfocusCheckInMinutes={state.preferences.hyperfocusCheckInMinutes}
        onToggle={handleTimerToggle}
        onReset={timer.reset}
        onSelectPreset={(minutes) => {
          trackFeatureUse("practice.timer");
          timer.selectPreset(minutes, { autoStart: false, polish: false });
        }}
        onOpenQuickLog={handleOpenQuickLog}
      />

      <MicroSprintCircuitCard
        selectedCircuitId={selectedCircuitId}
        isCircuitActive={isCircuitActive}
        activeBlockIndex={circuitBlockIndex}
        voiceCuesEnabled={circuitVoiceCues}
        onSelectCircuit={setSelectedCircuitId}
        onStartCircuit={(circuitId) => {
          trackFeatureUse("practice.micro_sprints");
          handleStartCircuit(circuitId);
        }}
        onSkipBlock={handleSkipCircuitBlock}
        onStopCircuit={handleStopCircuit}
        onToggleVoiceCues={() => setCircuitVoiceCues((v) => !v)}
      />

      <TempoEngine
        bpm={metronome.bpm}
        timeSignature={metronome.timeSignature}
        mode={metronome.mode}
        clickMode={metronome.clickMode}
        grooveStyle={metronome.grooveStyle}
        isPlaying={metronome.isPlaying}
        activeBeat={metronome.activeBeat}
        isMuted={metronome.isMuted}
        targetBpm={activeProject?.targetBpm}
        burstConfig={metronome.burstConfig}
        burstStatus={metronome.burstStatus}
        rampConfig={metronome.rampConfig}
        rampStatus={metronome.rampStatus}
        onBpmChange={(nextBpm) => metronome.setBpm(nextBpm)}
        onTimeSignatureChange={metronome.setTimeSignature}
        onModeChange={(mode) => {
          trackFeatureUse("practice.metronome");
          metronome.setMode(mode);
        }}
        onClickModeChange={(clickMode) => {
          trackFeatureUse("practice.metronome");
          metronome.setClickMode(clickMode);
        }}
        onGrooveStyleChange={(groove) => {
          trackFeatureUse("practice.metronome");
          metronome.setGrooveStyle(groove);
        }}
        onTogglePlay={handleTrackedToggleMetronome}
        onToggleMute={metronome.toggleMute}
        onTapTempo={() => {
          trackFeatureUse("practice.metronome");
          metronome.tapTempo();
        }}
        onUpdateRampConfig={handleTrackedUpdateRampConfig}
        onResetRamp={metronome.resetRamp}
      />

      <BpmLadderControl
        bpm={metronome.bpm}
        cleanStreak={metronome.cleanStreak}
        repsRequired={state.preferences.bpmLadderRepsRequired}
        stepSize={state.preferences.bpmLadderStep}
        highestCleanBpm={metronome.highestCleanBpm}
        lastEvent={metronome.lastLadderEvent}
        isTempoPlaying={metronome.isPlaying}
        burstConfig={metronome.burstConfig}
        burstStatus={metronome.burstStatus}
        onClean={handleTrackedCleanRep}
        onMiss={handleTrackedMissRep}
        onResetSession={metronome.resetLadderSession}
        onUpdateBurstConfig={metronome.updateBurstConfig}
        onToggleTempoPlay={handleTrackedToggleMetronome}
      />
    </div>
  );

  const handleSelectProject = useCallback(
    (projectId: string | null) => {
      trackFeatureUse("practice.projects");
      dispatch({ type: "SET_ACTIVE_PROJECT", projectId });
      if (!metronome.isPlaying && projectId !== null) {
        const lastProjectLog = state.logs.find(
          (l) => l.projectId === projectId && l.cleanBpm !== null,
        );
        if (lastProjectLog?.cleanBpm) {
          metronome.setBpm(lastProjectLog.cleanBpm);
        }
      }
    },
    [dispatch, metronome, state.logs, trackFeatureUse],
  );

  const projectsAndPolishNode = (
    <div ref={projectsAnchorRef} className="space-y-4 lg:space-y-5">
      <ProjectRotator
        pinnedProjects={pinnedProjects}
        parkedProjects={parkedProjects}
        activeProjectId={state.activeProjectId}
        onSelectProject={handleSelectProject}
        onAddProject={(payload) => {
          trackFeatureUse("practice.projects");
          dispatch({ type: "ADD_PROJECT", payload });
        }}
        onUpdateProject={(payload) => {
          trackFeatureUse("practice.projects");
          dispatch({ type: "UPDATE_PROJECT", payload });
        }}
        onTogglePin={(projectId) => {
          trackFeatureUse("practice.projects");
          dispatch({ type: "TOGGLE_PIN_PROJECT", projectId });
        }}
        onDeleteProject={(projectId) =>
          dispatch({ type: "DELETE_PROJECT", projectId })
        }
      />

      <PolishSprintBanner
        activeProject={activeProject}
        isPolishSprintActive={timer.isPolishSprint && timer.isRunning}
        onStartPolishSprint={handleStartPolishSprint}
      />
    </div>
  );

  const riffCaptureNode = (
    <RiffCaptureBar
      clips={state.riffClips}
      scratchpads={state.preferences.riffScratchpads ?? []}
      projects={state.projects}
      activeProject={activeProject}
      masterVolume={state.preferences.masterVolume}
      isSupported={recorder.isSupported}
      isRecording={recorder.isRecording}
      recordingSeconds={recorder.recordingSeconds}
      error={recorder.error}
      storageMode={recorder.storageMode}
      clipUrls={recorder.clipUrls}
      sessionOnlyIds={recorder.sessionOnlyIds}
      onToggleRecord={handleTrackedToggleRecord}
      onClearError={recorder.clearError}
      onDownloadClip={(clip) => void recorder.downloadClip(clip)}
      onDeleteClip={(clipId) => void recorder.removeClip(clipId)}
      onRenameClip={(id, label) =>
        dispatch({ type: "RENAME_RIFF_CLIP", id, label })
      }
      onSaveScratchpad={(note) =>
        dispatch({
          type: "UPDATE_PREFERENCES",
          payload: {
            riffScratchpads: [
              note,
              ...(state.preferences.riffScratchpads ?? []),
            ].slice(0, 24),
          },
        })
      }
      onDeleteScratchpad={(noteId) =>
        dispatch({
          type: "UPDATE_PREFERENCES",
          payload: {
            riffScratchpads: (state.preferences.riffScratchpads ?? []).filter(
              (n) => n.id !== noteId,
            ),
          },
        })
      }
    />
  );

  const workingMemoryCard = (
    <section
      aria-label="Externalized working memory summary"
      className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            Last Bookmark
          </h2>
          <p className="mt-1 truncate text-xs text-zinc-200">
            {lastResumeLine ?? "No bookmark saved yet."}
          </p>
        </div>
        <button
          id="btn-card-open-log"
          type="button"
          onClick={handleOpenQuickLog}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs font-medium text-amber-300 transition-colors hover:border-amber-400/40"
        >
          <BookMarked className="h-3.5 w-3.5" aria-hidden="true" />
          Log Sprint
        </button>
      </div>
    </section>
  );

  if (isHydrating) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-zinc-950 px-4 text-zinc-100">
        <div className="flex flex-col items-center gap-3">
          <img src="/icon.svg" alt="" className="h-10 w-10 rounded-xl" />
          <div className="inline-flex items-center gap-2 text-xs text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
            <span>Loading your FretFlow studio…</span>
          </div>
        </div>
      </main>
    );
  }

  return (
    <>
      <AppShell
        isOnline={pwa.isOnline}
        isWakeLocked={isWakeLocked}
        canPromptInstall={pwa.canPromptInstall}
        storageWarning={storageWarning}
        syncStatus={syncStatus}
        syncMessage={syncMessage}
        userEmail={user?.email ?? ""}
        userName={user?.name || ""}
        activeMobileTab={activeMobileTab}
        todayPracticeSeconds={todayPracticeSeconds}
        isPracticeRecording={isPracticeRecording}
        onSelectWorkspaceTab={setActiveMobileTab}
        onPromptInstall={() => void pwa.promptInstall()}
        onOpenPracticeStats={() => {
          setSettingsInitialTab("usage");
          setIsSettingsOpen(true);
        }}
        onOpenQuickLog={handleOpenQuickLog}
        onOpenSettings={() => {
          setSettingsInitialTab("preferences");
          setIsSettingsOpen(true);
        }}
        onRefreshSync={() => void refreshFromServer()}
        topBanner={
          <InstallPromptBanner
            canPromptInstall={pwa.canPromptInstall}
            showIosTip={pwa.showIosTip}
            isDismissed={pwa.isDismissed}
            onPromptInstall={() => void pwa.promptInstall()}
            onDismiss={pwa.dismissBanner}
          />
        }
        playWorkspaceSlot={
          <ScalePlayerView
            isActive={activeMobileTab === "play"}
            disableShortcuts={
              isQuickLogOpen || isSettingsOpen || timer.showHyperfocusModal
            }
            globalMasterVolume={state.preferences.masterVolume}
            onAudioActiveChange={setIsPlayAudioActive}
          />
        }
        trainWorkspaceSlot={
          <TrainWorkspaceView
            isActive={activeMobileTab === "train"}
            disableShortcuts={
              isQuickLogOpen || isSettingsOpen || timer.showHyperfocusModal
            }
            globalMasterVolume={state.preferences.masterVolume}
            noteHuntLaunchRequest={noteHuntLaunchRequest}
            onAudioActiveChange={setIsTrainAudioActive}
            onLogTrainingSession={({
              section,
              durationSeconds,
              cleanBpm,
              note,
            }) => {
              dispatch({
                type: "ADD_LOG",
                payload: {
                  projectId: null,
                  bucket: "theory",
                  section,
                  cleanBpm: cleanBpm ?? null,
                  durationSeconds,
                  note,
                },
              });
            }}
          />
        }
        heroSlot={heroNode}
        practiceMenuSlot={practiceMenuNode}
        leftColumnSlot={leftColumnNode}
        rightColumnSlot={
          <>
            <MetalDrillDeck
              masterVolume={state.preferences.masterVolume}
              onLoadWarmupTempo={handleLoadWarmupTempo}
              onExecuteConstraint={handleExecuteConstraint}
            />
            {projectsAndPolishNode}
            {workingMemoryCard}
            {riffCaptureNode}
          </>
        }
        mobileProjectsSlot={
          <>
            <MetalDrillDeck
              masterVolume={state.preferences.masterVolume}
              onLoadWarmupTempo={handleLoadWarmupTempo}
              onExecuteConstraint={handleExecuteConstraint}
            />
            {projectsAndPolishNode}
            {practiceMenuNode}
          </>
        }
        mobileRiffsSlot={
          <>
            {riffCaptureNode}
            {workingMemoryCard}
          </>
        }
        mobileBottomDock={
          <>
            {activeMobileTab !== "play" && activeMobileTab !== "train" && (
              <BottomPracticeBar
                isTempoPlaying={metronome.isPlaying}
                bpm={metronome.effectiveBpm}
                cleanStreak={metronome.cleanStreak}
                repsRequired={state.preferences.bpmLadderRepsRequired}
                isRecording={recorder.isRecording}
                recordingSeconds={recorder.recordingSeconds}
                onToggleTempo={handleTrackedToggleMetronome}
                onClean={handleTrackedCleanRep}
                onMiss={handleTrackedMissRep}
                onToggleRecord={handleTrackedToggleRecord}
              />
            )}
            <MobileTabNav
              activeTab={activeMobileTab}
              onSelectTab={setActiveMobileTab}
              riffCount={state.riffClips.length}
              pinnedCount={pinnedProjects.length}
            />
          </>
        }
      />

      <MetronomeDialog
        activeMobileTab={activeMobileTab}
        bpm={metronome.bpm}
        effectiveBpm={metronome.effectiveBpm}
        timeSignature={metronome.timeSignature}
        mode={metronome.mode}
        clickMode={metronome.clickMode}
        grooveStyle={metronome.grooveStyle}
        isPlaying={metronome.isPlaying}
        activeBeat={metronome.activeBeat}
        isMuted={metronome.isMuted}
        targetBpm={activeProject?.targetBpm}
        burstConfig={metronome.burstConfig}
        burstStatus={metronome.burstStatus}
        rampConfig={metronome.rampConfig}
        rampStatus={metronome.rampStatus}
        onBpmChange={(nextBpm) => metronome.setBpm(nextBpm)}
        onTimeSignatureChange={metronome.setTimeSignature}
        onModeChange={(mode) => {
          trackFeatureUse("practice.metronome");
          metronome.setMode(mode);
        }}
        onClickModeChange={(clickMode) => {
          trackFeatureUse("practice.metronome");
          metronome.setClickMode(clickMode);
        }}
        onGrooveStyleChange={(groove) => {
          trackFeatureUse("practice.metronome");
          metronome.setGrooveStyle(groove);
        }}
        onTogglePlay={handleTrackedToggleMetronome}
        onToggleMute={metronome.toggleMute}
        onTapTempo={() => {
          trackFeatureUse("practice.metronome");
          metronome.tapTempo();
        }}
        onUpdateRampConfig={handleTrackedUpdateRampConfig}
        onResetRamp={metronome.resetRamp}
      />

      <QuickLogDrawer
        isOpen={isQuickLogOpen}
        activeProject={activeProject}
        projects={state.projects}
        activeBucket={state.activeBucket}
        prefillCleanBpm={metronome.highestCleanBpm}
        prefillDurationSeconds={quickLogDuration}
        prefillSectionHint={quickLogSectionHint}
        lastResumeLine={lastResumeLine}
        logs={state.logs}
        onClose={() => setIsQuickLogOpen(false)}
        onSaveLog={(payload) => {
          trackFeatureUse("practice.quick_log");
          dispatch({ type: "ADD_LOG", payload });
          metronome.resetLadderSession();
        }}
        onDeleteLog={(logId) => dispatch({ type: "DELETE_LOG", logId })}
      />

      <HyperfocusModal
        isOpen={timer.showHyperfocusModal}
        cumulativeMinutes={Math.max(
          1,
          Math.round(timer.cumulativeSessionSeconds / 60),
        )}
        onKeepGoing={timer.dismissHyperfocusModal}
        onSwitchProject={handleHyperfocusSwitchProject}
        onWrapUp={handleHyperfocusWrapUp}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        initialTab={settingsInitialTab}
        preferences={state.preferences}
        featureUsage={featureUsage}
        canPromptInstall={pwa.canPromptInstall}
        showIosTip={pwa.showIosTip}
        isStandalone={pwa.isStandalone}
        userEmail={user?.email ?? ""}
        userName={user?.name || ""}
        syncStatus={syncStatus}
        onClose={() => setIsSettingsOpen(false)}
        onUpdatePreferences={(payload) =>
          dispatch({ type: "UPDATE_PREFERENCES", payload })
        }
        onResetFeatureUsage={resetFeatureUsage}
        onExportJson={exportStateJson}
        onImportJson={importStateJson}
        onPromptInstall={() => void pwa.promptInstall()}
        onRefreshSync={() => void refreshFromServer()}
        onLogout={() => {
          setIsSettingsOpen(false);
          logout();
        }}
      />
    </>
  );
}

export default function App() {
  const {
    user,
    isCheckingSession,
    isSigningIn,
    authError,
    loginWithGoogle,
  } = useAuth();

  if (isCheckingSession) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-zinc-950 px-4 text-zinc-100">
        <div className="flex flex-col items-center gap-3">
          <img src="/icon.svg" alt="" className="h-10 w-10 rounded-xl" />
          <div className="inline-flex items-center gap-2 text-xs text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
            <span>Checking session…</span>
          </div>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <LoginScreen
        isSigningIn={isSigningIn}
        error={authError}
        onSignInWithGoogle={() => void loginWithGoogle()}
      />
    );
  }

  return (
    <PracticeProvider key={user.id}>
      <AuthenticatedApp />
    </PracticeProvider>
  );
}
