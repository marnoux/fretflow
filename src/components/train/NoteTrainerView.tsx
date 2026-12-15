import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  BookMarked,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Dices,
  Eye,
  EyeOff,
  Guitar,
  Mic,
  MicOff,
  Minus,
  Music,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SkipForward,
  Sparkles,
  Square,
  Target,
  Timer,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { PitchClass } from "../../types/scalePlayer";
import type {
  BeatsPerItem,
  FretRangePreset,
  NotePromptItem,
  NoteTrainerPersistedState,
  NoteTrainerSessionRecord,
  NoteTrainerSettings,
  NoteTrainerSubView,
} from "../../types/noteTrainer";
import { usePractice } from "../../context/PracticeContext";
import {
  signalPracticeActivity,
  useActiveFeatureDwell,
} from "../../hooks/useFeatureTracking";
import type { FeatureId } from "../../types/featureUsage";
import {
  TUNING_PRESETS,
  getTuningPresetById,
  midiToNoteName,
  midiToNoteWithOctave,
} from "../../utils/tunings";
import {
  createDefaultNoteTrainerState,
  createEmptyByPitchClass,
} from "../../utils/noteTrainerDefaults";
import {
  FRET_RANGE_SPECS,
  applyNoteOutcomeToState,
  buildOrderedNoteSequence,
  buildPromptsForNote,
  buildSpatialMissFeedback,
  getEnabledStringIndices,
  getFretRangeSpec,
  getGuitarStringNumber,
  pickRandomNotePrompt,
  shuffleEntries,
  type NoteSequenceEntry,
} from "../../utils/noteTrainerLogic";
import { NoteTrainerAudioEngine } from "../../utils/noteTrainerAudio";
import { useGuitarPitchDetector } from "../../hooks/useGuitarPitchDetector";
import {
  NoteTrainerFretboard,
  type FretTapFlash,
} from "./NoteTrainerFretboard";
import { NoteTrainerMasteryView } from "./NoteTrainerMasteryView";
import { SixtySecondNoteHuntView } from "./SixtySecondNoteHuntView";

const HOLD_LOCK_MS = 180;
const MIC_COOLDOWN_MS = 520;

