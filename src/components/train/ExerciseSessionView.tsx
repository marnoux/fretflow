import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  Check,
  ChevronDown,
  Dices,
  Guitar,
  Headphones,
  HelpCircle,
  Mic,
  MicOff,
  Pause,
  Play,
  Radio,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Volume2,
  X,
} from "lucide-react";
import type { PitchClass } from "../../types/scalePlayer";
import type {
  EarTrainerMode,
  EarTrainerPreset,
  EarTrainerSettings,
  MasteryFlames,
  ScaleDegreeSemitone,
  TrainingSessionRecord,
} from "../../types/earTrainer";
import { EarTrainerAudioEngine } from "../../utils/earTrainerAudio";
import { PATH_PRESETS } from "../../utils/earTrainerPresets";
import {
  METAL_BUCKET_BY_ID,
  getMetalIntervalBySemitone,
} from "../../utils/metalEarBuckets";
import {
  EAR_TRAINER_KEYS,
  KEYBOARD_TO_DEGREE,
  SCALE_DEGREES_BY_SEMITONE,
  computeFlamesForSession,
  generateMelodyPrompt,
  getKeyMeta,
  getNoteNameForDegree,
  pickNextDegreePrompt,
  pickRandomKey,
  type GeneratedPromptNote,
} from "../../utils/earTrainerTheory";
import { useVoicePitchDetector } from "../../hooks/useVoicePitchDetector";
import {
  prefetchVoiceClips,
  speakVoiceClip,
  speakVoiceClips,
  stopVoiceCoach,
  unlockVoiceCoach,
  type VoiceClipId,
} from "../../utils/voiceCoach";
import {
  SonofieldCircle,
  type CircleNodeFeedback,
} from "./SonofieldCircle";
import { DegreePill } from "./DegreePill";
import { FlameBadge } from "./FlameBadge";

const MODE_LABELS: Record<EarTrainerMode, string> = {
  degrees: "Degrees",
  melodies: "Melodies",
  voice: "Voice",
  pocket: "Pocket Mode",
  freeplay: "Free Play",
  "metal-sandbox": "Open-A Sandbox",
};

interface SessionDegreeSummary {
  attempts: number;
  correct: number;
}

interface CompletedSummary {
  mode: Exclude<EarTrainerMode, "freeplay" | "metal-sandbox">;
  presetId: string;
  presetName: string;
  correct: number;
  total: number;
  accuracy: number;
  durationSeconds: number;
  flamesEarned: MasteryFlames;
  byDegree: Partial<Record<ScaleDegreeSemitone, SessionDegreeSummary>>;
}

export interface ExerciseSessionViewProps {
  mode: Exclude<EarTrainerMode, "metal-sandbox">;
  preset: EarTrainerPreset;
  settings: EarTrainerSettings;
  audioEngine: EarTrainerAudioEngine;
  isActive: boolean;
  disableShortcuts: boolean;
  onUpdateSettings: (patch: Partial<EarTrainerSettings>) => void;
  onOpenPresetPicker: () => void;
  onOpenSettings: () => void;
  onSelectPreset: (presetId: string) => void;
  onRecordDegreeOutcome: (
    mode: "degrees" | "melodies" | "voice",
    semitone: ScaleDegreeSemitone,
    isCorrect: boolean,
  ) => void;
  onCompleteSession: (record: TrainingSessionRecord) => void;
  onPocketPromptHeard: () => void;
  onLogToPractice?: (payload: {
    section: string;
    durationSeconds: number;
    note?: string;
  }) => void;
  onAudioRunningChange: (running: boolean) => void;
  onExit: () => void;
}

const EAR_TRAINER_VOICE_CLIPS: readonly VoiceClipId[] = [
  ...Array.from({ length: 12 }, (_, pc) => `ear-key-${pc}` as VoiceClipId),
  ...Array.from({ length: 12 }, (_, deg) => `ear-deg-${deg}` as VoiceClipId),
];

