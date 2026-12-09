import { useCallback, useEffect, useRef, useState } from "react";
import { BookMarked, Loader2 } from "lucide-react";
import { useAuth } from "./context/AuthContext";
import { PracticeProvider, usePractice } from "./context/PracticeContext";
import { useMetronome } from "./hooks/useMetronome";
import { useVisualTimer } from "./hooks/useVisualTimer";
import { useRiffRecorder } from "./hooks/useRiffRecorder";
import { useWakeLock } from "./hooks/useWakeLock";
import { usePwaInstall } from "./hooks/usePwaInstall";
import type { MobileTab, PracticeBucket, TempoMode } from "./types/practice";
import { LoginScreen } from "./components/auth/LoginScreen";
import { AppShell } from "./components/layout/AppShell";
import { SettingsModal } from "./components/layout/SettingsModal";
import { TwoMinuteHero } from "./components/quickstart/TwoMinuteHero";
import { PracticeMenu } from "./components/quickstart/PracticeMenu";
import { VisualTimerRing } from "./components/timer/VisualTimerRing";
import { HyperfocusModal } from "./components/timer/HyperfocusModal";
import { TempoEngine } from "./components/tempo/TempoEngine";
import { BpmLadderControl } from "./components/tempo/BpmLadderControl";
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
    addRiffClipWithBlob,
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
  const [quickLogDuration, setQuickLogDuration] = useState(0);
  const [quickLogSectionHint, setQuickLogSectionHint] = useState<
    string | undefined
  >(undefined);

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
    masterVolume: state.preferences.masterVolume,
    ladderStep: state.preferences.bpmLadderStep,
    ladderRepsRequired: state.preferences.bpmLadderRepsRequired,
  });

  const isPolishSprintRef = useRef(false);

  const handleSprintComplete = useCallback(
    (completedDurationSeconds: number) => {
      metronome.playCompleteCue();
      setQuickLogDuration(completedDurationSeconds);
      setQuickLogSectionHint(
        isPolishSprintRef.current
          ? "Polish sprint — transitions & micro-timing"
          : undefined,
      );
      setIsQuickLogOpen(true);
    },
    [metronome],
  );

  const timer = useVisualTimer({
    initialMinutes: state.preferences.defaultSprintMinutes,
    hyperfocusCheckInMinutes: state.preferences.hyperfocusCheckInMinutes,
    onSprintComplete: handleSprintComplete,
  });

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
  const { isLocked: isWakeLocked } = useWakeLock(
    timer.isRunning ||
      metronome.isPlaying ||
      recorder.isRecording ||
      isPlayAudioActive ||
      isTrainAudioActive,
  );

  /**
   * "Just Play 2 Minutes" zero-friction bypass:
   * - Unlocks Web Audio synchronously inside click/tap handler
   * - Selects active project (or falls back to first pinned / Free Play)
   * - Starts 2:00 visual countdown immediately and focuses workspace
   */
  const handleJustPlayTwoMinutes = useCallback(() => {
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
  }, [dispatch, metronome, pinnedProjects, state.activeProjectId, timer]);

  const handleSelectBucket = useCallback(
    (bucket: PracticeBucket, suggestedMinutes: number | null) => {
      dispatch({ type: "SET_ACTIVE_BUCKET", bucket });
      if (!timer.isRunning) {
        timer.selectPreset(suggestedMinutes, {
          autoStart: false,
          polish: false,
        });
      }
    },
    [dispatch, timer],
  );

  const handleStartPolishSprint = useCallback(() => {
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
  }, [activeProject, dispatch, metronome, timer]);

  const handleOpenQuickLog = useCallback(() => {
    setQuickLogDuration(Math.round(timer.elapsedSeconds));
    setQuickLogSectionHint(
      timer.isPolishSprint
        ? "Polish sprint — transitions & micro-timing"
        : undefined,
    );
    setIsQuickLogOpen(true);
  }, [timer.elapsedSeconds, timer.isPolishSprint]);

  const handleTimerToggle = useCallback(() => {
    metronome.unlockAudio();
    timer.toggle();
  }, [metronome, timer]);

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
        metronome.togglePlay();
        return;
      }

      const key = event.key.toLowerCase();
      if (key === "c") {
        event.preventDefault();
        metronome.recordClean();
      } else if (key === "m") {
        event.preventDefault();
        metronome.recordMiss();
      } else if (key === "r") {
        event.preventDefault();
        recorder.toggleRecording();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    activeMobileTab,
    isQuickLogOpen,
    isSettingsOpen,
    metronome,
    recorder,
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
        onSelectPreset={(minutes) =>
          timer.selectPreset(minutes, { autoStart: false, polish: false })
        }
        onOpenQuickLog={handleOpenQuickLog}
      />

      <TempoEngine
        bpm={metronome.bpm}
        timeSignature={metronome.timeSignature}
        mode={metronome.mode}
        isPlaying={metronome.isPlaying}
        activeBeat={metronome.activeBeat}
        isMuted={metronome.isMuted}
        targetBpm={activeProject?.targetBpm}
        onBpmChange={(nextBpm) => metronome.setBpm(nextBpm)}
        onTimeSignatureChange={metronome.setTimeSignature}
        onModeChange={metronome.setMode}
        onTogglePlay={metronome.togglePlay}
        onToggleMute={metronome.toggleMute}
        onTapTempo={metronome.tapTempo}
      />

      <BpmLadderControl
        bpm={metronome.bpm}
        cleanStreak={metronome.cleanStreak}
        repsRequired={state.preferences.bpmLadderRepsRequired}
        stepSize={state.preferences.bpmLadderStep}
        highestCleanBpm={metronome.highestCleanBpm}
        lastEvent={metronome.lastLadderEvent}
        onClean={metronome.recordClean}
        onMiss={metronome.recordMiss}
        onResetSession={metronome.resetLadderSession}
      />
    </div>
  );

  const handleSelectProject = useCallback(
    (projectId: string | null) => {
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
    [dispatch, metronome, state.logs],
  );

  const projectsAndPolishNode = (
    <div ref={projectsAnchorRef} className="space-y-4 lg:space-y-5">
      <ProjectRotator
        pinnedProjects={pinnedProjects}
        parkedProjects={parkedProjects}
        activeProjectId={state.activeProjectId}
        onSelectProject={handleSelectProject}
        onAddProject={(payload) => dispatch({ type: "ADD_PROJECT", payload })}
        onUpdateProject={(payload) =>
          dispatch({ type: "UPDATE_PROJECT", payload })
        }
        onTogglePin={(projectId) =>
          dispatch({ type: "TOGGLE_PIN_PROJECT", projectId })
        }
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
      projects={state.projects}
      activeProject={activeProject}
      isSupported={recorder.isSupported}
      isRecording={recorder.isRecording}
      recordingSeconds={recorder.recordingSeconds}
      error={recorder.error}
      storageMode={recorder.storageMode}
      clipUrls={recorder.clipUrls}
      sessionOnlyIds={recorder.sessionOnlyIds}
      onToggleRecord={recorder.toggleRecording}
      onClearError={recorder.clearError}
      onDownloadClip={(clip) => void recorder.downloadClip(clip)}
      onDeleteClip={(clipId) => void recorder.removeClip(clipId)}
      onRenameClip={(id, label) =>
        dispatch({ type: "RENAME_RIFF_CLIP", id, label })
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
        onSelectWorkspaceTab={setActiveMobileTab}
        onPromptInstall={() => void pwa.promptInstall()}
        onOpenQuickLog={handleOpenQuickLog}
        onOpenSettings={() => setIsSettingsOpen(true)}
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
            {projectsAndPolishNode}
            {workingMemoryCard}
            {riffCaptureNode}
          </>
        }
        mobileProjectsSlot={
          <>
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
                bpm={metronome.bpm}
                cleanStreak={metronome.cleanStreak}
                repsRequired={state.preferences.bpmLadderRepsRequired}
                isRecording={recorder.isRecording}
                recordingSeconds={recorder.recordingSeconds}
                onToggleTempo={metronome.togglePlay}
                onClean={metronome.recordClean}
                onMiss={metronome.recordMiss}
                onToggleRecord={recorder.toggleRecording}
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
        preferences={state.preferences}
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