interface NoteTrainerViewProps {
  isActive: boolean;
  disableShortcuts: boolean;
  globalMasterVolume: number;
  initialHuntRequest?: { targetPc: PitchClass; nonce: number } | null;
  onAudioActiveChange?: (active: boolean) => void;
  onLogNoteTrainingSession?: (payload: {
    section: string;
    durationSeconds: number;
    cleanBpm: number | null;
    note?: string;
  }) => void;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

export function NoteTrainerView({
  isActive,
  disableShortcuts,
  globalMasterVolume,
  initialHuntRequest = null,
  onAudioActiveChange,
  onLogNoteTrainingSession,
}: NoteTrainerViewProps) {
  const {
    earTrainerState,
    setEarTrainerState,
    scalePlayerState,
    setScalePlayerState,
    trackFeatureUse,
  } = usePractice();

  const noteState: NoteTrainerPersistedState = useMemo(
    () => earTrainerState.noteTrainer ?? createDefaultNoteTrainerState(),
    [earTrainerState.noteTrainer],
  );
  const settings = noteState.settings;
  const tuning = scalePlayerState.tuning;
  const leftHanded = scalePlayerState.display.leftHanded;
  const showNeckInlays = scalePlayerState.display.showNeckInlays;

  const updateNoteState = useCallback(
    (
      updater: (prev: NoteTrainerPersistedState) => NoteTrainerPersistedState,
    ) => {
      setEarTrainerState((prev) => ({
        ...prev,
        noteTrainer: updater(
          prev.noteTrainer ?? createDefaultNoteTrainerState(),
        ),
      }));
    },
    [setEarTrainerState],
  );

  const updateSettings = useCallback(
    (patch: Partial<NoteTrainerSettings>) => {
      updateNoteState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          ...patch,
        },
      }));
    },
    [updateNoteState],
  );

  // Audio engine instance
  const engineRef = useRef<NoteTrainerAudioEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new NoteTrainerAudioEngine();
  }
  const audioEngine = engineRef.current;

  useEffect(() => {
    audioEngine.setMasterVolume(globalMasterVolume);
  }, [audioEngine, globalMasterVolume]);

  useEffect(() => {
    audioEngine.setConfig({
      bpm: settings.bpm,
      beatsPerItem: settings.beatsPerItem,
      clickEnabled: settings.clickEnabled,
    });
  }, [audioEngine, settings.bpm, settings.beatsPerItem, settings.clickEnabled]);

  useEffect(() => {
    return () => {
      audioEngine.dispose();
    };
  }, [audioEngine]);

  // UI Sub-views & ephemeral session state
  const [subView, setSubView] = useState<NoteTrainerSubView>("drill");
  const [huntAudioActive, setHuntAudioActive] = useState(false);

  // Switch directly to 60s Note Hunt when launched from Practice Creative Constraint Roller
  useEffect(() => {
    if (initialHuntRequest) {
      setSubView("hunt");
    }
  }, [initialHuntRequest]);
  const [isTuningMenuOpen, setIsTuningMenuOpen] = useState(false);
  const [weakSpotBias, setWeakSpotBias] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [activeBeat, setActiveBeat] = useState<number>(-1);
  const [noteIdx, setNoteIdx] = useState(0);
  const [stringStepIdx, setStringStepIdx] = useState(0);
  const [randomPrompt, setRandomPrompt] = useState<NotePromptItem | null>(null);

  const [revealAnswer, setRevealAnswer] = useState(false);
  const [tapFlash, setTapFlash] = useState<FretTapFlash | null>(null);
  const [feedbackText, setFeedbackText] = useState<string | null>(null);
  const [feedbackTone, setFeedbackTone] = useState<
    "neutral" | "correct" | "wrong"
  >("neutral");

  // Active drill session counters
  const [sessionHits, setSessionHits] = useState(0);
  const [sessionAttempts, setSessionAttempts] = useState(0);
  const [sessionStreak, setSessionStreak] = useState(0);
  const [sessionStartedAt, setSessionStartedAt] = useState<number | null>(null);
  const [sessionLoggedBanner, setSessionLoggedBanner] = useState(false);
  const [lastResponseMs, setLastResponseMs] = useState<number | null>(null);

  // Shuffle seed so clicking Shuffle re-randomizes cleanly
  const [shuffleSeed, setShuffleSeed] = useState(0);

  const enabledStringIndices = useMemo(
    () => getEnabledStringIndices(tuning, settings.disabledStringIndices),
    [tuning, settings.disabledStringIndices],
  );

  const fretRangeSpec = useMemo(
    () => getFretRangeSpec(settings.fretRange),
    [settings.fretRange],
  );

  // Build valid note sequence (filtered to notes that exist on >=1 enabled string in active fret range)
  const noteSequence = useMemo<NoteSequenceEntry[]>(() => {
    const ordered = buildOrderedNoteSequence(
      settings.includeSharps,
      settings.includeFlats,
    ).filter(
      (entry) =>
        buildPromptsForNote({
          note: entry,
          tuning,
          enabledStringIndices,
          fretRange: settings.fretRange,
        }).length > 0,
    );
    const base =
      ordered.length > 0
        ? ordered
        : buildOrderedNoteSequence(false, false);
    if (!settings.shuffleNotes) {
      return base;
    }
    return shuffleEntries(base);
    // shuffleSeed intentionally forces fresh shuffle order when toggled/reshuffled
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    settings.includeSharps,
    settings.includeFlats,
    settings.shuffleNotes,
    settings.fretRange,
    tuning,
    enabledStringIndices,
    shuffleSeed,
  ]);

  const safeNoteIdx =
    noteSequence.length > 0 ? Math.min(noteIdx, noteSequence.length - 1) : 0;
  const currentSequenceNote = noteSequence[safeNoteIdx] ?? null;

  const promptsForCurrentNote = useMemo(() => {
    if (!currentSequenceNote) return [];
    return buildPromptsForNote({
      note: currentSequenceNote,
      tuning,
      enabledStringIndices,
      fretRange: settings.fretRange,
    });
  }, [
    currentSequenceNote,
    tuning,
    enabledStringIndices,
    settings.fretRange,
  ]);

  const safeStringStepIdx =
    promptsForCurrentNote.length > 0
      ? Math.min(stringStepIdx, promptsForCurrentNote.length - 1)
      : 0;

  // Determine whether we are pulling random prompts or walking the ordered sequence
  const usesRandomPool =
    settings.randomizerMode ||
    settings.mode === "blind" ||
    settings.mode === "mic";

  // Keep randomPrompt always valid whenever pool/tuning/strings/range change
  useEffect(() => {
    if (!usesRandomPool) return;
    setRandomPrompt((prev) => {
      if (
        prev &&
        enabledStringIndices.includes(prev.stringIndex) &&
        tuning.midiNotes[prev.stringIndex] === prev.stringOpenMidi &&
        prev.validFrets.every(
          (f) => f >= fretRangeSpec.minFret && f <= fretRangeSpec.maxFret,
        ) &&
        noteSequence.some((n) => n.pitchClass === prev.pitchClass)
      ) {
        return prev;
      }
      return pickRandomNotePrompt({
        notes: noteSequence,
        tuning,
        enabledStringIndices,
        fretRange: settings.fretRange,
        previous: prev,
        weakSpotBias,
        byCell: noteState.byCell,
      });
    });
  }, [
    usesRandomPool,
    enabledStringIndices,
    tuning,
    fretRangeSpec.minFret,
    fretRangeSpec.maxFret,
    noteSequence,
    settings.fretRange,
    weakSpotBias,
    noteState.byCell,
  ]);

  const activePrompt: NotePromptItem | null = usesRandomPool
    ? randomPrompt
    : (promptsForCurrentNote[safeStringStepIdx] ?? null);

  // Track when the active prompt appeared for response-time analytics
  const promptShownAtRef = useRef<number>(Date.now());
  const answeredCurrentRef = useRef<boolean>(false);
  const flashTimerRef = useRef<number | null>(null);
  const advanceTimerRef = useRef<number | null>(null);

  const clearEphemeralTimers = useCallback(() => {
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearEphemeralTimers();
    };
  }, [clearEphemeralTimers]);

  const promptKey = activePrompt
    ? `${activePrompt.pitchClass}:${activePrompt.stringIndex}:${activePrompt.primaryFret}:${activePrompt.noteLabel}`
    : "none";

  useEffect(() => {
    promptShownAtRef.current = Date.now();
    answeredCurrentRef.current = false;
  }, [promptKey, settings.mode]);

  // --- Live Guitar Pitch Detection (Mic Mode) ---
  const targetMidis = useMemo(() => {
    if (!activePrompt) return [];
    return activePrompt.validFrets.map(
      (fret) => activePrompt.stringOpenMidi + fret,
    );
  }, [activePrompt]);

  const pitch = useGuitarPitchDetector({
    targetMidis,
    targetPc: activePrompt?.pitchClass ?? null,
    exactOctave: settings.micExactOctave,
    toleranceCents: settings.micToleranceCents,
    preferFlats: activePrompt?.preferFlats ?? settings.includeFlats,
  });

  // Notify AppShell wake lock whenever metronome OR mic OR 60s hunt is active
  useEffect(() => {
    onAudioActiveChange?.(
      isActive && (isPlaying || pitch.isListening || huntAudioActive),
    );
  }, [isActive, isPlaying, pitch.isListening, huntAudioActive, onAudioActiveChange]);

  const activeNoteFeature: FeatureId =
    subView === "hunt"
      ? "train.note_hunt"
      : subView === "mastery"
        ? "train.note_mastery"
        : "train.note_drill";
  useActiveFeatureDwell([activeNoteFeature], {
    active: isActive,
    keepAlive: isPlaying || pitch.isListening || huntAudioActive,
  });

  // Stop audio & mic cleanly when leaving the view or switching to Mastery tab
  const stopMetronome = useCallback(() => {
    audioEngine.stopMetronome();
    setIsPlaying(false);
    setActiveBeat(-1);
  }, [audioEngine]);

  useEffect(() => {
    if (!isActive || subView !== "drill") {
      stopMetronome();
      pitch.stopListening();
    }
  }, [isActive, subView, stopMetronome, pitch.stopListening]);

  // Stop mic when switching away from mic mode; stop metronome when entering mic mode
  useEffect(() => {
    if (settings.mode !== "mic" && pitch.isListening) {
      pitch.stopListening();
    }
    if (settings.mode === "mic" && isPlaying) {
      stopMetronome();
    }
    setRevealAnswer(false);
    setTapFlash(null);
    setFeedbackText(null);
    setFeedbackTone("neutral");
  }, [settings.mode, pitch.isListening, pitch.stopListening, isPlaying, stopMetronome]);

  // --- Stepping helpers ---
  const advanceRandomPrompt = useCallback(
    (playRef = false) => {
      const next = pickRandomNotePrompt({
        notes: noteSequence,
        tuning,
        enabledStringIndices,
        fretRange: settings.fretRange,
        previous: activePrompt,
        weakSpotBias,
        byCell: noteState.byCell,
      });
      setRandomPrompt(next);
      setRevealAnswer(false);
      setFeedbackText(null);
      setFeedbackTone("neutral");
      if (playRef && next && settings.referenceToneEnabled) {
        audioEngine.playGuitarMidi(next.primaryMidi, 0.85);
      }
      return next;
    },
    [
      noteSequence,
      tuning,
      enabledStringIndices,
      settings.fretRange,
      settings.referenceToneEnabled,
      activePrompt,
      weakSpotBias,
      noteState.byCell,
      audioEngine,
    ],
  );

  // Refs for drift-free metronome beat handler (avoids stale closures)
  const latestRef = useRef({
    settings,
    noteSequence,
    safeNoteIdx,
    safeStringStepIdx,
    promptsForCurrentNote,
    activePrompt,
    usesRandomPool,
    tuning,
    enabledStringIndices,
    weakSpotBias,
    byCell: noteState.byCell,
  });
  latestRef.current = {
    settings,
    noteSequence,
    safeNoteIdx,
    safeStringStepIdx,
    promptsForCurrentNote,
    activePrompt,
    usesRandomPool,
    tuning,
    enabledStringIndices,
    weakSpotBias,
    byCell: noteState.byCell,
  };

  const isFirstBeatTickRef = useRef(true);

  const stepOrderedForward = useCallback(
    (allowStopAtEnd: boolean): NotePromptItem | null => {
      const cur = latestRef.current;
      const curNotePrompts = cur.promptsForCurrentNote;
      if (cur.safeStringStepIdx + 1 < curNotePrompts.length) {
        const nextStrIdx = cur.safeStringStepIdx + 1;
        setStringStepIdx(nextStrIdx);
        return curNotePrompts[nextStrIdx] ?? null;
      }

      if (cur.settings.loopCurrentNote) {
        setStringStepIdx(0);
        return curNotePrompts[0] ?? null;
      }

      if (cur.safeNoteIdx + 1 < cur.noteSequence.length) {
        const nextNoteIdx = cur.safeNoteIdx + 1;
        setNoteIdx(nextNoteIdx);
        setStringStepIdx(0);
        const nextPrompts = buildPromptsForNote({
          note: cur.noteSequence[nextNoteIdx],
          tuning: cur.tuning,
          enabledStringIndices: cur.enabledStringIndices,
          fretRange: cur.settings.fretRange,
        });
        return nextPrompts[0] ?? null;
      }

      if (cur.settings.loopSequence) {
        setNoteIdx(0);
        setStringStepIdx(0);
        const firstPrompts = cur.noteSequence[0]
          ? buildPromptsForNote({
              note: cur.noteSequence[0],
              tuning: cur.tuning,
              enabledStringIndices: cur.enabledStringIndices,
              fretRange: cur.settings.fretRange,
            })
          : [];
        return firstPrompts[0] ?? null;
      }

      if (allowStopAtEnd) {
        stopMetronome();
      }
      return null;
    },
    [stopMetronome],
  );

  const stepOrderedBackward = useCallback(() => {
    const cur = latestRef.current;
    if (cur.safeStringStepIdx > 0) {
      const prevStrIdx = cur.safeStringStepIdx - 1;
      setStringStepIdx(prevStrIdx);
      const target = cur.promptsForCurrentNote[prevStrIdx];
      if (target && cur.settings.referenceToneEnabled) {
        audioEngine.playGuitarMidi(target.primaryMidi, 0.85);
      }
      return;
    }

    const prevNoteIdx =
      cur.safeNoteIdx > 0 ? cur.safeNoteIdx - 1 : cur.noteSequence.length - 1;
    const prevNote = cur.noteSequence[prevNoteIdx];
    if (!prevNote) return;
    const prevPrompts = buildPromptsForNote({
      note: prevNote,
      tuning: cur.tuning,
      enabledStringIndices: cur.enabledStringIndices,
      fretRange: cur.settings.fretRange,
    });
    const lastIdx = Math.max(0, prevPrompts.length - 1);
    setNoteIdx(prevNoteIdx);
    setStringStepIdx(lastIdx);
    if (prevPrompts[lastIdx] && cur.settings.referenceToneEnabled) {
      audioEngine.playGuitarMidi(prevPrompts[lastIdx].primaryMidi, 0.85);
    }
  }, [audioEngine]);

  const jumpNoteOffset = useCallback(
    (delta: number) => {
      if (noteSequence.length === 0) return;
      const nextIdx =
        (safeNoteIdx + delta + noteSequence.length) % noteSequence.length;
      setNoteIdx(nextIdx);
      setStringStepIdx(0);
      audioEngine.resetBeatPhase();
      const target = buildPromptsForNote({
        note: noteSequence[nextIdx],
        tuning,
        enabledStringIndices,
        fretRange: settings.fretRange,
      })[0];
      if (target && settings.referenceToneEnabled) {
        audioEngine.playGuitarMidi(target.primaryMidi, 0.85);
      }
    },
    [
      noteSequence,
      safeNoteIdx,
      audioEngine,
      tuning,
      enabledStringIndices,
      settings.fretRange,
      settings.referenceToneEnabled,
    ],
  );

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) {
      stopMetronome();
      return;
    }

    audioEngine.unlock();
    isFirstBeatTickRef.current = true;
    setIsPlaying(true);
    setRevealAnswer(false);

    audioEngine.startMetronome({
      onBeat: (beatIndex) => {
        setActiveBeat(beatIndex);
        const cur = latestRef.current;

        if (cur.settings.mode === "guided") {
          if (beatIndex === 0) {
            if (isFirstBeatTickRef.current) {
              isFirstBeatTickRef.current = false;
              if (cur.activePrompt && cur.settings.referenceToneEnabled) {
                audioEngine.playGuitarMidi(cur.activePrompt.primaryMidi, 0.85);
              }
            } else if (cur.usesRandomPool) {
              const next = pickRandomNotePrompt({
                notes: cur.noteSequence,
                tuning: cur.tuning,
                enabledStringIndices: cur.enabledStringIndices,
                fretRange: cur.settings.fretRange,
                previous: cur.activePrompt,
              });
              setRandomPrompt(next);
              if (next && cur.settings.referenceToneEnabled) {
                audioEngine.playGuitarMidi(next.primaryMidi, 0.85);
              }
            } else {
              const next = stepOrderedForward(true);
              if (next && cur.settings.referenceToneEnabled) {
                audioEngine.playGuitarMidi(next.primaryMidi, 0.85);
              }
            }
          }
          return;
        }

        // Blind Recall Timed Metronome Reveal
        if (cur.settings.mode === "blind") {
          const lastBeat = cur.settings.beatsPerItem - 1;
          if (beatIndex === 0) {
            if (isFirstBeatTickRef.current) {
              isFirstBeatTickRef.current = false;
              setRevealAnswer(false);
            } else {
              // Advance to next prompt on new bar
              if (!answeredCurrentRef.current && cur.activePrompt) {
                // Record timed-out miss if they never got it
                setSessionAttempts((a) => a + 1);
                setSessionStreak(0);
                updateNoteState((prev) =>
                  applyNoteOutcomeToState(prev, {
                    openMidi: cur.activePrompt!.stringOpenMidi,
                    pitchClass: cur.activePrompt!.pitchClass,
                    isCorrect: false,
                    currentStreak: 0,
                  }),
                );
              }
              const next = pickRandomNotePrompt({
                notes: cur.noteSequence,
                tuning: cur.tuning,
                enabledStringIndices: cur.enabledStringIndices,
                fretRange: cur.settings.fretRange,
                previous: cur.activePrompt,
                weakSpotBias: cur.weakSpotBias,
                byCell: cur.byCell,
              });
              setRandomPrompt(next);
              setRevealAnswer(false);
              setTapFlash(null);
              setFeedbackText(null);
              setFeedbackTone("neutral");
            }
          } else if (beatIndex === lastBeat && !answeredCurrentRef.current) {
            setRevealAnswer(true);
            if (cur.activePrompt) {
              setFeedbackText(
                `Answer: ${cur.activePrompt.noteLabel} on fret ${cur.activePrompt.validFrets.join(" / ")}`,
              );
              setFeedbackTone("neutral");
              if (cur.settings.referenceToneEnabled) {
                audioEngine.playGuitarMidi(cur.activePrompt.primaryMidi, 0.75);
              }
            }
          }
        }
      },
    });
  }, [
    isPlaying,
    stopMetronome,
    audioEngine,
    stepOrderedForward,
    updateNoteState,
  ]);

  // --- Record Hit / Miss & Auto-Advance ---
  const recordAttempt = useCallback(
    (prompt: NotePromptItem, isCorrect: boolean, responseMs?: number) => {
      signalPracticeActivity("train");
      if (sessionStartedAt === null) {
        setSessionStartedAt(Date.now());
      }
      setSessionLoggedBanner(false);
      setSessionAttempts((prev) => prev + 1);

      let nextStreak = 0;
      if (isCorrect) {
        setSessionHits((prev) => prev + 1);
        setSessionStreak((prev) => {
          nextStreak = prev + 1;
          return nextStreak;
        });
        if (responseMs !== undefined) {
          setLastResponseMs(responseMs);
        }
      } else {
        setSessionStreak(0);
      }

      updateNoteState((prev) =>
        applyNoteOutcomeToState(prev, {
          openMidi: prompt.stringOpenMidi,
          pitchClass: prompt.pitchClass,
          isCorrect,
          responseMs,
          currentStreak: isCorrect ? sessionStreak + 1 : 0,
        }),
      );
    },
    [sessionStartedAt, sessionStreak, updateNoteState],
  );

  // --- Mic Mode Hold-to-Lock Verification ---
  const [micHoldProgress, setMicHoldProgress] = useState(0);
  const micHoldMsRef = useRef(0);
  const micCooldownUntilRef = useRef(0);
  const pitchMatchRef = useRef(false);
  const pitchDetectedMidiRef = useRef<number | null>(null);
  pitchMatchRef.current = pitch.reading.isTargetMatch;
  pitchDetectedMidiRef.current = pitch.reading.detectedMidi;

  useEffect(() => {
    if (settings.mode !== "mic" || !pitch.isListening || !activePrompt) {
      micHoldMsRef.current = 0;
      setMicHoldProgress(0);
      return;
    }

    let lastTick = performance.now();
    const intervalId = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(80, now - lastTick);
      lastTick = now;

      if (now < micCooldownUntilRef.current || answeredCurrentRef.current) {
        micHoldMsRef.current = 0;
        setMicHoldProgress(0);
        return;
      }

      if (pitchMatchRef.current) {
        micHoldMsRef.current = Math.min(HOLD_LOCK_MS, micHoldMsRef.current + dt);
      } else {
        // Gentle decay so a 30ms fret buzz doesn't zero out progress
        micHoldMsRef.current = Math.max(0, micHoldMsRef.current - dt * 1.4);
      }

      const progress = micHoldMsRef.current / HOLD_LOCK_MS;
      setMicHoldProgress(progress);

      if (micHoldMsRef.current >= HOLD_LOCK_MS) {
        micHoldMsRef.current = 0;
        setMicHoldProgress(0);
        answeredCurrentRef.current = true;
        micCooldownUntilRef.current = now + MIC_COOLDOWN_MS;

        const elapsed = Date.now() - promptShownAtRef.current;
        const matchedMidi = pitchDetectedMidiRef.current;
        const matchedFret =
          matchedMidi !== null
            ? activePrompt.validFrets.find(
                (f) => activePrompt.stringOpenMidi + f === matchedMidi,
              ) ?? activePrompt.primaryFret
            : activePrompt.primaryFret;

        audioEngine.playCorrectCue();
        setTapFlash({
          stringIndex: activePrompt.stringIndex,
          fret: matchedFret,
          kind: "correct",
          label: activePrompt.noteLabel,
        });
        setFeedbackText(
          `Locked ${activePrompt.noteLabel} on fret ${matchedFret} · ${(elapsed / 1000).toFixed(1)}s`,
        );
        setFeedbackTone("correct");
        recordAttempt(activePrompt, true, elapsed);

        clearEphemeralTimers();
        advanceTimerRef.current = window.setTimeout(() => {
          setTapFlash(null);
          advanceRandomPrompt(false);
        }, 560);
      }
    }, 25);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [
    settings.mode,
    pitch.isListening,
    activePrompt,
    audioEngine,
    recordAttempt,
    clearEphemeralTimers,
    advanceRandomPrompt,
  ]);

  // --- Fret Click Handler ---
  const handleFretClick = useCallback(
    (stringIndex: number, fret: number, midi: number) => {
      audioEngine.unlock();

      if (settings.mode === "guided" || settings.mode === "mic" || !activePrompt) {
        // Audition the clicked fret note
        audioEngine.playGuitarMidi(midi, 0.9);
        const noteLabel = midiToNoteName(
          midi,
          activePrompt?.preferFlats ?? settings.includeFlats,
        );
        setTapFlash({
          stringIndex,
          fret,
          kind: "peek",
          label: noteLabel,
        });
        clearEphemeralTimers();
        flashTimerRef.current = window.setTimeout(() => {
          setTapFlash(null);
        }, 420);
        return;
      }

      // Blind Recall mode: check answer!
      if (answeredCurrentRef.current) {
        audioEngine.playGuitarMidi(midi, 0.7);
        return;
      }

      const isRightString = stringIndex === activePrompt.stringIndex;
      const isRightFret = activePrompt.validFrets.includes(fret);
      const isCorrect = isRightString && isRightFret;

      if (isCorrect) {
        answeredCurrentRef.current = true;
        const elapsed = Date.now() - promptShownAtRef.current;
        audioEngine.playGuitarMidi(midi, 0.9);
        audioEngine.playCorrectCue();

        setTapFlash({
          stringIndex,
          fret,
          kind: "correct",
          label: activePrompt.noteLabel,
        });
        setFeedbackText(
          `Spot on! ${activePrompt.noteLabel} on fret ${fret} · ${(elapsed / 1000).toFixed(1)}s`,
        );
        setFeedbackTone("correct");
        recordAttempt(activePrompt, true, elapsed);

        // In untimed Blind Recall, auto-advance smoothly; if metronome is running, wait for next beat 1
        if (!isPlaying) {
          clearEphemeralTimers();
          advanceTimerRef.current = window.setTimeout(() => {
            setTapFlash(null);
            advanceRandomPrompt(false);
          }, 580);
        }
      } else {
        audioEngine.playMissCue();
        const clickedNoteLabel = midiToNoteName(midi, activePrompt.preferFlats);
        setTapFlash({
          stringIndex,
          fret,
          kind: "wrong",
          label: clickedNoteLabel,
        });
        setFeedbackText(
          buildSpatialMissFeedback({
            clickedStringIndex: stringIndex,
            clickedFret: fret,
            tuning,
            target: activePrompt,
          }),
        );
        setFeedbackTone("wrong");
        recordAttempt(activePrompt, false);

        clearEphemeralTimers();
        flashTimerRef.current = window.setTimeout(() => {
          setTapFlash(null);
        }, 750);
      }
    },
    [
      audioEngine,
      settings.mode,
      settings.includeFlats,
      activePrompt,
      clearEphemeralTimers,
      recordAttempt,
      isPlaying,
      advanceRandomPrompt,
      tuning,
    ],
  );

  // --- String Filter Toggles ---
  const handleToggleString = useCallback(
    (stringIndex: number) => {
      const total = tuning.midiNotes.length;
      const disabled = new Set(settings.disabledStringIndices);
      if (disabled.has(stringIndex)) {
        disabled.delete(stringIndex);
      } else {
        // Always keep at least 1 string active
        const currentlyEnabledCount = total - disabled.size;
        if (currentlyEnabledCount <= 1) {
          return;
        }
        disabled.add(stringIndex);
      }
      updateSettings({
        disabledStringIndices: Array.from(disabled).sort((a, b) => a - b),
      });
    },
    [tuning.midiNotes.length, settings.disabledStringIndices, updateSettings],
  );

  const applyStringPreset = useCallback(
    (preset: "all" | "low3" | "high3") => {
      const total = tuning.midiNotes.length;
      if (preset === "all") {
        updateSettings({ disabledStringIndices: [] });
        return;
      }
      const disabled: number[] = [];
      for (let i = 0; i < total; i += 1) {
        if (preset === "low3" && i >= Math.min(3, total)) {
          disabled.push(i);
        } else if (preset === "high3" && i < Math.max(0, total - 3)) {
          disabled.push(i);
        }
      }
      updateSettings({ disabledStringIndices: disabled });
    },
    [tuning.midiNotes.length, updateSettings],
  );

  const handlePeekAnswer = useCallback(() => {
    if (!activePrompt) return;
    setRevealAnswer((prev) => {
      const next = !prev;
      if (next) {
        audioEngine.unlock();
        audioEngine.playGuitarMidi(activePrompt.primaryMidi, 0.85);
        setFeedbackText(
          `${activePrompt.noteLabel} is on fret ${activePrompt.validFrets.join(" / ")}`,
        );
        setFeedbackTone("neutral");
      }
      return next;
    });
  }, [activePrompt, audioEngine]);

  const handleLogSession = useCallback(() => {
    const durationSeconds = sessionStartedAt
      ? Math.max(15, Math.round((Date.now() - sessionStartedAt) / 1000))
      : 60;
    const total = Math.max(1, sessionAttempts);
    const accuracy = Math.round((sessionHits / total) * 100);
    const activePreset = getTuningPresetById(tuning.presetId);
    const tuningLabel = activePreset
      ? activePreset.shortName
      : `${tuning.stringCount}-str Custom`;

    const modeLabel =
      settings.mode === "mic"
        ? "Guitar Mic"
        : settings.mode === "blind"
          ? "Blind Recall"
          : "Guided";

    const record: NoteTrainerSessionRecord = {
      id: `nt_${Date.now().toString(36)}`,
      mode: settings.mode,
      tuningLabel,
      fretRange: settings.fretRange,
      bpm: isPlaying || settings.mode === "guided" ? settings.bpm : null,
      correct: sessionHits,
      total: sessionAttempts > 0 ? sessionAttempts : 1,
      accuracy: sessionAttempts > 0 ? accuracy : 100,
      durationSeconds,
      createdAt: new Date().toISOString(),
    };

    updateNoteState((prev) => ({
      ...prev,
      sessionsCompleted: prev.sessionsCompleted + 1,
      recentSessions: [record, ...prev.recentSessions].slice(0, 30),
    }));

    onLogNoteTrainingSession?.({
      section: `Fretboard Notes · ${modeLabel} (${tuningLabel})`,
      durationSeconds,
      cleanBpm:
        settings.mode === "guided" || isPlaying ? settings.bpm : null,
      note:
        sessionAttempts > 0
          ? `${accuracy}% (${sessionHits}/${sessionAttempts}), Frets ${settings.fretRange}`
          : `Frets ${settings.fretRange} at ${settings.bpm} BPM`,
    });

    setSessionHits(0);
    setSessionAttempts(0);
    setSessionStreak(0);
    setSessionStartedAt(null);
    setSessionLoggedBanner(true);
  }, [
    sessionStartedAt,
    sessionAttempts,
    sessionHits,
    tuning.presetId,
    tuning.stringCount,
    settings.mode,
    settings.fretRange,
    settings.bpm,
    isPlaying,
    updateNoteState,
    onLogNoteTrainingSession,
  ]);

  const handleResetNoteStats = useCallback(() => {
    updateNoteState((prev) => ({
      ...prev,
      byPitchClass: createEmptyByPitchClass(),
      byStringMidi: {},
      byCell: {},
      sessionsCompleted: 0,
      totalHits: 0,
      totalAttempts: 0,
      bestStreak: 0,
      recentSessions: [],
    }));
  }, [updateNoteState]);

  const handleDrillWeakSpots = useCallback(
    (targetMode: "blind" | "mic") => {
      setWeakSpotBias(true);
      updateSettings({ mode: targetMode });
      setSubView("drill");
    },
    [updateSettings],
  );

  // Keyboard shortcuts
  useEffect(() => {
    if (!isActive || disableShortcuts || subView !== "drill") return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isTypingTarget(event.target)
      ) {
        return;
      }

      if (event.code === "Space") {
        event.preventDefault();
        if (settings.mode === "mic") {
          if (pitch.isListening) {
            pitch.stopListening();
          } else {
            void pitch.startListening();
          }
        } else {
          handleTogglePlay();
        }
        return;
      }

      if (event.key === "Escape") {
        stopMetronome();
        pitch.stopListening();
        setIsTuningMenuOpen(false);
        return;
      }

      if (event.key === "ArrowRight") {
        event.preventDefault();
        if (usesRandomPool) {
          advanceRandomPrompt(settings.mode === "guided");
        } else {
          const next = stepOrderedForward(false);
          if (next && settings.referenceToneEnabled) {
            audioEngine.playGuitarMidi(next.primaryMidi, 0.85);
          }
        }
        return;
      }

      if (event.key === "ArrowLeft" && !usesRandomPool) {
        event.preventDefault();
        stepOrderedBackward();
        return;
      }

      if (event.key === "]" && !usesRandomPool) {
        event.preventDefault();
        jumpNoteOffset(1);
        return;
      }

      if (event.key === "[" && !usesRandomPool) {
        event.preventDefault();
        jumpNoteOffset(-1);
        return;
      }

      if (
        event.key.toLowerCase() === "p" &&
        (settings.mode === "blind" || settings.mode === "mic")
      ) {
        event.preventDefault();
        handlePeekAnswer();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isActive,
    disableShortcuts,
    subView,
    settings.mode,
    settings.referenceToneEnabled,
    pitch,
    handleTogglePlay,
    stopMetronome,
    usesRandomPool,
    advanceRandomPrompt,
    stepOrderedForward,
    stepOrderedBackward,
    jumpNoteOffset,
    audioEngine,
    handlePeekAnswer,
  ]);

  const activeTuningPreset = getTuningPresetById(tuning.presetId);
  const tuningSummary = activeTuningPreset
    ? activeTuningPreset.shortName
    : `${tuning.stringCount}-str Custom`;
  const tuningOpenNotes = tuning.midiNotes
    .map((m) => midiToNoteName(m, false))
    .join(" ");

  const targetStringNum = activePrompt
    ? getGuitarStringNumber(activePrompt.stringIndex, tuning.midiNotes.length)
    : null;
  const targetStringNoteWithOct = activePrompt
    ? midiToNoteWithOctave(activePrompt.stringOpenMidi, false)
    : null;

  const sessionAccuracy =
    sessionAttempts > 0 ? Math.round((sessionHits / sessionAttempts) * 100) : null;

  // Quick tuning switcher presets (most popular 6/7/8-string tunings)
  const quickTuningPresets = useMemo(
    () =>
      TUNING_PRESETS.filter((p) =>
        [
          "7-drop-a",
          "7-standard-b",
          "7-drop-g",
          "6-standard-e",
          "6-drop-d",
          "6-eb-standard",
          "6-d-standard",
          "6-drop-c",
          "8-standard-f-sharp",
          "8-drop-e",
        ].includes(p.id),
      ),
    [],
  );

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      {/* Top Bar: Title + Active Tuning Quick Switcher + Drill/Mastery Sub-Nav */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            aria-hidden="true"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-sky-300 shadow-inner"
          >
            <Guitar className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold tracking-[0.12em] bg-gradient-to-r from-sky-300 via-emerald-300 to-amber-300 bg-clip-text text-transparent">
              NOTE TRAINER
            </h1>
            <p className="text-[11px] text-zinc-400 truncate">
              Master every note on your neck — guided, blind recall, or live guitar mic
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Tuning Pill */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsTuningMenuOpen((open) => !open)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900/90 px-3 text-xs font-medium text-zinc-200 hover:border-zinc-700 hover:text-white transition-colors"
              title={`Active tuning: ${tuningOpenNotes} (shared with Play)`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span>{tuningSummary}</span>
              <span className="hidden sm:inline text-[11px] text-zinc-500">
                ({tuningOpenNotes})
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
            </button>

            {isTuningMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setIsTuningMenuOpen(false)}
                />
                <div className="absolute right-0 top-full z-40 mt-2 w-64 rounded-2xl border border-zinc-800 bg-zinc-900 p-2 shadow-2xl">
                  <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Quick Tuning (Synced with Play)
                  </p>
                  <div className="mt-1 max-h-64 overflow-y-auto space-y-0.5">
                    {quickTuningPresets.map((preset) => {
                      const active = tuning.presetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setScalePlayerState((prev) => ({
                              ...prev,
                              tuning: {
                                ...prev.tuning,
                                stringCount: preset.stringCount,
                                presetId: preset.id,
                                midiNotes: [...preset.midiNotes],
                              },
                            }));
                            // Clear disabled string indices if string count changed
                            if (preset.stringCount !== tuning.stringCount) {
                              updateSettings({ disabledStringIndices: [] });
                            }
                            setIsTuningMenuOpen(false);
                          }}
                          className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors ${
                            active
                              ? "bg-emerald-500/15 text-emerald-200"
                              : "text-zinc-300 hover:bg-zinc-800"
                          }`}
                        >
                          <div>
                            <p className="font-semibold">{preset.shortName}</p>
                            <p className="text-[10px] text-zinc-500">
                              {preset.description}
                            </p>
                          </div>
                          {active && <Check className="h-3.5 w-3.5 text-emerald-300" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Drill / 60s Hunt / Mastery Sub-Nav */}
          <nav
            aria-label="Note trainer sections"
            className="inline-flex items-center gap-1 rounded-full border border-zinc-800 bg-zinc-900/90 p-1"
          >
            <button
              id="note-trainer-subtab-drill"
              type="button"
              onClick={() => {
                setSubView("drill");
                trackFeatureUse("train.note_drill");
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors touch-manipulation ${
                subView === "drill"
                  ? "bg-zinc-800 text-zinc-100 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Target className="h-3.5 w-3.5" />
              <span>Drill</span>
            </button>
            <button
              id="note-trainer-subtab-hunt"
              type="button"
              onClick={() => {
                setSubView("hunt");
                trackFeatureUse("train.note_hunt");
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors touch-manipulation ${
                subView === "hunt"
                  ? "bg-amber-400/20 text-amber-200 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Timer className="h-3.5 w-3.5" />
              <span>60s Hunt</span>
            </button>
            <button
              id="note-trainer-subtab-mastery"
              type="button"
              onClick={() => {
                setSubView("mastery");
                trackFeatureUse("train.note_mastery");
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors touch-manipulation ${
                subView === "mastery"
                  ? "bg-zinc-800 text-zinc-100 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span>Mastery</span>
            </button>
          </nav>
        </div>
      </div>

      {subView === "mastery" ? (
        <NoteTrainerMasteryView
          noteTrainerState={noteState}
          tuning={tuning}
          leftHanded={leftHanded}
          showNeckInlays={showNeckInlays}
          onPlayFretMidi={(midi) => {
            audioEngine.unlock();
            audioEngine.playGuitarMidi(midi, 0.9);
          }}
          onDrillWeakSpots={handleDrillWeakSpots}
          onResetStats={handleResetNoteStats}
        />
      ) : subView === "hunt" ? (
        <SixtySecondNoteHuntView
          tuning={tuning}
          leftHanded={leftHanded}
          showNeckInlays={showNeckInlays}
          noteState={noteState}
          audioEngine={audioEngine}
          isActive={isActive && subView === "hunt"}
          initialTargetPc={initialHuntRequest?.targetPc ?? null}
          onAudioActiveChange={setHuntAudioActive}
          onRecordCellOutcome={({ openMidi, pitchClass, isCorrect }) => {
            updateNoteState((prev) =>
              applyNoteOutcomeToState(prev, {
                openMidi,
                pitchClass,
                isCorrect,
              }),
            );
          }}
          onCompleteHunt={({
            hits,
            attempts,
            sweeps,
            durationSeconds,
            targetSummary,
          }) => {
            const accuracy =
              attempts > 0 ? Math.round((hits / attempts) * 100) : 100;
            updateNoteState((prev) => ({
              ...prev,
              sessionsCompleted: prev.sessionsCompleted + 1,
              bestNoteHuntHits: Math.max(prev.bestNoteHuntHits ?? 0, hits),
              bestNoteHuntSweeps: Math.max(
                prev.bestNoteHuntSweeps ?? 0,
                sweeps,
              ),
            }));
            onLogNoteTrainingSession?.({
              section: `60-Second Note Hunt (${tuningSummary})`,
              durationSeconds,
              cleanBpm: null,
              note: `${hits} hits · ${sweeps} sweeps · ${accuracy}% (${targetSummary})`,
            });
          }}
        />
      ) : (
        <div className="space-y-3.5">
          {/* Mode Selector (3 Upgrade Levels) */}
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                {
                  id: "guided",
                  title: "Guided",
                  subtitle: "Note Machine metronome",
                  icon: Music,
                  activeClass:
                    "border-sky-400/60 bg-sky-500/15 text-sky-200 shadow-sm",
                },
                {
                  id: "blind",
                  title: "Blind Recall",
                  subtitle: "Tap frets from memory",
                  icon: EyeOff,
                  activeClass:
                    "border-emerald-400/60 bg-emerald-500/15 text-emerald-200 shadow-sm",
                },
                {
                  id: "mic",
                  title: "Guitar Mic",
                  subtitle: "Play on real guitar",
                  icon: Mic,
                  activeClass:
                    "border-violet-400/60 bg-violet-500/15 text-violet-200 shadow-sm",
                },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = settings.mode === item.id;
              return (
                <button
                  key={item.id}
                  id={`note-trainer-mode-${item.id}`}
                  type="button"
                  onClick={() => updateSettings({ mode: item.id })}
                  className={`flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition-all touch-manipulation ${
                    active
                      ? item.activeClass
                      : "border-zinc-800/90 bg-zinc-900/65 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-900"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold leading-tight truncate">
                      {item.title}
                    </p>
                    <p className="hidden sm:block text-[11px] opacity-75 truncate">
                      {item.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Main Machine "Top Screen": Note Pool Controls + Active Prompt / Sequence Timeline */}
          <div className="rounded-3xl border border-zinc-800/90 bg-zinc-950 p-4 sm:p-5 shadow-xl space-y-4">
            {/* Filter & Pool Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-3">
              {/* Left: Sharp / Flat / Shuffle / Randomizer / Weak Spots */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    updateSettings({ includeFlats: !settings.includeFlats })
                  }
                  aria-pressed={settings.includeFlats}
                  title="Include flat notes (B♭, D♭, E♭, G♭, A♭)"
                  className={`inline-flex h-8 items-center gap-1 rounded-xl border px-2.5 text-xs font-semibold transition-colors touch-manipulation ${
                    settings.includeFlats
                      ? "border-amber-400/60 bg-amber-400/15 text-amber-200"
                      : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <span className="text-sm leading-none">♭</span>
                  <span>Flats</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateSettings({ includeSharps: !settings.includeSharps })
                  }
                  aria-pressed={settings.includeSharps}
                  title="Include sharp notes (A♯, C♯, D♯, F♯, G♯)"
                  className={`inline-flex h-8 items-center gap-1 rounded-xl border px-2.5 text-xs font-semibold transition-colors touch-manipulation ${
                    settings.includeSharps
                      ? "border-amber-400/60 bg-amber-400/15 text-amber-200"
                      : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <span className="text-sm leading-none">♯</span>
                  <span>Sharps</span>
                </button>

                {settings.mode === "guided" && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const nextShuffle = !settings.shuffleNotes;
                        updateSettings({ shuffleNotes: nextShuffle });
                        setShuffleSeed((s) => s + 1);
                        setNoteIdx(0);
                        setStringStepIdx(0);
                      }}
                      aria-pressed={settings.shuffleNotes}
                      title="Shuffle the note order"
                      className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors touch-manipulation ${
                        settings.shuffleNotes
                          ? "border-sky-400/60 bg-sky-400/15 text-sky-200"
                          : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      <Shuffle className="h-3.5 w-3.5" />
                      <span>Shuffle</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({
                          randomizerMode: !settings.randomizerMode,
                        })
                      }
                      aria-pressed={settings.randomizerMode}
                      title="Randomizer: jump randomly across notes and enabled strings"
                      className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors touch-manipulation ${
                        settings.randomizerMode
                          ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                          : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      <Dices className="h-3.5 w-3.5" />
                      <span>Randomizer</span>
                    </button>
                  </>
                )}

                {(settings.mode === "blind" || settings.mode === "mic") && (
                  <button
                    type="button"
                    onClick={() => setWeakSpotBias((w) => !w)}
                    aria-pressed={weakSpotBias}
                    title="Focus extra prompts on your lowest-accuracy strings & notes"
                    className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors touch-manipulation ${
                      weakSpotBias
                        ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                        : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Weak Spots</span>
                  </button>
                )}
              </div>

              {/* Right: Fret Range + String Quick Filters */}
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <span className="hidden md:inline">Range</span>
                  <select
                    aria-label="Fret range"
                    value={settings.fretRange}
                    onChange={(e) =>
                      updateSettings({
                        fretRange: e.target.value as FretRangePreset,
                      })
                    }
                    className="h-8 rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-200 focus:border-sky-400/60 focus:outline-none"
                  >
                    {FRET_RANGE_SPECS.map((spec) => (
                      <option key={spec.id} value={spec.id}>
                        Frets {spec.shortLabel}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="inline-flex items-center rounded-xl border border-zinc-800 bg-zinc-900 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => applyStringPreset("all")}
                    className={`rounded-lg px-2 py-1 font-medium transition-colors ${
                      settings.disabledStringIndices.length === 0
                        ? "bg-zinc-800 text-zinc-100"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    All Str
                  </button>
                  <button
                    type="button"
                    onClick={() => applyStringPreset("low3")}
                    className="rounded-lg px-2 py-1 font-medium text-zinc-400 hover:text-zinc-200 transition-colors"
                  >
                    Low 3
                  </button>
                  <button
                    type="button"
                    onClick={() => applyStringPreset("high3")}
                    className="rounded-lg px-2 py-1 font-medium text-zinc-400 hover:text-zinc-200 transition-colors"
                  >
                    High 3
                  </button>
                </div>
              </div>
            </div>

            {/* Guided Ordered Note Timeline (Classic Note Machine Screen) */}
            {settings.mode === "guided" && !settings.randomizerMode && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {noteSequence.map((entry, idx) => {
                    const isCurrent = idx === safeNoteIdx;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => {
                          setNoteIdx(idx);
                          setStringStepIdx(0);
                          audioEngine.resetBeatPhase();
                          const first = buildPromptsForNote({
                            note: entry,
                            tuning,
                            enabledStringIndices,
                            fretRange: settings.fretRange,
                          })[0];
                          if (first && settings.referenceToneEnabled) {
                            audioEngine.playGuitarMidi(first.primaryMidi, 0.85);
                          }
                        }}
                        className={`min-w-[2.5rem] rounded-xl border px-2.5 py-1.5 text-sm font-bold transition-all touch-manipulation ${
                          isCurrent
                            ? "border-sky-400/80 bg-sky-500/20 text-white shadow-[0_0_16px_rgba(56,189,248,0.28)] scale-105"
                            : "border-zinc-800/80 bg-zinc-900/70 text-zinc-400 hover:border-zinc-700 hover:text-zinc-100"
                        }`}
                      >
                        {entry.label}
                      </button>
                    );
                  })}
                </div>

                {/* Active String Step + Beat Subdivision Dots */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800/80 bg-zinc-900/60 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-11 min-w-[2.75rem] items-center justify-center rounded-xl border border-sky-400/60 bg-sky-500/15 px-2 text-2xl font-extrabold text-sky-200">
                      {activePrompt?.noteLabel ?? "—"}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-zinc-100">
                        {activePrompt
                          ? `String ${targetStringNum} · ${targetStringNoteWithOct}`
                          : "No valid fret in range"}
                      </p>
                      <p className="text-xs text-zinc-400">
                        {activePrompt
                          ? `Fret ${activePrompt.validFrets.join(" / ")} · String step ${safeStringStepIdx + 1} of ${promptsForCurrentNote.length}`
                          : "Adjust fret range or string filters"}
                      </p>
                    </div>
                  </div>

                  {/* Beat Subdivision Indicator */}
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] uppercase tracking-wider text-zinc-500">
                      Beat
                    </span>
                    <div className="flex items-center gap-1.5">
                      {Array.from({ length: settings.beatsPerItem }).map(
                        (_, beatIdx) => {
                          const isHit = isPlaying && activeBeat === beatIdx;
                          return (
                            <span
                              key={`beat-${beatIdx}`}
                              className={`h-3 w-3 rounded-full transition-all duration-100 ${
                                isHit
                                  ? beatIdx === 0
                                    ? "bg-emerald-400 scale-125 shadow-[0_0_10px_rgba(52,211,153,0.9)]"
                                    : "bg-sky-400 scale-115 shadow-[0_0_8px_rgba(56,189,248,0.8)]"
                                  : beatIdx === 0
                                    ? "bg-zinc-700 ring-1 ring-zinc-600"
                                    : "bg-zinc-800"
                              }`}
                            />
                          );
                        },
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Prompt Hero Screen (Randomizer / Blind Recall / Guitar Mic) */}
            {(settings.randomizerMode ||
              settings.mode === "blind" ||
              settings.mode === "mic") && (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-zinc-800/80 bg-zinc-900/60 p-4">
                <div className="flex items-center gap-4">
                  {/* Giant Target Note Badge */}
                  <div
                    className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 text-3xl font-black tracking-tight transition-colors ${
                      settings.mode === "mic"
                        ? "border-violet-400/70 bg-violet-500/15 text-violet-100"
                        : settings.mode === "blind"
                          ? "border-emerald-400/70 bg-emerald-500/15 text-emerald-100"
                          : "border-sky-400/70 bg-sky-500/15 text-sky-100"
                    }`}
                  >
                    {activePrompt?.noteLabel ?? "—"}
                  </div>

                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base sm:text-lg font-bold text-zinc-100">
                        {activePrompt
                          ? `Find on String ${targetStringNum}`
                          : "No valid target"}
                      </span>
                      {targetStringNoteWithOct && (
                        <span className="rounded-lg border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 text-xs font-bold text-sky-200">
                          {targetStringNoteWithOct} string
                        </span>
                      )}
                      <span className="rounded-lg border border-zinc-700/80 bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-zinc-400">
                        Frets {fretRangeSpec.shortLabel}
                      </span>
                    </div>

                    {/* Dynamic Prompt Subtitle / Feedback */}
                    <p
                      className={`text-xs font-medium ${
                        feedbackTone === "correct"
                          ? "text-emerald-300"
                          : feedbackTone === "wrong"
                            ? "text-rose-300"
                            : "text-zinc-400"
                      }`}
                    >
                      {feedbackText ??
                        (settings.mode === "mic"
                          ? pitch.isListening
                            ? settings.micExactOctave
                              ? `Play ${activePrompt?.noteLabel ?? ""} on String ${targetStringNum} (exact octave ${midiToNoteWithOctave(activePrompt?.primaryMidi ?? 40, activePrompt?.preferFlats ?? false)})`
                              : `Play any ${activePrompt?.noteLabel ?? ""} on your guitar`
                            : "Start the mic and play the prompted note on your guitar"
                          : settings.mode === "blind"
                            ? `Tap the matching fret on String ${targetStringNum} (${targetStringNoteWithOct ?? ""})`
                            : `Randomizer ON · Fret ${activePrompt?.validFrets.join(" / ") ?? "—"}`)}
                    </p>
                  </div>
                </div>

                {/* Right Controls for Blind / Mic / Randomizer */}
                <div className="flex flex-wrap items-center gap-2">
                  {/* Beat dots when metronome active in Guided Randomizer or Blind Timed */}
                  {isPlaying && settings.mode !== "mic" && (
                    <div className="flex items-center gap-1.5 mr-1">
                      {Array.from({ length: settings.beatsPerItem }).map(
                        (_, beatIdx) => {
                          const isHit = activeBeat === beatIdx;
                          return (
                            <span
                              key={`rnd-beat-${beatIdx}`}
                              className={`h-2.5 w-2.5 rounded-full transition-all ${
                                isHit
                                  ? beatIdx === settings.beatsPerItem - 1 &&
                                    settings.mode === "blind"
                                    ? "bg-amber-400 scale-125"
                                    : "bg-emerald-400 scale-125"
                                  : "bg-zinc-800"
                              }`}
                            />
                          );
                        },
                      )}
                    </div>
                  )}

                  {settings.mode === "mic" && (
                    <button
                      id="btn-note-trainer-mic"
                      type="button"
                      onClick={() => {
                        audioEngine.unlock();
                        if (pitch.isListening) {
                          pitch.stopListening();
                        } else {
                          void pitch.startListening();
                        }
                      }}
                      className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-bold transition-all touch-manipulation ${
                        pitch.isListening
                          ? "border border-rose-400/60 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30"
                          : "border border-violet-400/60 bg-violet-500/25 text-violet-100 hover:bg-violet-500/35 shadow-[0_0_16px_rgba(139,92,246,0.25)]"
                      }`}
                    >
                      {pitch.isListening ? (
                        <>
                          <MicOff className="h-4 w-4" />
                          <span>Stop Mic</span>
                        </>
                      ) : (
                        <>
                          <Mic className="h-4 w-4" />
                          <span>Start Guitar Mic</span>
                        </>
                      )}
                    </button>
                  )}

                  {(settings.mode === "blind" || settings.mode === "mic") && (
                    <>
                      <button
                        type="button"
                        onClick={handlePeekAnswer}
                        title="Reveal target fret (shortcut: P)"
                        className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors touch-manipulation ${
                          revealAnswer
                            ? "border-amber-400/60 bg-amber-400/15 text-amber-200"
                            : "border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-600 hover:text-white"
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>{revealAnswer ? "Hide" : "Peek"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => advanceRandomPrompt(false)}
                        title="Next prompt (shortcut: →)"
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:border-zinc-600 hover:text-white transition-colors touch-manipulation"
                      >
                        <SkipForward className="h-3.5 w-3.5" />
                        <span>Next</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Live Guitar Mic Tuner & Options Bar */}
            {settings.mode === "mic" && (
              <div className="space-y-2.5">
                {pitch.error && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                    {pitch.error}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800/80 bg-zinc-900/50 px-3.5 py-2.5">
                  {/* Live Pitch Readout + Hold-to-Lock Ring */}
                  <div className="flex items-center gap-3">
                    <div className="relative inline-flex h-10 w-10 items-center justify-center">
                      <svg className="h-10 w-10 -rotate-90" viewBox="0 0 40 40">
                        <circle
                          cx="20"
                          cy="20"
                          r="16"
                          fill="none"
                          stroke="#27272a"
                          strokeWidth="3.5"
                        />
                        <circle
                          cx="20"
                          cy="20"
                          r="16"
                          fill="none"
                          stroke={
                            pitch.reading.isTargetMatch ? "#34d399" : "#a78bfa"
                          }
                          strokeWidth="3.5"
                          strokeLinecap="round"
                          strokeDasharray={2 * Math.PI * 16}
                          strokeDashoffset={
                            2 * Math.PI * 16 * (1 - micHoldProgress)
                          }
                        />
                      </svg>
                      <span
                        className={`absolute text-[11px] font-bold tabular-nums ${
                          pitch.reading.isTargetMatch
                            ? "text-emerald-300"
                            : "text-zinc-300"
                        }`}
                      >
                        {pitch.reading.detectedNoteName ?? "—"}
                      </span>
                    </div>

                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-zinc-200 tabular-nums">
                          {pitch.isListening
                            ? pitch.reading.detectedNoteWithOctave
                              ? `Heard ${pitch.reading.detectedNoteWithOctave} (${pitch.reading.detectedHz} Hz)`
                              : "Listening for guitar…"
                            : "Mic standby"}
                        </span>
                        {pitch.reading.centsFromNearestNote !== null && (
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                              Math.abs(pitch.reading.centsFromNearestNote) <= 15
                                ? "bg-emerald-500/15 text-emerald-300"
                                : "bg-amber-500/15 text-amber-300"
                            }`}
                          >
                            {pitch.reading.centsFromNearestNote >= 0 ? "+" : ""}
                            {pitch.reading.centsFromNearestNote}¢
                          </span>
                        )}
                      </div>

                      {/* Signal input meter */}
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-28 overflow-hidden rounded-full bg-zinc-800">
                          <div
                            className={`h-full rounded-full transition-all duration-75 ${
                              pitch.reading.isTargetMatch
                                ? "bg-emerald-400"
                                : "bg-violet-400"
                            }`}
                            style={{
                              width: `${Math.round(pitch.reading.rmsLevel * 100)}%`,
                            }}
                          />
                        </div>
                        <span className="text-[10px] text-zinc-500">
                          41–1400 Hz (7/8-str ready)
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Mic Verification Options */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({
                          micExactOctave: !settings.micExactOctave,
                        })
                      }
                      aria-pressed={settings.micExactOctave}
                      title="Require exact octave matching the target string & fret"
                      className={`rounded-lg border px-2.5 py-1 font-medium transition-colors ${
                        settings.micExactOctave
                          ? "border-violet-400/50 bg-violet-500/15 text-violet-200"
                          : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      Exact Octave {settings.micExactOctave ? "ON" : "OFF"}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({
                          micShowDetectedOnNeck: !settings.micShowDetectedOnNeck,
                        })
                      }
                      aria-pressed={settings.micShowDetectedOnNeck}
                      title="Glow the fret you are currently playing on the fretboard"
                      className={`rounded-lg border px-2.5 py-1 font-medium transition-colors ${
                        settings.micShowDetectedOnNeck
                          ? "border-sky-400/50 bg-sky-500/15 text-sky-200"
                          : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      Show Played Fret
                    </button>

                    <select
                      aria-label="Pitch tolerance"
                      value={settings.micToleranceCents}
                      onChange={(e) =>
                        updateSettings({
                          micToleranceCents: Number(e.target.value),
                        })
                      }
                      className="rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] font-medium text-zinc-300"
                    >
                      <option value={25}>±25¢ strict</option>
                      <option value={35}>±35¢ balanced</option>
                      <option value={45}>±45¢ relaxed</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* Session Stats + Log to Practice Strip (Blind & Mic Modes) */}
            {(settings.mode === "blind" || settings.mode === "mic") && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-3 text-zinc-400 tabular-nums">
                  <span>
                    Session:{" "}
                    <strong className="text-zinc-100">
                      {sessionHits}/{sessionAttempts}
                    </strong>
                    {sessionAccuracy !== null && (
                      <span className="ml-1 text-emerald-300">
                        ({sessionAccuracy}%)
                      </span>
                    )}
                  </span>
                  <span>
                    Streak:{" "}
                    <strong className="text-amber-300">{sessionStreak}</strong>
                  </span>
                  {lastResponseMs !== null && (
                    <span>
                      Last:{" "}
                      <strong className="text-sky-300">
                        {(lastResponseMs / 1000).toFixed(1)}s
                      </strong>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {sessionLoggedBanner && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-300">
                      <Check className="h-3.5 w-3.5" />
                      Logged to Practice
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={sessionAttempts === 0}
                    onClick={handleLogSession}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
                      sessionAttempts > 0
                        ? "border-amber-400/40 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20"
                        : "cursor-not-allowed border-zinc-800/70 bg-zinc-900/40 text-zinc-600"
                    }`}
                  >
                    <BookMarked className="h-3.5 w-3.5" />
                    <span>Save &amp; Log Sprint</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Interactive Fretboard */}
          <NoteTrainerFretboard
            tuning={tuning}
            leftHanded={leftHanded}
            showNeckInlays={showNeckInlays}
            fretCount={fretRangeSpec.displayFretCount}
            minFret={fretRangeSpec.minFret}
            maxFret={fretRangeSpec.maxFret}
            variant="drill"
            mode={settings.mode}
            enabledStringIndices={enabledStringIndices}
            activePrompt={activePrompt}
            revealAnswer={revealAnswer}
            tapFlash={tapFlash}
            detectedMidi={pitch.reading.detectedMidi}
            detectedPc={pitch.reading.detectedPc}
            showDetectedOnNeck={settings.micShowDetectedOnNeck}
            preferFlats={activePrompt?.preferFlats ?? settings.includeFlats}
            onToggleString={handleToggleString}
            onFretClick={handleFretClick}
          />

          {/* Transport & Metronome Bar (Guided & Blind Timed Modes) */}
          {settings.mode !== "mic" && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800/90 bg-zinc-900/75 px-4 py-3">
              {/* BPM Slider + Quick Nudge */}
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Decrease BPM by 5"
                    onClick={() =>
                      updateSettings({ bpm: Math.max(20, settings.bpm - 5) })
                    }
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-white touch-manipulation"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[4.5rem] text-center text-xs font-bold tabular-nums text-zinc-100">
                    {settings.bpm} BPM
                  </span>
                  <button
                    type="button"
                    aria-label="Increase BPM by 5"
                    onClick={() =>
                      updateSettings({ bpm: Math.min(300, settings.bpm + 5) })
                    }
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-white touch-manipulation"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <input
                  type="range"
                  aria-label="Tempo BPM"
                  min={20}
                  max={300}
                  step={1}
                  value={settings.bpm}
                  onChange={(e) =>
                    updateSettings({ bpm: Number(e.target.value) })
                  }
                  className="w-28 sm:w-36 accent-sky-400"
                />

                {/* Beats per item */}
                <div className="inline-flex items-center rounded-xl border border-zinc-800 bg-zinc-950 p-0.5 text-[11px]">
                  {([2, 4, 8] as BeatsPerItem[]).map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => updateSettings({ beatsPerItem: b })}
                      className={`rounded-lg px-2 py-1 font-semibold tabular-nums transition-colors ${
                        settings.beatsPerItem === b
                          ? "bg-zinc-800 text-sky-200"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {b}b
                    </button>
                  ))}
                </div>
              </div>

              {/* Transport Buttons */}
              <div className="flex flex-wrap items-center gap-1.5">
                {settings.mode === "guided" && !settings.randomizerMode && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({
                          loopCurrentNote: !settings.loopCurrentNote,
                        })
                      }
                      aria-pressed={settings.loopCurrentNote}
                      title="Loop current note across strings"
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors touch-manipulation ${
                        settings.loopCurrentNote
                          ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                          : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      <Repeat1 className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({ loopSequence: !settings.loopSequence })
                      }
                      aria-pressed={settings.loopSequence}
                      title="Loop full note sequence"
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors touch-manipulation ${
                        settings.loopSequence
                          ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                          : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      <Repeat className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => jumpNoteOffset(-1)}
                      title="Previous note ([)"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-white touch-manipulation"
                    >
                      <ChevronsLeft className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={stepOrderedBackward}
                      title="Previous string (←)"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-white touch-manipulation"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                  </>
                )}

                <button
                  id="btn-note-trainer-play"
                  type="button"
                  onClick={handleTogglePlay}
                  title={
                    settings.mode === "blind"
                      ? "Toggle timed metronome auto-reveal (Space)"
                      : "Play / Pause metronome (Space)"
                  }
                  className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-bold transition-all touch-manipulation ${
                    isPlaying
                      ? "bg-amber-400 text-zinc-950 hover:bg-amber-300"
                      : "bg-emerald-400 text-zinc-950 hover:bg-emerald-300"
                  }`}
                >
                  {isPlaying ? (
                    <>
                      <Pause className="h-4 w-4 fill-current" />
                      <span>
                        {settings.mode === "blind" ? "Stop Timer" : "Pause"}
                      </span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 fill-current" />
                      <span>
                        {settings.mode === "blind" ? "Timed Pace" : "Play"}
                      </span>
                    </>
                  )}
                </button>

                {isPlaying && (
                  <button
                    type="button"
                    onClick={stopMetronome}
                    title="Stop (Esc)"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-rose-500/40 hover:text-rose-300 touch-manipulation"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                  </button>
                )}

                {settings.mode === "guided" && !settings.randomizerMode && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const next = stepOrderedForward(false);
                        if (next && settings.referenceToneEnabled) {
                          audioEngine.playGuitarMidi(next.primaryMidi, 0.85);
                        }
                      }}
                      title="Next string (→)"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-white touch-manipulation"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => jumpNoteOffset(1)}
                      title="Next note (])"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-white touch-manipulation"
                    >
                      <ChevronsRight className="h-4 w-4" />
                    </button>
                  </>
                )}

                {settings.mode === "guided" && settings.randomizerMode && (
                  <button
                    type="button"
                    onClick={() => advanceRandomPrompt(true)}
                    title="Next random target (→)"
                    className="inline-flex h-9 items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 hover:border-zinc-700 hover:text-white touch-manipulation"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                    <span>Next</span>
                  </button>
                )}
              </div>

              {/* Audio Feedback Toggles */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    updateSettings({ clickEnabled: !settings.clickEnabled })
                  }
                  aria-pressed={settings.clickEnabled}
                  title="Toggle metronome click sound"
                  className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors touch-manipulation ${
                    settings.clickEnabled
                      ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                      : "border-zinc-800 bg-zinc-950 text-zinc-500 hover:text-zinc-300"
                  }`}
                >
                  {settings.clickEnabled ? (
                    <Volume2 className="h-3.5 w-3.5" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" />
                  )}
                  <span>Click</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateSettings({
                      referenceToneEnabled: !settings.referenceToneEnabled,
                    })
                  }
                  aria-pressed={settings.referenceToneEnabled}
                  title="Play plucked guitar reference pitch on each new target"
                  className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors touch-manipulation ${
                    settings.referenceToneEnabled
                      ? "border-sky-400/50 bg-sky-500/15 text-sky-200"
                      : "border-zinc-800 bg-zinc-950 text-zinc-500 hover:text-zinc-300"
                  }`}
                >
                  <Music className="h-3.5 w-3.5" />
                  <span>Ref Tone</span>
                </button>
              </div>
            </div>
          )}

          {/* Subtle Helper Footnote */}
          <p className="text-center text-[11px] text-zinc-500">
            Tip: Click string labels on the left nut to isolate specific strings ·
            Shortcuts: <kbd className="rounded bg-zinc-900 border border-zinc-800 px-1 py-0.5 text-[10px] text-zinc-300">Space</kbd> play/mic ·{" "}
            <kbd className="rounded bg-zinc-900 border border-zinc-800 px-1 py-0.5 text-[10px] text-zinc-300">←/→</kbd> step ·{" "}
            <kbd className="rounded bg-zinc-900 border border-zinc-800 px-1 py-0.5 text-[10px] text-zinc-300">P</kbd> peek
          </p>
        </div>
      )}
    </div>
  );
}