export function ExerciseSessionView({
  mode,
  preset,
  settings,
  audioEngine,
  isActive,
  disableShortcuts,
  onUpdateSettings,
  onOpenPresetPicker,
  onOpenSettings,
  onSelectPreset,
  onRecordDegreeOutcome,
  onCompleteSession,
  onPocketPromptHeard,
  onLogToPractice,
  onAudioRunningChange,
  onExit,
}: ExerciseSessionViewProps) {
  // Active tonic key (can differ from settings.fixedRootPc when keyMode === "random")
  const [activeRootPc, setActiveRootPc] = useState<PitchClass>(() =>
    settings.keyMode === "random" ? pickRandomKey() : settings.fixedRootPc,
  );
  const [isKeyMenuOpen, setIsKeyMenuOpen] = useState(false);
  const [isQuickHelpOpen, setIsQuickHelpOpen] = useState(false);

  // Sync fixed key changes
  useEffect(() => {
    if (settings.keyMode === "fixed") {
      setActiveRootPc(settings.fixedRootPc);
    }
  }, [settings.fixedRootPc, settings.keyMode]);

  // Drone synchronization while exercise screen is active
  useEffect(() => {
    if (!isActive) {
      audioEngine.stopDrone(0.15);
      audioEngine.stopActiveNotes();
      return;
    }
    if (settings.droneEnabled) {
      audioEngine.startDrone(activeRootPc, settings.droneMode, settings.tuning);
    } else {
      audioEngine.stopDrone(0.22);
    }
  }, [
    activeRootPc,
    audioEngine,
    isActive,
    settings.droneEnabled,
    settings.droneMode,
    settings.tuning,
  ]);

  // Cleanup drone/audio/speech on unmount
  useEffect(() => {
    return () => {
      audioEngine.stopDrone(0.15);
      audioEngine.stopActiveNotes();
      stopVoiceCoach();
    };
  }, [audioEngine]);

  // Shared transient visuals
  const [highlightedDegree, setHighlightedDegree] =
    useState<ScaleDegreeSemitone | null>(null);
  const [resolvingDegree, setResolvingDegree] =
    useState<ScaleDegreeSemitone | null>(null);

  // Session progress (Degrees, Melodies, Voice)
  const [questionIndex, setQuestionIndex] = useState(0); // 0-based
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [sessionByDegree, setSessionByDegree] = useState<
    Partial<Record<ScaleDegreeSemitone, SessionDegreeSummary>>
  >({});
  const [completedSummary, setCompletedSummary] =
    useState<CompletedSummary | null>(null);
  const [loggedToPractice, setLoggedToPractice] = useState(false);
  const sessionStartRef = useRef<number>(Date.now());

  // --- DEGREES MODE STATE ---
  const [degreePrompt, setDegreePrompt] = useState<GeneratedPromptNote | null>(
    null,
  );
  const [degreeGuess, setDegreeGuess] = useState<ScaleDegreeSemitone | null>(
    null,
  );
  const lastDegreeRef = useRef<ScaleDegreeSemitone | null>(null);

  // --- MELODIES MODE STATE ---
  const [melodyPrompt, setMelodyPrompt] = useState<GeneratedPromptNote[]>([]);
  const [melodyInput, setMelodyInput] = useState<ScaleDegreeSemitone[]>([]);
  const [melodyEvaluated, setMelodyEvaluated] = useState(false);
  const [playingRowInfo, setPlayingRowInfo] = useState<{
    row: "target" | "user";
    stepIdx: number;
  } | null>(null);

  // --- VOICE MODE STATE ---
  const [voiceTarget, setVoiceTarget] = useState<ScaleDegreeSemitone | null>(
    null,
  );
  const [voiceHoldProgress, setVoiceHoldProgress] = useState(0);
  const [voiceLocked, setVoiceLocked] = useState(false);
  const voiceHoldMsRef = useRef(0);
  const lastVoiceTickRef = useRef<number>(0);

  // --- POCKET MODE STATE ---
  const [isPocketRunning, setIsPocketRunning] = useState(false);
  const [pocketPhase, setPocketPhase] = useState<
    "idle" | "playing" | "thinking" | "revealed"
  >("idle");
  const [pocketCurrentNotes, setPocketCurrentNotes] = useState<
    GeneratedPromptNote[]
  >([]);
  const [pocketProgress, setPocketProgress] = useState(0);
  const pocketCountInKeyRef = useRef(0);
  const pocketRunningRef = useRef(false);
  const pocketTimersRef = useRef<Set<number>>(new Set());
  const pocketRafRef = useRef<number | null>(null);

  // --- FREE PLAY STATE ---
  const [freePlayOctave, setFreePlayOctave] = useState<-1 | 0 | 1>(0);
  const [lastFreeDegree, setLastFreeDegree] =
    useState<ScaleDegreeSemitone | null>(0);

  // Generic timers cleanup ref
  const autoAdvanceTimerRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const clearAutoTimers = useCallback(() => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }
  }, []);

  const flashHighlight = useCallback(
    (semitone: ScaleDegreeSemitone, durationMs = 620) => {
      setHighlightedDegree(semitone);
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedDegree(null);
      }, durationMs);
    },
    [],
  );

  const effectiveTargetCount =
    mode === "freeplay" || mode === "pocket" ? 0 : settings.questionCount;

  const activeKeyMeta = getKeyMeta(activeRootPc);

  // Helper to play a degree using current settings
  const playSingleDegree = useCallback(
    (
      semitone: ScaleDegreeSemitone,
      octaveOffset = 0,
      rootOverride?: PitchClass,
      duration = 1.45,
    ) => {
      audioEngine.playDegree(rootOverride ?? activeRootPc, semitone, {
        octaveOffset,
        instrument: settings.instrument,
        tuning: settings.tuning,
        duration,
        stopPrevious: true,
      });
    },
    [activeRootPc, audioEngine, settings.instrument, settings.tuning],
  );

  const handleResolveToTonic = useCallback(
    (semitone: ScaleDegreeSemitone, octaveOffset = 0) => {
      audioEngine.playResolution(activeRootPc, semitone, {
        octaveOffset,
        instrument: settings.instrument,
        tuning: settings.tuning,
        onStep: (deg) => {
          setResolvingDegree(deg);
          setHighlightedDegree(deg);
        },
        onComplete: () => {
          setResolvingDegree(null);
          setHighlightedDegree(null);
        },
      });
    },
    [activeRootPc, audioEngine, settings.instrument, settings.tuning],
  );

  // --- START / NEXT QUESTION GENERATORS ---

  const triggerDegreeQuestion = useCallback(
    (rootPcToUse: PitchClass) => {
      clearAutoTimers();
      const next = pickNextDegreePrompt(
        preset.degrees,
        lastDegreeRef.current,
        settings.octaveSpan,
      );
      lastDegreeRef.current = next.semitone;
      setDegreePrompt(next);
      setDegreeGuess(null);
      setHighlightedDegree(null);
      setResolvingDegree(null);

      // Brief delay so drone settles nicely before first note
      const t = window.setTimeout(() => {
        audioEngine.playDegree(rootPcToUse, next.semitone, {
          octaveOffset: next.octaveOffset,
          instrument: settings.instrument,
          tuning: settings.tuning,
          duration: 1.55,
          stopPrevious: true,
        });
      }, 140);
      autoAdvanceTimerRef.current = t;
    },
    [
      audioEngine,
      clearAutoTimers,
      preset.degrees,
      settings.instrument,
      settings.octaveSpan,
      settings.tuning,
    ],
  );

  const playMelodySequence = useCallback(
    (
      notes: readonly GeneratedPromptNote[],
      row: "target" | "user",
      rootPcToUse?: PitchClass,
      revealOnCircle = false,
    ) => {
      audioEngine.playMelody(rootPcToUse ?? activeRootPc, notes, {
        instrument: settings.instrument,
        tuning: settings.tuning,
        tempoBpm: settings.melodyTempoBpm,
        stopPrevious: true,
        onStep: (idx) => {
          setPlayingRowInfo({ row, stepIdx: idx });
          if (revealOnCircle && notes[idx]) {
            setHighlightedDegree(notes[idx].semitone);
          }
        },
        onComplete: () => {
          setPlayingRowInfo(null);
          if (revealOnCircle) {
            setHighlightedDegree(null);
          }
        },
      });
    },
    [
      activeRootPc,
      audioEngine,
      settings.instrument,
      settings.melodyTempoBpm,
      settings.tuning,
    ],
  );

  const triggerMelodyQuestion = useCallback(
    (rootPcToUse: PitchClass) => {
      clearAutoTimers();
      const notes = generateMelodyPrompt(
        preset.degrees,
        settings.melodyLength,
        settings.octaveSpan,
      );
      setMelodyPrompt(notes);
      setMelodyInput([]);
      setMelodyEvaluated(false);
      setPlayingRowInfo(null);
      setHighlightedDegree(null);

      const t = window.setTimeout(() => {
        playMelodySequence(notes, "target", rootPcToUse, false);
      }, 180);
      autoAdvanceTimerRef.current = t;
    },
    [
      clearAutoTimers,
      playMelodySequence,
      preset.degrees,
      settings.melodyLength,
      settings.octaveSpan,
    ],
  );

  const triggerVoiceQuestion = useCallback(() => {
    clearAutoTimers();
    const next = pickNextDegreePrompt(
      preset.degrees,
      lastDegreeRef.current,
      1,
    );
    lastDegreeRef.current = next.semitone;
    setVoiceTarget(next.semitone);
    setVoiceHoldProgress(0);
    setVoiceLocked(false);
    voiceHoldMsRef.current = 0;
    lastVoiceTickRef.current = 0;
    setHighlightedDegree(next.semitone);
  }, [clearAutoTimers, preset.degrees]);

  const stopPocketLoop = useCallback(() => {
    pocketRunningRef.current = false;
    setIsPocketRunning(false);
    setPocketPhase("idle");
    setPocketProgress(0);
    setHighlightedDegree(null);
    pocketTimersRef.current.forEach((id) => window.clearTimeout(id));
    pocketTimersRef.current.clear();
    if (pocketRafRef.current !== null) {
      window.cancelAnimationFrame(pocketRafRef.current);
      pocketRafRef.current = null;
    }
    audioEngine.stopActiveNotes();
    stopVoiceCoach();
  }, [audioEngine]);

  // Reset and kick off a fresh session when mode or preset changes
  const resetSession = useCallback(
    (overrideRoot?: PitchClass) => {
      clearAutoTimers();
      stopPocketLoop();
      audioEngine.stopActiveNotes();

      const nextRoot =
        overrideRoot ??
        (settings.keyMode === "random"
          ? pickRandomKey(activeRootPc)
          : settings.fixedRootPc);
      setActiveRootPc(nextRoot);

      setQuestionIndex(0);
      setCorrectCount(0);
      setAnsweredCount(0);
      setSessionByDegree({});
      setCompletedSummary(null);
      setLoggedToPractice(false);
      sessionStartRef.current = Date.now();
      lastDegreeRef.current = null;

      if (mode === "degrees") {
        triggerDegreeQuestion(nextRoot);
      } else if (mode === "melodies") {
        triggerMelodyQuestion(nextRoot);
      } else if (mode === "voice") {
        triggerVoiceQuestion();
      } else if (mode === "freeplay") {
        setLastFreeDegree(0);
        setHighlightedDegree(null);
      }
    },
    [
      activeRootPc,
      audioEngine,
      clearAutoTimers,
      mode,
      settings.fixedRootPc,
      settings.keyMode,
      stopPocketLoop,
      triggerDegreeQuestion,
      triggerMelodyQuestion,
      triggerVoiceQuestion,
    ],
  );

  // Initialize exercise whenever mode or preset changes
  const initKey = `${mode}:${preset.id}`;
  const prevInitKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isActive) return;
    if (prevInitKeyRef.current !== initKey) {
      prevInitKeyRef.current = initKey;
      resetSession(
        settings.keyMode === "fixed" ? settings.fixedRootPc : activeRootPc,
      );
    }
  }, [
    activeRootPc,
    initKey,
    isActive,
    resetSession,
    settings.fixedRootPc,
    settings.keyMode,
  ]);

  // Pause pocket loop when switching away from Train tab
  useEffect(() => {
    if (!isActive) {
      stopPocketLoop();
    }
  }, [isActive, stopPocketLoop]);

  // --- SESSION COMPLETION HELPER ---
  const finishSession = useCallback(
    (
      finalCorrect: number,
      finalTotal: number,
      finalByDegree: Partial<Record<ScaleDegreeSemitone, SessionDegreeSummary>>,
    ) => {
      if (mode === "freeplay") return;
      const accuracy =
        finalTotal > 0 ? Math.round((finalCorrect / finalTotal) * 100) : 0;
      const durationSeconds = Math.max(
        5,
        Math.round((Date.now() - sessionStartRef.current) / 1000),
      );
      const flamesEarned = computeFlamesForSession(accuracy, finalTotal);
      const summary: CompletedSummary = {
        mode,
        presetId: preset.id,
        presetName: preset.name,
        correct: finalCorrect,
        total: finalTotal,
        accuracy,
        durationSeconds,
        flamesEarned,
        byDegree: finalByDegree,
      };
      setCompletedSummary(summary);
      onCompleteSession({
        id: `train_${Date.now().toString(36)}`,
        mode,
        presetId: preset.id,
        presetName: preset.name,
        accuracy,
        correct: finalCorrect,
        total: finalTotal,
        durationSeconds,
        flamesEarned,
        createdAt: new Date().toISOString(),
      });
    },
    [mode, onCompleteSession, preset.id, preset.name],
  );

  // --- ADVANCE TO NEXT QUESTION ---
  const advanceToNextQuestion = useCallback(() => {
    clearAutoTimers();
    audioEngine.stopActiveNotes();

    if (
      effectiveTargetCount > 0 &&
      answeredCount >= effectiveTargetCount
    ) {
      finishSession(correctCount, answeredCount, sessionByDegree);
      return;
    }

    const nextIdx = questionIndex + 1;
    setQuestionIndex(nextIdx);

    let rootForNext = activeRootPc;
    if (settings.keyMode === "random" && nextIdx % 5 === 0) {
      rootForNext = pickRandomKey(activeRootPc);
      setActiveRootPc(rootForNext);
    }

    if (mode === "degrees") {
      triggerDegreeQuestion(rootForNext);
    } else if (mode === "melodies") {
      triggerMelodyQuestion(rootForNext);
    } else if (mode === "voice") {
      triggerVoiceQuestion();
    }
  }, [
    activeRootPc,
    answeredCount,
    audioEngine,
    clearAutoTimers,
    correctCount,
    effectiveTargetCount,
    finishSession,
    mode,
    questionIndex,
    sessionByDegree,
    settings.keyMode,
    triggerDegreeQuestion,
    triggerMelodyQuestion,
    triggerVoiceQuestion,
  ]);

  // --- HANDLE DEGREE TAP ON CIRCLE ---
  const handleSelectCircleDegree = useCallback(
    (semitone: ScaleDegreeSemitone) => {
      audioEngine.unlock();

      // FREE PLAY MODE
      if (mode === "freeplay") {
        setLastFreeDegree(semitone);
        flashHighlight(semitone, 750);
        playSingleDegree(semitone, freePlayOctave);
        return;
      }

      // DEGREES MODE
      if (mode === "degrees") {
        if (!degreePrompt) return;
        // If already answered, tapping any active degree auditions it freely over the drone!
        if (degreeGuess !== null) {
          flashHighlight(semitone, 550);
          playSingleDegree(semitone, degreePrompt.octaveOffset);
          return;
        }

        const isCorrect = semitone === degreePrompt.semitone;
        setDegreeGuess(semitone);
        setHighlightedDegree(degreePrompt.semitone);

        // Play feedback tone: if wrong, play user's tapped degree briefly so they feel why it differed
        if (!isCorrect) {
          playSingleDegree(semitone, degreePrompt.octaveOffset, undefined, 0.9);
        }

        const nextAnswered = answeredCount + 1;
        const nextCorrect = correctCount + (isCorrect ? 1 : 0);
        setAnsweredCount(nextAnswered);
        setCorrectCount(nextCorrect);

        const prevRec = sessionByDegree[degreePrompt.semitone] ?? {
          attempts: 0,
          correct: 0,
        };
        const nextByDeg = {
          ...sessionByDegree,
          [degreePrompt.semitone]: {
            attempts: prevRec.attempts + 1,
            correct: prevRec.correct + (isCorrect ? 1 : 0),
          },
        };
        setSessionByDegree(nextByDeg);
        onRecordDegreeOutcome("degrees", degreePrompt.semitone, isCorrect);

        if (isCorrect && settings.autoAdvanceOnCorrect) {
          autoAdvanceTimerRef.current = window.setTimeout(() => {
            if (effectiveTargetCount > 0 && nextAnswered >= effectiveTargetCount) {
              finishSession(nextCorrect, nextAnswered, nextByDeg);
            } else {
              setQuestionIndex((q) => q + 1);
              triggerDegreeQuestion(activeRootPc);
            }
          }, 820);
        }
        return;
      }

      // MELODIES MODE
      if (mode === "melodies") {
        if (melodyPrompt.length === 0) return;
        // If already evaluated, tapping a circle node auditions that degree freely
        if (melodyEvaluated) {
          flashHighlight(semitone, 500);
          playSingleDegree(semitone, 0);
          return;
        }

        if (melodyInput.length >= melodyPrompt.length) return;

        // Play the note user selected for tactile musical feedback
        const slotIdx = melodyInput.length;
        const expectedOctave = melodyPrompt[slotIdx]?.octaveOffset ?? 0;
        playSingleDegree(semitone, expectedOctave, undefined, 0.72);
        flashHighlight(semitone, 360);

        const nextInput = [...melodyInput, semitone];
        setMelodyInput(nextInput);

        if (nextInput.length === melodyPrompt.length) {
          setMelodyEvaluated(true);
          let allMatch = true;
          const nextByDeg = { ...sessionByDegree };

          melodyPrompt.forEach((targetNote, idx) => {
            const matched = nextInput[idx] === targetNote.semitone;
            if (!matched) allMatch = false;
            const prev = nextByDeg[targetNote.semitone] ?? {
              attempts: 0,
              correct: 0,
            };
            nextByDeg[targetNote.semitone] = {
              attempts: prev.attempts + 1,
              correct: prev.correct + (matched ? 1 : 0),
            };
            onRecordDegreeOutcome("melodies", targetNote.semitone, matched);
          });

          const nextAnswered = answeredCount + 1;
          const nextCorrect = correctCount + (allMatch ? 1 : 0);
          setAnsweredCount(nextAnswered);
          setCorrectCount(nextCorrect);
          setSessionByDegree(nextByDeg);

          if (allMatch && settings.autoAdvanceOnCorrect) {
            autoAdvanceTimerRef.current = window.setTimeout(() => {
              if (
                effectiveTargetCount > 0 &&
                nextAnswered >= effectiveTargetCount
              ) {
                finishSession(nextCorrect, nextAnswered, nextByDeg);
              } else {
                setQuestionIndex((q) => q + 1);
                triggerMelodyQuestion(activeRootPc);
              }
            }, 1150);
          }
        }
        return;
      }

      // VOICE MODE — clicking a node auditions it as a helpful vocal pitch reference
      if (mode === "voice") {
        flashHighlight(semitone, 650);
        playSingleDegree(semitone, 0);
      }
    },
    [
      activeRootPc,
      answeredCount,
      audioEngine,
      correctCount,
      degreeGuess,
      degreePrompt,
      effectiveTargetCount,
      finishSession,
      flashHighlight,
      freePlayOctave,
      melodyEvaluated,
      melodyInput,
      melodyPrompt,
      mode,
      onRecordDegreeOutcome,
      playSingleDegree,
      sessionByDegree,
      settings.autoAdvanceOnCorrect,
      triggerDegreeQuestion,
      triggerMelodyQuestion,
    ],
  );

  // --- VOICE MODE PITCH DETECTOR INTEGRATION ---
  const voice = useVoicePitchDetector({
    rootPc: activeRootPc,
    targetDegree: mode === "voice" ? voiceTarget : null,
    tuning: settings.tuning,
  });

  // Report active audio/mic/pocket activity to App for Wake Lock & Practice Time
  useEffect(() => {
    onAudioRunningChange(
      isActive &&
        (settings.droneEnabled || isPocketRunning || voice.isListening),
    );
  }, [
    isActive,
    isPocketRunning,
    onAudioRunningChange,
    settings.droneEnabled,
    voice.isListening,
  ]);

  // Stop mic when leaving voice mode or Train view
  useEffect(() => {
    if (!isActive || mode !== "voice") {
      voice.stopListening();
    }
  }, [isActive, mode, voice.stopListening]);

  // Evaluate vocal hold accuracy smoothly
  useEffect(() => {
    if (
      mode !== "voice" ||
      !voice.isListening ||
      voiceTarget === null ||
      voiceLocked ||
      completedSummary !== null
    ) {
      return;
    }

    const now = performance.now();
    const dt =
      lastVoiceTickRef.current > 0
        ? Math.min(120, now - lastVoiceTickRef.current)
        : 40;
    lastVoiceTickRef.current = now;

    const cents = voice.reading.centsFromTarget;
    const isInTune =
      cents !== null && Math.abs(cents) <= settings.voiceToleranceCents;

    const requiredHoldMs = 620;
    if (isInTune) {
      voiceHoldMsRef.current = Math.min(
        requiredHoldMs,
        voiceHoldMsRef.current + dt,
      );
    } else {
      voiceHoldMsRef.current = Math.max(0, voiceHoldMsRef.current - dt * 1.4);
    }

    const progress = voiceHoldMsRef.current / requiredHoldMs;
    setVoiceHoldProgress(progress);

    if (voiceHoldMsRef.current >= requiredHoldMs) {
      setVoiceLocked(true);
      const nextAnswered = answeredCount + 1;
      const nextCorrect = correctCount + 1;
      const prevRec = sessionByDegree[voiceTarget] ?? {
        attempts: 0,
        correct: 0,
      };
      const nextByDeg = {
        ...sessionByDegree,
        [voiceTarget]: {
          attempts: prevRec.attempts + 1,
          correct: prevRec.correct + 1,
        },
      };
      setAnsweredCount(nextAnswered);
      setCorrectCount(nextCorrect);
      setSessionByDegree(nextByDeg);
      onRecordDegreeOutcome("voice", voiceTarget, true);

      // Play a gentle confirming reference tone and auto-advance
      playSingleDegree(voiceTarget, 0, undefined, 0.85);
      autoAdvanceTimerRef.current = window.setTimeout(() => {
        if (effectiveTargetCount > 0 && nextAnswered >= effectiveTargetCount) {
          finishSession(nextCorrect, nextAnswered, nextByDeg);
        } else {
          setQuestionIndex((q) => q + 1);
          triggerVoiceQuestion();
        }
      }, 950);
    }
  }, [
    answeredCount,
    completedSummary,
    correctCount,
    effectiveTargetCount,
    finishSession,
    mode,
    onRecordDegreeOutcome,
    playSingleDegree,
    sessionByDegree,
    settings.voiceToleranceCents,
    triggerVoiceQuestion,
    voice.isListening,
    voice.reading,
    voiceLocked,
    voiceTarget,
  ]);

  const handleVoiceSkip = useCallback(() => {
    if (mode !== "voice" || voiceTarget === null || voiceLocked) return;
    const nextAnswered = answeredCount + 1;
    const prevRec = sessionByDegree[voiceTarget] ?? { attempts: 0, correct: 0 };
    const nextByDeg = {
      ...sessionByDegree,
      [voiceTarget]: {
        attempts: prevRec.attempts + 1,
        correct: prevRec.correct,
      },
    };
    setAnsweredCount(nextAnswered);
    setSessionByDegree(nextByDeg);
    onRecordDegreeOutcome("voice", voiceTarget, false);

    if (effectiveTargetCount > 0 && nextAnswered >= effectiveTargetCount) {
      finishSession(correctCount, nextAnswered, nextByDeg);
    } else {
      setQuestionIndex((q) => q + 1);
      triggerVoiceQuestion();
    }
  }, [
    answeredCount,
    correctCount,
    effectiveTargetCount,
    finishSession,
    mode,
    onRecordDegreeOutcome,
    sessionByDegree,
    triggerVoiceQuestion,
    voiceLocked,
    voiceTarget,
  ]);

  // --- POCKET MODE HANDS-FREE ENGINE ---
  const settingsRef = useRef(settings);
  const presetRef = useRef(preset);
  const activeRootRef = useRef(activeRootPc);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    presetRef.current = preset;
  }, [preset]);
  useEffect(() => {
    activeRootRef.current = activeRootPc;
  }, [activeRootPc]);

  const runPocketCycle = useCallback(() => {
    if (!pocketRunningRef.current) return;

    const s = settingsRef.current;
    const p = presetRef.current;
    let currentRoot = activeRootRef.current;

    // Optional key rotation in Pocket Mode
    if (
      s.keyMode === "random" &&
      s.pocketAutoRotateKeyEvery > 0 &&
      pocketCountInKeyRef.current >= s.pocketAutoRotateKeyEvery
    ) {
      currentRoot = pickRandomKey(currentRoot);
      activeRootRef.current = currentRoot;
      setActiveRootPc(currentRoot);
      pocketCountInKeyRef.current = 0;

      if (s.droneEnabled) {
        audioEngine.startDrone(currentRoot, s.droneMode, s.tuning);
      }
      if (s.playCadenceOnKeyChange) {
        audioEngine.playTonicCadence(currentRoot, {
          instrument: s.instrument,
          tuning: s.tuning,
        });
      }
      const keyName = getKeyMeta(currentRoot).label.replace("♭", " flat");
      if (s.pocketSpeakAnswers) {
        speakVoiceClip(`ear-key-${currentRoot}` as VoiceClipId, {
          volume: Math.max(0.35, Math.min(1, s.noteVolume)),
          fallbackText: `Key of ${keyName}`,
        });
      }

      const waitCadence = window.setTimeout(() => {
        pocketTimersRef.current.delete(waitCadence);
        runPocketCycle();
      }, 1900);
      pocketTimersRef.current.add(waitCadence);
      return;
    }

    pocketCountInKeyRef.current += 1;

    // Generate either a single degree or 2..5 note melody
    const notes: GeneratedPromptNote[] =
      s.pocketMelodyLength <= 1
        ? [
            pickNextDegreePrompt(
              p.degrees,
              lastDegreeRef.current,
              s.octaveSpan,
            ),
          ]
        : generateMelodyPrompt(p.degrees, s.pocketMelodyLength, s.octaveSpan);

    if (notes.length === 1) {
      lastDegreeRef.current = notes[0].semitone;
    }

    setPocketCurrentNotes(notes);
    setPocketPhase("playing");
    setPocketProgress(0);
    setHighlightedDegree(null);

    let playDurationMs = 1100;
    if (notes.length === 1) {
      audioEngine.playDegree(currentRoot, notes[0].semitone, {
        octaveOffset: notes[0].octaveOffset,
        instrument: s.instrument,
        tuning: s.tuning,
        duration: 1.5,
        stopPrevious: true,
      });
    } else {
      playDurationMs = audioEngine.playMelody(currentRoot, notes, {
        instrument: s.instrument,
        tuning: s.tuning,
        tempoBpm: s.melodyTempoBpm,
        stopPrevious: true,
      });
    }

    const startThinkTimer = window.setTimeout(() => {
      pocketTimersRef.current.delete(startThinkTimer);
      if (!pocketRunningRef.current) return;

      setPocketPhase("thinking");
      const thinkMs = s.pocketThinkSeconds * 1000;
      const thinkStart = performance.now();

      const animateRing = () => {
        if (!pocketRunningRef.current) return;
        const pct = Math.min(1, (performance.now() - thinkStart) / thinkMs);
        setPocketProgress(pct);
        if (pct < 1) {
          pocketRafRef.current = window.requestAnimationFrame(animateRing);
        }
      };
      pocketRafRef.current = window.requestAnimationFrame(animateRing);

      const revealTimer = window.setTimeout(() => {
        pocketTimersRef.current.delete(revealTimer);
        if (!pocketRunningRef.current) return;

        setPocketPhase("revealed");
        setPocketProgress(1);
        onPocketPromptHeard();

        // Speak answer via Kokoro Web Audio voice pack if enabled
        if (s.pocketSpeakAnswers) {
          const spoken = notes
            .map((n) => SCALE_DEGREES_BY_SEMITONE[n.semitone].spokenName)
            .join(", ");
          const clipIds = notes.map(
            (n) => `ear-deg-${n.semitone}` as VoiceClipId,
          );
          speakVoiceClips(clipIds, {
            gapMs: 145,
            volume: Math.max(0.35, Math.min(1, s.noteVolume)),
            fallbackText: spoken,
          });
        }

        // Replay + illuminate the revealed degree(s) on the circle
        let replayMs = 1350;
        if (notes.length === 1) {
          setHighlightedDegree(notes[0].semitone);
          audioEngine.playDegree(currentRoot, notes[0].semitone, {
            octaveOffset: notes[0].octaveOffset,
            instrument: s.instrument,
            tuning: s.tuning,
            duration: 1.35,
            stopPrevious: true,
          });
        } else {
          replayMs = audioEngine.playMelody(currentRoot, notes, {
            instrument: s.instrument,
            tuning: s.tuning,
            tempoBpm: s.melodyTempoBpm,
            stopPrevious: true,
            onStep: (idx) => {
              if (notes[idx]) setHighlightedDegree(notes[idx].semitone);
            },
          });
        }

        const nextCycleTimer = window.setTimeout(() => {
          pocketTimersRef.current.delete(nextCycleTimer);
          runPocketCycle();
        }, replayMs + 1100);
        pocketTimersRef.current.add(nextCycleTimer);
      }, thinkMs);
      pocketTimersRef.current.add(revealTimer);
    }, Math.max(700, playDurationMs - 150));
    pocketTimersRef.current.add(startThinkTimer);
  }, [audioEngine, onPocketPromptHeard]);

  const togglePocket = useCallback(() => {
    if (pocketRunningRef.current) {
      stopPocketLoop();
      return;
    }
    audioEngine.unlock();
    unlockVoiceCoach();
    prefetchVoiceClips(EAR_TRAINER_VOICE_CLIPS);
    if (settings.droneEnabled) {
      audioEngine.startDrone(activeRootPc, settings.droneMode, settings.tuning);
    }
    pocketRunningRef.current = true;
    pocketCountInKeyRef.current = 0;
    setIsPocketRunning(true);
    runPocketCycle();
  }, [
    activeRootPc,
    audioEngine,
    runPocketCycle,
    settings.droneEnabled,
    settings.droneMode,
    settings.tuning,
    stopPocketLoop,
  ]);

  // --- KEY SWITCHING ---
  const handleSelectKey = useCallback(
    (newKey: PitchClass | "random") => {
      setIsKeyMenuOpen(false);
      audioEngine.unlock();
      if (newKey === "random") {
        onUpdateSettings({ keyMode: "random" });
        const picked = pickRandomKey(activeRootPc);
        setActiveRootPc(picked);
        if (settings.playCadenceOnKeyChange) {
          audioEngine.playTonicCadence(picked, {
            instrument: settings.instrument,
            tuning: settings.tuning,
          });
        }
      } else {
        onUpdateSettings({ keyMode: "fixed", fixedRootPc: newKey });
        setActiveRootPc(newKey);
        if (settings.playCadenceOnKeyChange) {
          audioEngine.playTonicCadence(newKey, {
            instrument: settings.instrument,
            tuning: settings.tuning,
          });
        }
      }
    },
    [
      activeRootPc,
      audioEngine,
      onUpdateSettings,
      settings.instrument,
      settings.playCadenceOnKeyChange,
      settings.tuning,
    ],
  );

  // --- DESKTOP KEYBOARD SHORTCUTS ---
  const isAnswered =
    (mode === "degrees" && degreeGuess !== null) ||
    (mode === "melodies" && melodyEvaluated);

  useEffect(() => {
    if (!isActive || disableShortcuts || completedSummary !== null) {
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        if (mode === "pocket") {
          togglePocket();
          return;
        }
        if (isAnswered) {
          advanceToNextQuestion();
          return;
        }
        if (mode === "degrees" && degreePrompt) {
          playSingleDegree(degreePrompt.semitone, degreePrompt.octaveOffset);
        } else if (mode === "melodies" && melodyPrompt.length > 0) {
          playMelodySequence(melodyPrompt, "target");
        } else if (mode === "voice" && voiceTarget !== null) {
          playSingleDegree(voiceTarget, 0);
        } else if (mode === "freeplay" && lastFreeDegree !== null) {
          playSingleDegree(lastFreeDegree, freePlayOctave);
        }
        return;
      }

      if (e.key === "Enter" && isAnswered) {
        e.preventDefault();
        advanceToNextQuestion();
        return;
      }

      if (
        e.key === "Backspace" &&
        mode === "melodies" &&
        !melodyEvaluated &&
        melodyInput.length > 0
      ) {
        e.preventDefault();
        setMelodyInput((prev) => prev.slice(0, -1));
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === "d") {
        e.preventDefault();
        onUpdateSettings({ droneEnabled: !settings.droneEnabled });
        return;
      }

      const mapped = KEYBOARD_TO_DEGREE[lower];
      if (mapped !== undefined && preset.degrees.includes(mapped)) {
        e.preventDefault();
        handleSelectCircleDegree(mapped);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    advanceToNextQuestion,
    completedSummary,
    degreePrompt,
    disableShortcuts,
    freePlayOctave,
    handleSelectCircleDegree,
    isActive,
    isAnswered,
    lastFreeDegree,
    melodyEvaluated,
    melodyInput.length,
    melodyPrompt,
    mode,
    onUpdateSettings,
    playMelodySequence,
    playSingleDegree,
    preset.degrees,
    settings.droneEnabled,
    togglePocket,
    voiceTarget,
  ]);

  // --- COMPUTE CIRCLE NODE FEEDBACK ---
  const nodeFeedback = useMemo<
    Partial<Record<ScaleDegreeSemitone, CircleNodeFeedback>>
  >(() => {
    const map: Partial<Record<ScaleDegreeSemitone, CircleNodeFeedback>> = {};

    if (mode === "degrees" && degreePrompt && degreeGuess !== null) {
      if (degreeGuess === degreePrompt.semitone) {
        map[degreePrompt.semitone] = "correct";
      } else {
        map[degreePrompt.semitone] = "correct";
        map[degreeGuess] = "incorrect";
      }
    } else if (mode === "melodies") {
      if (melodyEvaluated) {
        melodyPrompt.forEach((note, idx) => {
          const guess = melodyInput[idx];
          if (guess === note.semitone) {
            if (map[note.semitone] !== "incorrect") {
              map[note.semitone] = "correct";
            }
          } else {
            if (guess !== undefined) {
              map[guess] = "incorrect";
            }
            map[note.semitone] = "correct";
          }
        });
      } else {
        melodyInput.forEach((deg) => {
          map[deg] = "selected";
        });
      }
    } else if (mode === "voice" && voiceTarget !== null) {
      map[voiceTarget] = voiceLocked ? "correct" : "target";
      if (
        !voiceLocked &&
        voice.reading.detectedDegree !== null &&
        voice.reading.detectedDegree !== voiceTarget
      ) {
        map[voice.reading.detectedDegree] = "selected";
      }
    } else if (
      mode === "pocket" &&
      pocketPhase === "revealed" &&
      pocketCurrentNotes.length > 0
    ) {
      pocketCurrentNotes.forEach((n) => {
        map[n.semitone] = "target";
      });
    } else if (mode === "freeplay" && lastFreeDegree !== null) {
      map[lastFreeDegree] = "selected";
    }

    return map;
  }, [
    degreeGuess,
    degreePrompt,
    lastFreeDegree,
    melodyEvaluated,
    melodyInput,
    melodyPrompt,
    mode,
    pocketCurrentNotes,
    pocketPhase,
    voice.reading.detectedDegree,
    voiceLocked,
    voiceTarget,
  ]);

  // Free Play sub-labels (actual note names in current key!)
  const nodeSubLabels = useMemo<
    Partial<Record<ScaleDegreeSemitone, string>>
  >(() => {
    if (mode !== "freeplay") return {};
    const labels: Partial<Record<ScaleDegreeSemitone, string>> = {};
    preset.degrees.forEach((d) => {
      labels[d] = getNoteNameForDegree(activeRootPc, d);
    });
    return labels;
  }, [activeRootPc, mode, preset.degrees]);

  // Next Path Level lookup for Session Complete screen
  const nextPathPreset = useMemo(() => {
    if (!preset.levelNumber) return null;
    return (
      PATH_PRESETS.find((p) => p.levelNumber === preset.levelNumber! + 1) ??
      null
    );
  }, [preset.levelNumber]);

  // --- SESSION COMPLETE SCREEN ---
  if (completedSummary) {
    return (
      <div className="mx-auto max-w-lg py-4 sm:py-8 space-y-5 animate-slide-up">
        <div className="rounded-3xl border border-zinc-800 bg-zinc-900/90 p-6 sm:p-7 text-center shadow-2xl">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-400/30 bg-indigo-500/15 text-indigo-300">
            <Sparkles className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-xl font-semibold text-zinc-100">
            Session Complete
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            {MODE_LABELS[completedSummary.mode]} · {completedSummary.presetName}
          </p>

          <div className="mt-4 flex items-center justify-center">
            <FlameBadge flames={completedSummary.flamesEarned} size="md" />
          </div>

          <div className="mt-5 grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/80 p-3">
              <div className="text-xl font-semibold text-emerald-300 tabular-nums">
                {completedSummary.accuracy}%
              </div>
              <div className="text-[11px] text-zinc-500">Accuracy</div>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/80 p-3">
              <div className="text-xl font-semibold text-zinc-100 tabular-nums">
                {completedSummary.correct}/{completedSummary.total}
              </div>
              <div className="text-[11px] text-zinc-500">Correct</div>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/80 p-3">
              <div className="text-xl font-semibold text-zinc-100 tabular-nums">
                {Math.max(1, Math.round(completedSummary.durationSeconds / 60))}m
              </div>
              <div className="text-[11px] text-zinc-500">Time</div>
            </div>
          </div>

          {/* Per-degree breakdown */}
          <div className="mt-5 text-left">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Degree Breakdown
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                Object.entries(completedSummary.byDegree) as [
                  string,
                  SessionDegreeSummary,
                ][]
              ).map(([degStr, rec]) => {
                const deg = Number(degStr) as ScaleDegreeSemitone;
                const pct = Math.round((rec.correct / rec.attempts) * 100);
                return (
                  <div
                    key={deg}
                    className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{
                        backgroundColor: SCALE_DEGREES_BY_SEMITONE[deg].color,
                      }}
                    />
                    <span className="font-semibold text-zinc-100">
                      {SCALE_DEGREES_BY_SEMITONE[deg].label}
                    </span>
                    <span
                      className={`tabular-nums ${
                        pct >= 85
                          ? "text-emerald-400"
                          : pct >= 60
                            ? "text-amber-300"
                            : "text-rose-400"
                      }`}
                    >
                      {rec.correct}/{rec.attempts}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-6 space-y-2.5">
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => resetSession()}
                className="flex-1 inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 text-sm font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800"
              >
                <RotateCcw className="h-4 w-4" />
                Train Again
              </button>
              {nextPathPreset && (
                <button
                  type="button"
                  onClick={() => onSelectPreset(nextPathPreset.id)}
                  className="flex-1 inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-indigo-500 text-sm font-semibold text-white hover:bg-indigo-400 transition-colors"
                >
                  Next Level
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>

            {onLogToPractice && (
              <button
                type="button"
                disabled={loggedToPractice}
                onClick={() => {
                  onLogToPractice({
                    section: `Ear Training · ${MODE_LABELS[completedSummary.mode]} (${completedSummary.presetName})`,
                    durationSeconds: completedSummary.durationSeconds,
                    note: `${completedSummary.accuracy}% accuracy (${completedSummary.correct}/${completedSummary.total})`,
                  });
                  setLoggedToPractice(true);
                }}
                className={`w-full inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border text-xs font-medium transition-colors ${
                  loggedToPractice
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    : "border-zinc-800 bg-zinc-950/70 text-amber-300 hover:border-amber-400/40"
                }`}
              >
                {loggedToPractice ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Saved to Practice Log
                  </>
                ) : (
                  <>
                    <BookMarked className="h-3.5 w-3.5" />
                    Log Session to Practice History
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onExit}
              className="w-full h-10 rounded-xl text-xs font-medium text-zinc-400 hover:text-zinc-200"
            >
              Back to Train Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- CENTER HUB CONTENT PER MODE ---
  const renderCenterHub = () => {
    if (mode === "degrees") {
      if (degreeGuess !== null) {
        return (
          <button
            type="button"
            onClick={advanceToNextQuestion}
            className="group flex flex-col items-center justify-center gap-1 rounded-full px-5 py-4 transition-transform hover:scale-105 active:scale-95 touch-manipulation"
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-[0.18em] text-zinc-100 uppercase">
              SWIPE
              <ArrowRight className="h-4 w-4 text-indigo-300 transition-transform group-hover:translate-x-1" />
            </span>
            <span className="text-[11px] text-zinc-400">or tap / Space</span>
          </button>
        );
      }

      return (
        <button
          type="button"
          onClick={() => {
            if (degreePrompt) {
              playSingleDegree(degreePrompt.semitone, degreePrompt.octaveOffset);
            }
          }}
          className="flex flex-col items-center justify-center gap-1.5 rounded-full p-5 text-zinc-200 transition-transform hover:scale-105 active:scale-95 touch-manipulation"
          aria-label="Replay note"
        >
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-indigo-400/35 bg-indigo-500/15 text-indigo-200 shadow-[0_0_20px_rgba(99,102,241,0.2)]">
            <Volume2 className="h-5 w-5" />
          </span>
          <span className="text-[11px] font-medium text-zinc-400">Replay</span>
        </button>
      );
    }

    if (mode === "melodies") {
      if (melodyEvaluated) {
        return (
          <button
            type="button"
            onClick={advanceToNextQuestion}
            className="group flex flex-col items-center justify-center gap-1 rounded-full px-5 py-4 transition-transform hover:scale-105 active:scale-95 touch-manipulation"
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-[0.18em] text-zinc-100 uppercase">
              SWIPE
              <ArrowRight className="h-4 w-4 text-sky-300 transition-transform group-hover:translate-x-1" />
            </span>
            <span className="text-[11px] text-zinc-400">next melody</span>
          </button>
        );
      }

      return (
        <button
          type="button"
          onClick={() => playMelodySequence(melodyPrompt, "target")}
          className="flex flex-col items-center justify-center gap-1.5 rounded-full p-4 text-zinc-200 transition-transform hover:scale-105 active:scale-95 touch-manipulation"
          aria-label="Replay melody"
        >
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-sky-400/35 bg-sky-500/15 text-sky-200">
            <Volume2 className="h-5 w-5" />
          </span>
          <span className="text-[11px] font-medium text-zinc-400 tabular-nums">
            {melodyInput.length} / {melodyPrompt.length}
          </span>
        </button>
      );
    }

    if (mode === "voice") {
      if (!voice.isListening) {
        return (
          <button
            type="button"
            onClick={() => {
              audioEngine.unlock();
              void voice.startListening();
            }}
            className="flex flex-col items-center justify-center gap-1.5 rounded-full px-4 py-4 text-zinc-100 transition-transform hover:scale-105 active:scale-95 touch-manipulation"
          >
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-purple-400/45 bg-purple-500/20 text-purple-200 shadow-[0_0_24px_rgba(168,85,247,0.28)]">
              <Mic className="h-5 w-5" />
            </span>
            <span className="text-xs font-semibold">Start Mic</span>
          </button>
        );
      }

      const cents = voice.reading.centsFromTarget;
      const clampedCents =
        cents !== null ? Math.max(-50, Math.min(50, cents)) : null;
      const isInTune =
        cents !== null && Math.abs(cents) <= settings.voiceToleranceCents;

      return (
        <div className="flex flex-col items-center justify-center px-3">
          {voiceLocked ? (
            <>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/25 text-emerald-300">
                <Check className="h-5 w-5" />
              </span>
              <span className="mt-1 text-xs font-semibold text-emerald-300">
                Locked In!
              </span>
            </>
          ) : (
            <>
              <div className="text-lg font-semibold text-zinc-100 tabular-nums">
                {voice.reading.detectedDegree !== null
                  ? SCALE_DEGREES_BY_SEMITONE[voice.reading.detectedDegree]
                      .label
                  : "—"}
              </div>
              <div className="text-[11px] text-zinc-400 tabular-nums">
                {cents !== null
                  ? `${cents > 0 ? "+" : ""}${cents}¢`
                  : "Sing any octave"}
              </div>
              {/* Compact cents tuning bar */}
              <div className="mt-2.5 relative h-1.5 w-28 rounded-full bg-zinc-800 overflow-hidden">
                <div className="absolute left-1/2 top-0 bottom-0 w-0.5 -translate-x-1/2 bg-zinc-500" />
                {clampedCents !== null && (
                  <div
                    className={`absolute top-1/2 h-3 w-3 -translate-y-1/2 -translate-x-1/2 rounded-full transition-all duration-75 ${
                      isInTune
                        ? "bg-emerald-400 shadow-[0_0_10px_#34d399]"
                        : "bg-amber-400"
                    }`}
                    style={{ left: `${50 + clampedCents}%` }}
                  />
                )}
              </div>
              <span className="mt-1.5 text-[10px] text-zinc-500">
                {cents === null
                  ? "Listening..."
                  : isInTune
                    ? "Hold steady!"
                    : cents < 0
                      ? "Slightly flat ↑"
                      : "Slightly sharp ↓"}
              </span>
            </>
          )}
        </div>
      );
    }

    if (mode === "pocket") {
      return (
        <button
          type="button"
          onClick={togglePocket}
          aria-label={isPocketRunning ? "Pause Pocket Mode" : "Start Pocket Mode"}
          className="flex flex-col items-center justify-center gap-1.5 rounded-full p-4 transition-transform hover:scale-105 active:scale-95 touch-manipulation"
        >
          <span
            className={`inline-flex h-16 w-16 items-center justify-center rounded-full border shadow-lg transition-colors ${
              isPocketRunning
                ? "border-cyan-400/50 bg-cyan-500/20 text-cyan-200 shadow-[0_0_28px_rgba(34,211,238,0.25)]"
                : "border-zinc-700 bg-zinc-900 text-zinc-100 hover:border-cyan-400/50"
            }`}
          >
            {isPocketRunning ? (
              <Pause className="h-7 w-7 fill-current" />
            ) : (
              <Play className="h-7 w-7 fill-current ml-0.5" />
            )}
          </span>
          <span className="text-[11px] font-medium text-zinc-400">
            {isPocketRunning
              ? pocketPhase === "thinking"
                ? "Feel it..."
                : pocketPhase === "revealed"
                  ? "Revealed"
                  : "Listen..."
              : "Tap to start"}
          </span>
        </button>
      );
    }

    // FREE PLAY CENTER HUB
    return (
      <button
        type="button"
        onClick={() =>
          onUpdateSettings({ droneEnabled: !settings.droneEnabled })
        }
        className="flex flex-col items-center justify-center gap-1 rounded-full p-4 transition-transform hover:scale-105 active:scale-95 touch-manipulation"
      >
        <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
          Tonic
        </span>
        <span className="text-2xl font-bold text-zinc-100">
          {activeKeyMeta.label}
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
            settings.droneEnabled
              ? "bg-indigo-500/20 text-indigo-300"
              : "bg-zinc-800 text-zinc-500"
          }`}
        >
          <Radio
            className={`h-3 w-3 ${settings.droneEnabled ? "animate-pulse" : ""}`}
          />
          {settings.droneEnabled ? "Drone On" : "Drone Off"}
        </span>
      </button>
    );
  };

  // --- UPPER FEEDBACK STAGE PER MODE ---
  const renderUpperStage = () => {
    if (mode === "degrees") {
      const targetMeta = degreePrompt
        ? SCALE_DEGREES_BY_SEMITONE[degreePrompt.semitone]
        : null;
      const isCorrect =
        degreePrompt !== null && degreeGuess === degreePrompt.semitone;

      return (
        <div className="min-h-[112px] flex flex-col items-center justify-center text-center space-y-2.5">
          {/* Progress header */}
          <div className="flex items-center gap-3 text-xs text-zinc-400 tabular-nums">
            <span>
              {effectiveTargetCount > 0
                ? `${Math.min(questionIndex + 1, effectiveTargetCount)} / ${effectiveTargetCount} questions`
                : `Question ${questionIndex + 1}`}
            </span>
            {answeredCount > 0 && (
              <>
                <span className="text-zinc-700">·</span>
                <span className="text-emerald-300 font-medium">
                  {Math.round((correctCount / answeredCount) * 100)}% clean
                </span>
              </>
            )}
          </div>

          {degreeGuess !== null && degreePrompt && targetMeta ? (
            <div className="space-y-2 animate-slide-up">
              <div className="flex flex-wrap items-center justify-center gap-2">
                {!isCorrect && (
                  <div className="inline-flex items-center gap-1.5">
                    <span className="text-[11px] text-zinc-500">Yours</span>
                    <DegreePill
                      semitone={degreeGuess}
                      status="incorrect"
                      onPlay={() =>
                        playSingleDegree(degreeGuess, degreePrompt.octaveOffset)
                      }
                    />
                  </div>
                )}
                <div className="inline-flex items-center gap-1.5">
                  {!isCorrect && (
                    <span className="text-[11px] text-zinc-500">Target</span>
                  )}
                  <DegreePill
                    semitone={degreePrompt.semitone}
                    status="correct"
                    size="lg"
                    onPlay={() =>
                      playSingleDegree(
                        degreePrompt.semitone,
                        degreePrompt.octaveOffset,
                      )
                    }
                  />
                </div>
                {degreePrompt.semitone !== 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      handleResolveToTonic(
                        degreePrompt.semitone,
                        degreePrompt.octaveOffset,
                      )
                    }
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-zinc-800 bg-zinc-900 px-3 text-[11px] font-medium text-zinc-300 hover:border-indigo-400/40 hover:text-indigo-200 transition-colors"
                  >
                    Resolve → 1
                  </button>
                )}
              </div>

              {settings.showFeelingHints && (() => {
                const metalInfo = getMetalIntervalBySemitone(degreePrompt.semitone);
                const metalBucket = METAL_BUCKET_BY_ID[metalInfo.bucketId];
                return (
                  <div className="space-y-1">
                    <p className="text-xs text-zinc-400">
                      <span
                        className="font-medium"
                        style={{ color: targetMeta.color }}
                      >
                        {targetMeta.feelings.slice(0, 3).join(" · ")}
                      </span>
                      {resolvingDegree !== null && (
                        <span className="ml-2 text-zinc-500">
                          (resolving {SCALE_DEGREES_BY_SEMITONE[resolvingDegree].label})
                        </span>
                      )}
                    </p>
                    <p className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-zinc-400">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${metalBucket.badgeClass}`}
                      >
                        {metalBucket.shortName} · Fret {metalInfo.fret}
                      </span>
                      <span className="text-zinc-500">
                        {metalInfo.songRefs.join(" / ")}
                      </span>
                    </p>
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="space-y-1">
              <p className="text-sm font-medium text-zinc-200">
                Feel the note against the{" "}
                <span className="text-indigo-300">{activeKeyMeta.label}</span>{" "}
                drone
              </p>
              <p className="text-xs text-zinc-500">
                Tap its scale degree on the circle
              </p>
            </div>
          )}
        </div>
      );
    }

    if (mode === "melodies") {
      return (
        <div className="min-h-[120px] flex flex-col items-center justify-center text-center space-y-2.5">
          <div className="flex items-center gap-3 text-xs text-zinc-400 tabular-nums">
            <span>
              {effectiveTargetCount > 0
                ? `${Math.min(questionIndex + 1, effectiveTargetCount)} / ${effectiveTargetCount} melodies`
                : `Melody ${questionIndex + 1}`}
            </span>
            {answeredCount > 0 && (
              <>
                <span className="text-zinc-700">·</span>
                <span className="text-emerald-300 font-medium">
                  {correctCount}/{answeredCount} exact
                </span>
              </>
            )}
          </div>

          {melodyEvaluated ? (
            /* Two stacked rows just like Sonofield's Melodies Mode screenshot! */
            <div className="space-y-2 animate-slide-up">
              {/* Target melody row */}
              <div className="flex items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    playMelodySequence(melodyPrompt, "target", undefined, true)
                  }
                  aria-label="Replay target melody"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-emerald-400/50 hover:text-emerald-300"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {melodyPrompt.map((note, idx) => {
                    const isPlayingThis =
                      playingRowInfo?.row === "target" &&
                      playingRowInfo.stepIdx === idx;
                    return (
                      <DegreePill
                        key={`t-${idx}`}
                        semitone={note.semitone}
                        status={isPlayingThis ? "active" : "correct"}
                        size="sm"
                      />
                    );
                  })}
                </div>
              </div>

              {/* User answer row */}
              <div className="flex items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    playMelodySequence(
                      melodyInput.map((semitone, idx) => ({
                        semitone,
                        octaveOffset: melodyPrompt[idx]?.octaveOffset ?? 0,
                      })),
                      "user",
                      undefined,
                      true,
                    )
                  }
                  aria-label="Replay your melody"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-indigo-400/50 hover:text-indigo-200"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {melodyInput.map((deg, idx) => {
                    const matched = deg === melodyPrompt[idx]?.semitone;
                    const isPlayingThis =
                      playingRowInfo?.row === "user" &&
                      playingRowInfo.stepIdx === idx;
                    return (
                      <DegreePill
                        key={`u-${idx}`}
                        semitone={deg}
                        status={
                          isPlayingThis
                            ? "active"
                            : matched
                              ? "correct"
                              : "incorrect"
                        }
                        size="sm"
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-center gap-1.5">
                {melodyPrompt.map((_, idx) => {
                  const entered = melodyInput[idx];
                  if (entered !== undefined) {
                    return (
                      <DegreePill key={idx} semitone={entered} size="sm" />
                    );
                  }
                  const isSounding =
                    playingRowInfo?.row === "target" &&
                    playingRowInfo.stepIdx === idx;
                  return (
                    <span
                      key={idx}
                      className={`inline-flex h-7 w-9 items-center justify-center rounded-full border text-xs transition-all ${
                        isSounding
                          ? "border-sky-400 bg-sky-500/25 text-sky-200 scale-105"
                          : idx === melodyInput.length
                            ? "border-zinc-600 bg-zinc-900 text-zinc-400"
                            : "border-zinc-800 bg-zinc-900/50 text-zinc-600"
                      }`}
                    >
                      {idx + 1}
                    </span>
                  );
                })}
                {melodyInput.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setMelodyInput((prev) => prev.slice(0, -1))}
                    aria-label="Undo last note"
                    className="ml-1 inline-flex h-7 w-7 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-100"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <p className="text-xs text-zinc-500">
                Tap all {melodyPrompt.length} notes in order
              </p>
            </div>
          )}
        </div>
      );
    }

    if (mode === "voice") {
      const targetMeta =
        voiceTarget !== null ? SCALE_DEGREES_BY_SEMITONE[voiceTarget] : null;
      return (
        <div className="min-h-[116px] flex flex-col items-center justify-center text-center space-y-2">
          <div className="flex items-center gap-3 text-xs text-zinc-400 tabular-nums">
            <span>
              {effectiveTargetCount > 0
                ? `${Math.min(questionIndex + 1, effectiveTargetCount)} / ${effectiveTargetCount} prompts`
                : `Prompt ${questionIndex + 1}`}
            </span>
            {voice.isListening && (
              <button
                type="button"
                onClick={voice.stopListening}
                className="inline-flex items-center gap-1 rounded-full border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-400 hover:text-zinc-200"
              >
                <MicOff className="h-3 w-3" />
                Mute Mic
              </button>
            )}
          </div>

          {voice.error ? (
            <div className="max-w-sm rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
              {voice.error}
            </div>
          ) : (
            targetMeta &&
            voiceTarget !== null && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-center gap-2">
                  <span className="text-xs text-zinc-400">Sing</span>
                  <DegreePill
                    semitone={voiceTarget}
                    status={voiceLocked ? "correct" : "active"}
                    size="lg"
                    onPlay={() => playSingleDegree(voiceTarget, 0)}
                  />
                  <button
                    type="button"
                    onClick={handleVoiceSkip}
                    title="Skip prompt"
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-zinc-800 bg-zinc-900 px-2.5 text-[11px] text-zinc-400 hover:text-zinc-100"
                  >
                    <SkipForward className="h-3 w-3" />
                    Skip
                  </button>
                </div>
                {settings.showFeelingHints && (
                  <p className="text-xs text-zinc-400">
                    <span style={{ color: targetMeta.color }}>
                      {targetMeta.feelings.slice(0, 3).join(" · ")}
                    </span>
                    <span className="ml-2 text-zinc-600">
                      · headphones recommended
                    </span>
                  </p>
                )}
              </div>
            )
          )}
        </div>
      );
    }

    if (mode === "pocket") {
      return (
        <div className="min-h-[112px] flex flex-col items-center justify-center text-center space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-cyan-300/90">
            <Headphones className="h-3.5 w-3.5" />
            <span>
              Hands-Free ·{" "}
              {settings.pocketMelodyLength <= 1
                ? "Single Degrees"
                : `${settings.pocketMelodyLength}-Note Melodies`}
            </span>
          </div>
          <div className="text-2xl font-semibold tracking-tight text-zinc-100">
            Key of {activeKeyMeta.label}
          </div>
          <div className="min-h-[36px] flex items-center justify-center gap-1.5">
            {pocketPhase === "revealed" && pocketCurrentNotes.length > 0 ? (
              pocketCurrentNotes.map((n, idx) => (
                <DegreePill
                  key={idx}
                  semitone={n.semitone}
                  status="active"
                  size="sm"
                />
              ))
            ) : (
              <p className="text-xs text-zinc-500">
                {isPocketRunning
                  ? pocketPhase === "thinking"
                    ? `Identify in your head (${settings.pocketThinkSeconds}s)...`
                    : "Listen over the drone..."
                  : "Press play to train eyes-free on walks or commutes"}
              </p>
            )}
          </div>
        </div>
      );
    }

    // FREE PLAY UPPER STAGE (Feeling-State Explorer Card)
    const activeMeta =
      lastFreeDegree !== null ? SCALE_DEGREES_BY_SEMITONE[lastFreeDegree] : null;
    const activeNoteName =
      lastFreeDegree !== null
        ? getNoteNameForDegree(activeRootPc, lastFreeDegree)
        : null;

    return (
      <div className="min-h-[116px] flex flex-col items-center justify-center text-center space-y-2">
        {activeMeta && lastFreeDegree !== null ? (
          <>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <DegreePill
                semitone={lastFreeDegree}
                noteName={activeNoteName ?? undefined}
                status="active"
                size="lg"
                onPlay={() => playSingleDegree(lastFreeDegree, freePlayOctave)}
              />
              {lastFreeDegree !== 0 && (
                <button
                  type="button"
                  onClick={() =>
                    handleResolveToTonic(lastFreeDegree, freePlayOctave)
                  }
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-300 hover:border-indigo-400/50 hover:text-indigo-200"
                >
                  Resolve → 1
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {activeMeta.feelings.map((adj) => (
                <span
                  key={adj}
                  className="rounded-full border px-2 py-0.5 text-[11px] font-medium"
                  style={{
                    borderColor: `${activeMeta.color}40`,
                    backgroundColor: `${activeMeta.color}14`,
                    color: "#e4e4e7",
                  }}
                >
                  {adj}
                </span>
              ))}
            </div>
            <p className="max-w-md text-xs text-zinc-400">{activeMeta.summary}</p>
            {(() => {
              const metalInfo = getMetalIntervalBySemitone(lastFreeDegree);
              const metalBucket = METAL_BUCKET_BY_ID[metalInfo.bucketId];
              return (
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5 text-[11px]">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${metalBucket.badgeClass}`}
                  >
                    {metalBucket.name} · Fret {metalInfo.fret}
                  </span>
                  <span className="text-zinc-400">
                    {metalInfo.songRefs.join(" / ")}
                  </span>
                </div>
              );
            })()}
          </>
        ) : (
          <p className="text-sm text-zinc-400">
            Tap any degree on the circle to explore its feeling-state
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-2xl space-y-3 sm:space-y-4">
      {/* Top Exercise Chrome (Sonofield style: Exit | Mode | Drone | Help | Sliders) */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              stopPocketLoop();
              voice.stopListening();
              audioEngine.stopDrone(0.15);
              audioEngine.stopActiveNotes();
              onExit();
            }}
            aria-label="Back to Train Home"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100 touch-manipulation"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h2 className="truncate text-sm sm:text-base font-semibold text-zinc-100">
              {MODE_LABELS[mode]}
            </h2>
            <p className="text-[11px] text-zinc-500">
              {settings.tuning === "just" ? "Just Intonation" : "12-TET"} ·{" "}
              {settings.instrument.charAt(0).toUpperCase() +
                settings.instrument.slice(1)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Quick Drone Toggle */}
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ droneEnabled: !settings.droneEnabled })
            }
            aria-pressed={settings.droneEnabled}
            title="Toggle tonic drone (D)"
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors touch-manipulation ${
              settings.droneEnabled
                ? "border-indigo-400/45 bg-indigo-500/15 text-indigo-200"
                : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Radio
              className={`h-3.5 w-3.5 ${settings.droneEnabled ? "animate-pulse" : ""}`}
            />
            <span className="hidden sm:inline">Drone</span>
          </button>

          {/* In-exercise Quick Help */}
          <button
            type="button"
            onClick={() => setIsQuickHelpOpen((o) => !o)}
            aria-label="Mode guide"
            className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors touch-manipulation ${
              isQuickHelpOpen
                ? "border-indigo-400/50 bg-indigo-500/15 text-indigo-200"
                : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-100"
            }`}
          >
            <HelpCircle className="h-4 w-4" />
          </button>

          {/* Exercise / Audio Settings Sliders */}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Ear trainer settings"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100 touch-manipulation"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Level/Preset Selector + Key Selector Pill Row */}
      <div className="flex flex-wrap items-center justify-center gap-2 relative">
        <button
          type="button"
          onClick={onOpenPresetPicker}
          className="inline-flex h-9 max-w-full items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900/90 px-3.5 text-xs font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-900 touch-manipulation"
        >
          <span className="truncate max-w-[200px] sm:max-w-[260px]">
            {preset.name}
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
        </button>

        {/* Key Selector Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setIsKeyMenuOpen((o) => !o)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900/90 px-3.5 text-xs font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-900 touch-manipulation"
          >
            {settings.keyMode === "random" ? (
              <>
                <Dices className="h-3.5 w-3.5 text-indigo-300" />
                <span>Random · {activeKeyMeta.label}</span>
              </>
            ) : (
              <span>Key of {activeKeyMeta.label}</span>
            )}
            <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
          </button>

          {isKeyMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setIsKeyMenuOpen(false)}
              />
              <div className="absolute right-0 sm:left-1/2 sm:-translate-x-1/2 top-11 z-40 w-64 rounded-2xl border border-zinc-800 bg-zinc-950 p-3 shadow-2xl">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Tonic Key
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSelectKey("random")}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                      settings.keyMode === "random"
                        ? "bg-indigo-500/20 text-indigo-200 border border-indigo-400/40"
                        : "bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    <Dices className="h-3 w-3" />
                    Randomize
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {EAR_TRAINER_KEYS.map((k) => {
                    const isCurrent =
                      settings.keyMode === "fixed" &&
                      settings.fixedRootPc === k.pc;
                    return (
                      <button
                        key={k.pc}
                        type="button"
                        onClick={() => handleSelectKey(k.pc)}
                        className={`h-9 rounded-xl border text-xs font-semibold transition-colors ${
                          isCurrent
                            ? "border-indigo-400 bg-indigo-500/20 text-indigo-100"
                            : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:text-white"
                        }`}
                      >
                        {k.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Collapsible Quick Help Card */}
      {isQuickHelpOpen && (
        <div className="rounded-2xl border border-indigo-400/30 bg-indigo-950/25 p-3.5 text-xs text-zinc-300 space-y-1.5 animate-slide-up">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-indigo-200">
              How {MODE_LABELS[mode]} Works
            </span>
            <button
              type="button"
              onClick={() => setIsQuickHelpOpen(false)}
              className="text-zinc-400 hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {mode === "degrees" && (
            <p className="text-zinc-400 leading-relaxed">
              Let the tonic drone settle in your ear, then feel each note&apos;s
              emotional color rather than counting intervals. Adjacent degrees on
              the circle of fifths share kinship; opposite sides contrast sharply.
              Swipe right or press Space to move to the next question.
            </p>
          )}
          {mode === "melodies" && (
            <p className="text-zinc-400 leading-relaxed">
              Hear the short phrase as a sequence of feeling-states over the
              drone, then tap the degrees in order. Afterward, replay both the
              target phrase and your answer side by side to lock in the subtle
              differences.
            </p>
          )}
          {mode === "voice" && (
            <p className="text-zinc-400 leading-relaxed">
              Imagine the target degree&apos;s feeling over the drone before
              making a sound, then sing it in any comfortable octave. Hold the
              needle in the green center zone to lock it in! Tap the target pill
              anytime to hear a quick pitch reference.
            </p>
          )}
          {mode === "pocket" && (
            <p className="text-zinc-400 leading-relaxed">
              Hands-free ear training: hear a note or melody, identify its
              degree silently during the pause, then hear the spoken answer and
              confirmation tone. Configure melody length (1–5 notes), think
              time, and key rotation in Sliders.
            </p>
          )}
          {mode === "freeplay" && (
            <p className="text-zinc-400 leading-relaxed">
              Tap around the Sonofield Circle freely over the drone. Compare
              pairs like 3 vs ♭3 or 6 vs ♭6, try different octaves, and use
              Resolve → 1 to hear each degree&apos;s natural gravitational pull.
            </p>
          )}
        </div>
      )}

      {/* Main Focused Training Card */}
      <section className="rounded-3xl border border-zinc-800/80 bg-gradient-to-b from-zinc-900/60 via-zinc-950/95 to-zinc-950 px-4 py-5 sm:px-6 sm:py-6 shadow-2xl">
        {/* Progress hairline bar for finite quiz sets */}
        {effectiveTargetCount > 0 && (
          <div className="mx-auto mb-3 h-1 max-w-xs overflow-hidden rounded-full bg-zinc-800/80">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-400 via-fuchsia-400 to-emerald-400 transition-all duration-300"
              style={{
                width: `${Math.min(100, (answeredCount / effectiveTargetCount) * 100)}%`,
              }}
            />
          </div>
        )}

        {/* Upper feedback / prompt area */}
        {renderUpperStage()}

        {/* Centerpiece Sonofield Circle */}
        <div className="mt-2 sm:mt-3">
          <SonofieldCircle
            activeDegrees={preset.degrees}
            highlightedDegree={highlightedDegree}
            nodeFeedback={nodeFeedback}
            nodeSubLabels={nodeSubLabels}
            showShortcuts={mode === "degrees" || mode === "melodies" || mode === "freeplay"}
            interactive={mode !== "pocket"}
            enableSwipeNext={isAnswered}
            onSwipeNext={advanceToNextQuestion}
            onSelectDegree={handleSelectCircleDegree}
            ringProgress={
              mode === "voice"
                ? voiceHoldProgress
                : mode === "pocket"
                  ? pocketProgress
                  : 0
            }
            ringColor={
              mode === "voice"
                ? voiceLocked
                  ? "#22c55e"
                  : "#a855f7"
                : "#22d3ee"
            }
            centerContent={renderCenterHub()}
          />
        </div>

        {/* Free Play Extra Controls (Octave switch + Optional Guitar Neck Peek) */}
        {mode === "freeplay" && (
          <div className="mt-4 space-y-3 border-t border-zinc-800/70 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1">
                {(
                  [
                    { val: -1, label: "Low Oct" },
                    { val: 0, label: "Mid Oct" },
                    { val: 1, label: "High Oct" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => {
                      setFreePlayOctave(opt.val);
                      if (lastFreeDegree !== null) {
                        playSingleDegree(lastFreeDegree, opt.val);
                      }
                    }}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                      freePlayOctave === opt.val
                        ? "bg-zinc-800 text-indigo-200"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    showGuitarFretPeek: !settings.showGuitarFretPeek,
                  })
                }
                className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
                  settings.showGuitarFretPeek
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                    : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Guitar className="h-3.5 w-3.5" />
                Guitar Fret Map
              </button>
            </div>

            {settings.showGuitarFretPeek && lastFreeDegree !== null && (
              <GuitarFretPeek
                rootPc={activeRootPc}
                degree={lastFreeDegree}
              />
            )}
          </div>
        )}

        {/* Pocket Mode Quick Bar (Melody length + Think seconds right below circle) */}
        {mode === "pocket" && (
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 border-t border-zinc-800/70 pt-4 text-xs">
            <div className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1">
              {[1, 2, 3, 4, 5].map((len) => (
                <button
                  key={len}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ pocketMelodyLength: len })
                  }
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    settings.pocketMelodyLength === len
                      ? "bg-cyan-500/20 text-cyan-200"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {len === 1 ? "1 note" : `${len} notes`}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  pocketSpeakAnswers: !settings.pocketSpeakAnswers,
                })
              }
              className={`h-8 rounded-xl border px-3 text-xs font-medium transition-colors ${
                settings.pocketSpeakAnswers
                  ? "border-cyan-400/40 bg-cyan-500/15 text-cyan-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-400"
              }`}
            >
              Voice: {settings.pocketSpeakAnswers ? "On" : "Off"}
            </button>
          </div>
        )}

        {/* Subtle desktop shortcut legend */}
        {(mode === "degrees" || mode === "melodies") && (
          <p className="hidden md:block mt-4 text-center text-[11px] text-zinc-600">
            Keys: <span className="font-mono text-zinc-500">1–7</span> natural ·{" "}
            <span className="font-mono text-zinc-500">Q W E R T</span>{" "}
            ♭2 ♭3 ♯4 ♭6 ♭7 ·{" "}
            <span className="font-mono text-zinc-500">Space</span> replay / next
            · <span className="font-mono text-zinc-500">D</span> drone
          </p>
        )}
      </section>
    </div>
  );
}

/**
 * Compact optional Guitar Fretboard Peek for Free Play mode:
 * Shows where the tapped scale degree lies relative to the Tonic (1) on a 12-fret string
 * plus its immediate cross-string guitar shape offset.
 */
function GuitarFretPeek({
  rootPc,
  degree,
}: {
  rootPc: PitchClass;
  degree: ScaleDegreeSemitone;
}) {
  const meta = SCALE_DEGREES_BY_SEMITONE[degree];
  const rootName = getKeyMeta(rootPc).label;
  const noteName = getNoteNameForDegree(rootPc, degree);

  // Adjacent higher string (+5 semitones on standard 4ths tuning): fret offset = degree - 5
  const nextStringOffset = degree - 5;
  const nextStringHint =
    degree === 0
      ? "Same fret (tonic)"
      : nextStringOffset === 0
        ? "Same fret, 1 string higher"
        : nextStringOffset > 0 && nextStringOffset <= 5
          ? `+${nextStringOffset} fret${nextStringOffset > 1 ? "s" : ""}, 1 string higher`
          : nextStringOffset < 0 && nextStringOffset >= -4
            ? `${nextStringOffset} fret${Math.abs(nextStringOffset) > 1 ? "s" : ""}, 1 string higher`
            : `+${degree - 10} frets, 2 strings higher`;

  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-950/90 p-3 space-y-2">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-zinc-400">
          Relative to <strong className="text-zinc-200">{rootName}</strong>{" "}
          tonic:{" "}
          <span className="font-semibold" style={{ color: meta.color }}>
            +{degree} fret{degree === 1 ? "" : "s"} ({noteName})
          </span>
        </span>
        <span className="text-zinc-500">{nextStringHint}</span>
      </div>

      {/* 13-fret single-string visual ruler (0..12) */}
      <div className="grid grid-cols-13 gap-0.5 text-center" style={{ gridTemplateColumns: "repeat(13, minmax(0, 1fr))" }}>
        {Array.from({ length: 13 }, (_, fret) => {
          const isTonic = fret === 0 || fret === 12;
          const isTarget = fret === degree;
          return (
            <div
              key={fret}
              className="flex flex-col items-center justify-center rounded-md py-1.5 border text-[10px] font-semibold tabular-nums transition-colors"
              style={{
                borderColor: isTarget
                  ? meta.color
                  : isTonic
                    ? "rgba(99,102,241,0.5)"
                    : "rgba(39,39,42,0.7)",
                backgroundColor: isTarget
                  ? `${meta.color}38`
                  : isTonic
                    ? "rgba(99,102,241,0.16)"
                    : "rgba(24,24,27,0.6)",
                color: isTarget
                  ? "#ffffff"
                  : isTonic
                    ? "#c7d2fe"
                    : "#52525b",
              }}
            >
              <span>{isTarget ? meta.label : isTonic ? "1" : `+${fret}`}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
