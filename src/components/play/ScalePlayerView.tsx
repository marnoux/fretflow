import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ChevronDown,
  Dices,
  Ear,
  Eye,
  Guitar,
  Keyboard,
  Music,
  Sliders,
  Square,
} from "lucide-react";
import type {
  BeatSoundMode,
  ChordVoicing,
  CustomProgression,
  DiatonicChord,
  FretboardDisplaySettings,
  FretboardViewMode,
  MixerState,
  PitchClass,
  ProgressionPreset,
  RiffLabState,
  RiffStep,
  ScaleDegree,
} from "../../types/scalePlayer";
import {
  DROP_A_BARRE_PROGRESSIONS,
  SCALES,
  TIME_SIGNATURE_SPECS,
  buildDiatonicChords,
  buildDropAPowerChord,
  computePositionBoxStart,
  createBlankCustomProgression,
  createCustomProgressionFromPreset,
  formatRootName,
  getCompatibleJamScales,
  getProgressionPresetById,
  getScaleById,
  getSuggestedProgressionsForScale,
  resolveCustomStepChord,
} from "../../utils/musicTheory";
import { getTuningLabel } from "../../utils/tunings";
import { isMetalGrooveId } from "../../utils/metalGrooves";
import {
  RiffSequencerEngine,
  type ActiveRiffHighlight,
  type RiffScheduledStep,
} from "../../utils/riffSequencerEngine";
import { noteTimeline, type TimelineNoteInput } from "../../utils/noteTimeline";
import { fingerMidiSequence } from "../../utils/fingering";
import { DEFAULT_MIXER_STATE } from "../../utils/scalePlayerDefaults";
import { usePractice } from "../../context/PracticeContext";
import {
  useScalePlayerAudio,
  type FretSequenceNote,
  type ResolvedProgressionSlot,
} from "../../hooks/useScalePlayerAudio";
import { Fretboard } from "./Fretboard";
import { FretboardFocusBar } from "./FretboardFocusBar";
import { DegreeFilterBar } from "./DegreeFilterBar";
import { RiffSandboxPanel } from "./RiffSandboxPanel";
import { SoloCoachStrip } from "./SoloCoachStrip";
import { ChordDeck } from "./ChordDeck";
import { ScaleSelectorDrawer } from "./ScaleSelectorDrawer";
import { JamScalesDialog } from "./JamScalesDialog";
import { ViewSettingsPopover } from "./ViewSettingsPopover";
import { BeatSettingsPopover } from "./BeatSettingsPopover";
import { VoicingSettingsPopover } from "./VoicingSettingsPopover";
import { ProgressionDrawer } from "./ProgressionDrawer";
import { CustomProgressionEditor } from "./CustomProgressionEditor";
import { MixerPanel } from "./MixerPanel";
import { KeyboardShortcutsModal } from "./KeyboardShortcutsModal";
import { PlaySettingsModal } from "./PlaySettingsModal";

// three.js is only downloaded when the 3D player's view is switched on
const Fretboard3D = lazy(() => import("./Fretboard3D"));

const TIMELINE_RIFF = "riff";

/** Feed the riff sequencer's scheduled + projected steps to the 3D ball */
function publishRiffSteps(steps: RiffScheduledStep[], stepSec: number): void {
  if (steps.length === 0) return;
  const notes: TimelineNoteInput[] = [];
  for (const step of steps) {
    if (step.lead) {
      notes.push({
        stringIndex: step.lead.stringIndex,
        fret: step.lead.fret,
        midi: step.lead.midi,
        time: step.time,
        voice: "lead",
      });
    }
    if (step.harmony) {
      notes.push({
        stringIndex: step.harmony.stringIndex,
        fret: step.harmony.fret,
        midi: step.harmony.midi,
        time: step.time,
        voice: "harmony",
      });
    }
  }
  // Replace from half a step early so jittered re-projections never duplicate
  noteTimeline.publish(TIMELINE_RIFF, notes, steps[0].time - stepSec * 0.5);
}

interface ScalePlayerViewProps {
  /** Whether the Play view is currently visible/active */
  isActive: boolean;
  /** Disable Play keyboard shortcuts when a global FretFlow modal is open */
  disableShortcuts: boolean;
  globalMasterVolume: number;
  onAudioActiveChange?: (active: boolean) => void;
}

function isTypingElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

/** Controls that Space/Enter press natively */
function isPressableControl(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    target.matches("button, [role='button'], a[href], summary")
  );
}

export function ScalePlayerView({
  isActive,
  disableShortcuts,
  globalMasterVolume,
  onAudioActiveChange,
}: ScalePlayerViewProps) {
  const { scalePlayerState: state, setScalePlayerState: setState } =
    usePractice();

  // Transient UI states
  const [selectedChordDegree, setSelectedChordDegree] = useState<number>(0);
  const [activePlaybackChord, setActivePlaybackChord] =
    useState<DiatonicChord | null>(null);

  // Drawers / Popovers / Modals / Sandboxes
  const [isScaleDrawerOpen, setIsScaleDrawerOpen] = useState(false);
  const [isJamDialogOpen, setIsJamDialogOpen] = useState(false);
  const [isViewPopoverOpen, setIsViewPopoverOpen] = useState(false);
  const [isProgressionDrawerOpen, setIsProgressionDrawerOpen] = useState(false);
  const [isBeatPopoverOpen, setIsBeatPopoverOpen] = useState(false);
  const [isVoicingPopoverOpen, setIsVoicingPopoverOpen] = useState(false);
  const [isMixerOpen, setIsMixerOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isPlaySettingsOpen, setIsPlaySettingsOpen] = useState(false);
  const [isRiffLabOpen, setIsRiffLabOpen] = useState(false);
  const [isSoloCoachOpen, setIsSoloCoachOpen] = useState(false);

  // Riff Sequencer transient state
  const [isRiffPlaying, setIsRiffPlaying] = useState(false);
  const [activeRiffHighlight, setActiveRiffHighlight] =
    useState<ActiveRiffHighlight | null>(null);
  const riffEngineRef = useRef<RiffSequencerEngine | null>(null);
  const colorResolutionTimerRef = useRef<number | null>(null);

  // Custom progression editor state
  const [editingCustomProg, setEditingCustomProg] =
    useState<CustomProgression | null>(null);

  // Toast message & refs
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const tapTimesRef = useRef<number[]>([]);
  const viewTriggerRef = useRef<HTMLButtonElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Derived music theory objects
  const mainScale = useMemo(() => getScaleById(state.scaleId), [state.scaleId]);
  const activeFretboardScale = useMemo(
    () => (state.jamScaleId ? getScaleById(state.jamScaleId) : mainScale),
    [mainScale, state.jamScaleId],
  );

  const diatonicChords = useMemo(
    () => buildDiatonicChords(state.rootPc, mainScale, state.voicing),
    [mainScale, state.rootPc, state.voicing],
  );

  const safeSelectedDegree = Math.min(
    selectedChordDegree,
    Math.max(0, diatonicChords.length - 1),
  );

  const suggestedProgressions = useMemo(
    () => getSuggestedProgressionsForScale(mainScale, diatonicChords.length),
    [diatonicChords.length, mainScale],
  );

  const activeCustomProgression = useMemo(
    () =>
      state.customProgressions.find(
        (p) => p.id === state.activeProgressionId,
      ) ?? null,
    [state.activeProgressionId, state.customProgressions],
  );

  const isAutoMode = state.activeProgressionId === "auto";

  const activePresetProgression = useMemo(() => {
    if (isAutoMode || activeCustomProgression) return null;
    return (
      suggestedProgressions.find((p) => p.id === state.activeProgressionId) ??
      getProgressionPresetById(state.activeProgressionId) ??
      suggestedProgressions[0] ??
      null
    );
  }, [
    activeCustomProgression,
    isAutoMode,
    state.activeProgressionId,
    suggestedProgressions,
  ]);

  const effectiveTimeSignature =
    activeCustomProgression?.timeSignature ?? state.timeSignature;

  // Build resolved progression slots for playback & collapsed chord bar
  const progressionSlots: ResolvedProgressionSlot[] = useMemo(() => {
    const spec = TIME_SIGNATURE_SPECS[effectiveTimeSignature];
    if (activeCustomProgression) {
      let cursor = 0;
      return activeCustomProgression.steps.map((step) => {
        const chord = resolveCustomStepChord(
          step,
          state.rootPc,
          mainScale,
          state.voicing,
        );
        const slot: ResolvedProgressionSlot = {
          id: step.id,
          chord,
          durationBeats: step.durationBeats,
          startBeat: cursor,
          degreeIndex: step.degreeIndex,
        };
        cursor += step.durationBeats;
        return slot;
      });
    }

    if (activePresetProgression && diatonicChords.length > 0) {
      const beatsPerChord = Math.max(1, state.barsPerChord * spec.beatsPerBar);
      if (
        activePresetProgression.barreFrets &&
        activePresetProgression.barreFrets.length > 0
      ) {
        return activePresetProgression.barreFrets.map((fret, idx) => {
          const chordRootPc = (((state.rootPc + fret) % 12) + 12) % 12 as PitchClass;
          return {
            id: `${activePresetProgression.id}-${idx}`,
            chord: buildDropAPowerChord(chordRootPc, fret, true, -1),
            durationBeats: beatsPerChord,
            startBeat: idx * beatsPerChord,
          };
        });
      }
      return activePresetProgression.degrees.map((deg, idx) => {
        const safeDeg = deg % diatonicChords.length;
        return {
          id: `${activePresetProgression.id}-${idx}`,
          chord: diatonicChords[safeDeg],
          durationBeats: beatsPerChord,
          startBeat: idx * beatsPerChord,
          degreeIndex: safeDeg,
        };
      });
    }

    return [];
  }, [
    activeCustomProgression,
    activePresetProgression,
    diatonicChords,
    effectiveTimeSignature,
    mainScale,
    state.barsPerChord,
    state.rootPc,
    state.voicing,
  ]);

  const progressionName = isAutoMode
    ? "AUTO"
    : activeCustomProgression
      ? activeCustomProgression.name
      : (activePresetProgression?.name ?? "One Five");

  const progressionChordsForJam = useMemo(() => {
    const chords = progressionSlots
      .map((s) => s.chord)
      .filter((c): c is DiatonicChord => c !== null);
    if (chords.length > 0) return chords;
    const selected = diatonicChords[safeSelectedDegree];
    return selected ? [selected] : [];
  }, [diatonicChords, progressionSlots, safeSelectedDegree]);

  const compatibleScales = useMemo(
    () =>
      getCompatibleJamScales(state.rootPc, mainScale, progressionChordsForJam),
    [mainScale, progressionChordsForJam, state.rootPc],
  );

  const handleChordFromPlayback = useCallback(
    (chord: DiatonicChord) => {
      setActivePlaybackChord(chord);
      if (chord.degreeIndex >= 0) {
        setSelectedChordDegree(chord.degreeIndex);
      }
    },
    [],
  );

  // Where "Hear the scale" is fingered for the 3D ball (kept current below,
  // once the active chord's position is known)
  const scaleRunFingeringRef = useRef({
    openMidi: state.tuning.midiNotes as readonly number[],
    maxFret: state.display.fretCount,
    positionStart: 0,
  });
  const resolveScaleRunCells = useCallback(
    (midis: readonly number[]): FretSequenceNote[] | null =>
      fingerMidiSequence({ midis, ...scaleRunFingeringRef.current }),
    [],
  );

  const audio = useScalePlayerAudio({
    rootPc: state.rootPc,
    mainScale,
    activeFretboardScale,
    diatonicChords,
    voicing: state.voicing,
    bassMode: state.bassMode,
    bpm: state.bpm,
    timeSignature: effectiveTimeSignature,
    beatSound: state.beatSound,
    barsPerChord: state.barsPerChord,
    isAutoMode,
    progressionSlots,
    mixer: state.mixer,
    globalMasterVolume,
    onChordChangeFromPlayback: handleChordFromPlayback,
    resolveRunCells: resolveScaleRunCells,
  });

  const { stopFretSequence, togglePlayFretSequence } = audio;

  useEffect(() => {
    onAudioActiveChange?.(audio.isAnyAudioPlaying || isRiffPlaying);
  }, [audio.isAnyAudioPlaying, isRiffPlaying, onAudioActiveChange]);

  // Stop highlighted 3NPS chunk playback if the user leaves Play, changes overlay,
  // or changes the position/scale/root/tuning/fret count.
  useEffect(() => {
    stopFretSequence();
  }, [
    isActive,
    state.display.focusOverlay,
    state.display.chunkAnchorFret,
    state.display.fretCount,
    state.rootPc,
    activeFretboardScale.id,
    state.tuning,
    stopFretSequence,
  ]);

  // Keep RiffSequencerEngine synced with current Play state
  useEffect(() => {
    const cfg = {
      bpm: state.bpm,
      subdivision: state.riffLab.subdivision,
      steps: state.riffLab.steps,
      harmonizerEnabled: state.riffLab.harmonizerEnabled,
      harmonyDirection: state.riffLab.harmonyDirection,
      withDrums: state.riffLab.withDrums,
      beatSound: state.beatSound,
      rootPc: state.rootPc,
      scale: activeFretboardScale,
      tuning: state.tuning,
      maxFrets: state.display.fretCount,
      masterVolume: state.mixer.masterMuted ? 0 : globalMasterVolume,
    };

    if (!riffEngineRef.current) {
      riffEngineRef.current = new RiffSequencerEngine(cfg, (hl) => {
        setActiveRiffHighlight(hl);
        // null = stopped: drop the ball's projected upcoming steps
        if (hl === null) noteTimeline.cancelUpcoming(TIMELINE_RIFF);
      });
      riffEngineRef.current.setScheduleListener(publishRiffSteps);
    } else {
      riffEngineRef.current.updateConfig(cfg);
    }
  }, [
    activeFretboardScale,
    globalMasterVolume,
    state.beatSound,
    state.bpm,
    state.display.fretCount,
    state.mixer.masterMuted,
    state.riffLab,
    state.rootPc,
    state.tuning,
  ]);

  // Stop riff engine when switching away from Play tab or unmounting
  useEffect(() => {
    if (!isActive && isRiffPlaying) {
      riffEngineRef.current?.stop();
      setIsRiffPlaying(false);
      setActiveRiffHighlight(null);
    }
  }, [isActive, isRiffPlaying]);

  useEffect(() => {
    return () => {
      if (colorResolutionTimerRef.current !== null) {
        window.clearTimeout(colorResolutionTimerRef.current);
      }
      riffEngineRef.current?.dispose();
      riffEngineRef.current = null;
    };
  }, []);

  const stopRiffSequencer = useCallback(() => {
    riffEngineRef.current?.stop();
    setIsRiffPlaying(false);
    setActiveRiffHighlight(null);
  }, []);

  const handleToggleRiffPlay = useCallback(() => {
    if (isRiffPlaying) {
      stopRiffSequencer();
      return;
    }
    audio.stopAll();
    riffEngineRef.current?.start();
    setIsRiffPlaying(true);
  }, [audio, isRiffPlaying, stopRiffSequencer]);

  const handleTogglePlayChunkNotes = useCallback(
    (notes: readonly FretSequenceNote[]) => {
      stopRiffSequencer();
      togglePlayFretSequence(notes);
    },
    [stopRiffSequencer, togglePlayFretSequence],
  );

  const handlePreviewRiffStep = useCallback((step: RiffStep) => {
    riffEngineRef.current?.previewStep(step);
  }, []);

  const handleUpdateRiffLab = useCallback(
    (updater: (prev: RiffLabState) => RiffLabState) => {
      setState((prev) => ({
        ...prev,
        riffLab: updater(prev.riffLab),
      }));
    },
    [],
  );

  const handleSelectDropABarrePreset = useCallback(
    (preset: ProgressionPreset, autoPlay = false) => {
      stopRiffSequencer();
      setState((prev) => ({
        ...prev,
        voicing: "power",
        activeProgressionId: preset.id,
        targetDegree: prev.targetDegree === "7" ? "1" : prev.targetDegree,
      }));
      showToast(`Drop Barre: ${preset.name} (${preset.romanLabel})`);
      if (autoPlay) {
        window.setTimeout(() => {
          audio.startProgression();
        }, 25);
      }
    },
    [audio, showToast, stopRiffSequencer],
  );

  const handleHearColorResolution = useCallback(
    (tensionMidi: number, resolveMidi: number) => {
      if (colorResolutionTimerRef.current !== null) {
        window.clearTimeout(colorResolutionTimerRef.current);
      }
      audio.triggerFretNote(tensionMidi);
      colorResolutionTimerRef.current = window.setTimeout(() => {
        audio.triggerFretNote(resolveMidi);
        colorResolutionTimerRef.current = null;
      }, 480);
    },
    [audio],
  );

  // Active chord driving the fretboard highlights
  const activeChord = useMemo(() => {
    if (audio.isProgressionPlaying && activePlaybackChord) {
      return activePlaybackChord;
    }
    return diatonicChords[safeSelectedDegree] ?? diatonicChords[0];
  }, [
    activePlaybackChord,
    audio.isProgressionPlaying,
    diatonicChords,
    safeSelectedDegree,
  ]);

  scaleRunFingeringRef.current = {
    openMidi: state.tuning.midiNotes,
    maxFret: state.display.fretCount,
    positionStart: activeChord
      ? computePositionBoxStart(
          activeChord.rootPc,
          state.tuning.midiNotes,
          state.display.fretCount,
        )
      : 0,
  };

  // Clear stale playback chord override when progression stops
  useEffect(() => {
    if (!audio.isProgressionPlaying) {
      setActivePlaybackChord(null);
    }
  }, [audio.isProgressionPlaying]);

  // Handlers
  const handleSelectChordPad = useCallback(
    (chord: DiatonicChord, options?: { bassOctaveUp?: boolean }) => {
      setSelectedChordDegree(chord.degreeIndex);
      setActivePlaybackChord(null);
      if (!state.hasDismissedStartTip) {
        setState((prev) => ({ ...prev, hasDismissedStartTip: true }));
      }
      audio.triggerChordPad(chord, options);
    },
    [audio, state.hasDismissedStartTip],
  );

  const handleSelectScale = useCallback(
    (nextScaleId: string) => {
      const nextScale = getScaleById(nextScaleId);
      const nextChords = buildDiatonicChords(
        state.rootPc,
        nextScale,
        state.voicing,
      );
      const nextSuggested = getSuggestedProgressionsForScale(
        nextScale,
        nextChords.length,
      );

      setState((prev) => {
        const isCustom = prev.customProgressions.some(
          (p) => p.id === prev.activeProgressionId,
        );
        const isDropBarre = DROP_A_BARRE_PROGRESSIONS.some(
          (p) => p.id === prev.activeProgressionId,
        );
        const keepProg =
          prev.activeProgressionId === "auto" ||
          isCustom ||
          isDropBarre ||
          nextSuggested.some((p) => p.id === prev.activeProgressionId);
        return {
          ...prev,
          scaleId: nextScaleId,
          jamScaleId: null,
          activeProgressionId: keepProg
            ? prev.activeProgressionId
            : (nextSuggested[0]?.id ?? "one-five"),
        };
      });
      setSelectedChordDegree(0);
    },
    [state.rootPc, state.voicing],
  );

  const handleSelectRoot = useCallback((pc: PitchClass) => {
    setState((prev) => ({ ...prev, rootPc: pc }));
  }, []);

  const handleCycleVoicing = useCallback(() => {
    setState((prev) => {
      const next: ChordVoicing =
        prev.voicing === "triad"
          ? "seventh"
          : prev.voicing === "seventh"
            ? "power"
            : prev.voicing === "power"
              ? "drone"
              : "triad";
      return {
        ...prev,
        voicing: next,
        targetDegree:
          next !== "seventh" && prev.targetDegree === "7"
            ? "1"
            : prev.targetDegree,
      };
    });
  }, []);

  const handleChangeVoicing = useCallback((voicing: ChordVoicing) => {
    setState((prev) => ({
      ...prev,
      voicing,
      targetDegree:
        voicing !== "seventh" && prev.targetDegree === "7"
          ? "1"
          : prev.targetDegree,
    }));
  }, []);

  const handleChangeBeatSound = useCallback((beatSound: BeatSoundMode) => {
    setState((prev) => {
      let nextSig = prev.timeSignature;
      if (beatSound === "groove-4-4" || isMetalGrooveId(beatSound)) {
        nextSig = "4/4";
      } else if (beatSound === "groove-6-8") {
        nextSig = "6/8";
      } else if (beatSound === "groove-7-4") {
        nextSig = "7/4";
      }
      return { ...prev, beatSound, timeSignature: nextSig };
    });
  }, []);

  const handleTapTempo = useCallback(() => {
    const now = performance.now();
    const taps = tapTimesRef.current;
    if (taps.length > 0 && now - taps[taps.length - 1] > 2400) {
      tapTimesRef.current = [now];
      return;
    }
    taps.push(now);
    if (taps.length > 6) taps.shift();
    if (taps.length >= 2) {
      let sum = 0;
      for (let i = 1; i < taps.length; i += 1) {
        sum += taps[i] - taps[i - 1];
      }
      const avgMs = sum / (taps.length - 1);
      if (avgMs > 0) {
        const nextBpm = Math.max(60, Math.min(200, Math.round(60000 / avgMs)));
        setState((prev) => ({ ...prev, bpm: nextBpm }));
      }
    }
  }, []);

  const handleSurpriseMe = useCallback(() => {
    const randomRoot = Math.floor(Math.random() * 12) as PitchClass;
    const pool = SCALES.filter((s) => s.featured);
    const pickPool = Math.random() < 0.72 && pool.length > 0 ? pool : SCALES;
    const randomScale =
      pickPool[Math.floor(Math.random() * pickPool.length)] ?? SCALES[0];

    const nextChords = buildDiatonicChords(
      randomRoot,
      randomScale,
      state.voicing,
    );
    const nextSuggested = getSuggestedProgressionsForScale(
      randomScale,
      nextChords.length,
    );

    setState((prev) => ({
      ...prev,
      rootPc: randomRoot,
      scaleId: randomScale.id,
      jamScaleId: null,
      activeProgressionId:
        prev.activeProgressionId === "auto"
          ? "auto"
          : (nextSuggested[0]?.id ?? "one-five"),
    }));
    setSelectedChordDegree(0);
    if (nextChords[0]) {
      audio.triggerChordPad(nextChords[0]);
    }
    showToast(
      `Surprise! ${formatRootName(randomRoot, randomScale)} ${randomScale.name}`,
    );
  }, [audio, showToast, state.voicing]);

  const handleCycleJamScale = useCallback(
    (direction: 1 | -1) => {
      if (compatibleScales.length <= 1) return;
      const currentId = state.jamScaleId ?? mainScale.id;
      const currentIdx = Math.max(
        0,
        compatibleScales.findIndex((s) => s.id === currentId),
      );
      const nextIdx =
        (currentIdx + direction + compatibleScales.length) %
        compatibleScales.length;
      const nextScale = compatibleScales[nextIdx];
      if (!nextScale) return;
      setState((prev) => ({
        ...prev,
        jamScaleId: nextScale.id === mainScale.id ? null : nextScale.id,
      }));
      showToast(
        `Jam scale: ${formatRootName(state.rootPc, nextScale)} ${nextScale.name}`,
      );
    },
    [compatibleScales, mainScale.id, showToast, state.jamScaleId, state.rootPc],
  );

  const handleSelectAuto = useCallback(() => {
    setState((prev) => ({ ...prev, activeProgressionId: "auto" }));
    showToast("Playing random chords");
    window.setTimeout(() => {
      audio.startProgression();
    }, 20);
  }, [audio, showToast]);

  const handleSaveCustomProgression = useCallback(
    (prog: CustomProgression, andPlay: boolean) => {
      audio.stopCustomPreview();
      setState((prev) => {
        const exists = prev.customProgressions.some((p) => p.id === prog.id);
        const nextList = exists
          ? prev.customProgressions.map((p) => (p.id === prog.id ? prog : p))
          : [prog, ...prev.customProgressions];
        return {
          ...prev,
          customProgressions: nextList,
          activeProgressionId: prog.id,
          timeSignature: prog.timeSignature,
        };
      });
      setEditingCustomProg(null);
      setIsProgressionDrawerOpen(false);
      showToast(`Saved "${prog.name}"`);
      if (andPlay) {
        window.setTimeout(() => audio.startProgression(), 30);
      }
    },
    [audio, showToast],
  );

  const handleDeleteCustomProgression = useCallback(
    (id: string) => {
      setState((prev) => {
        const remaining = prev.customProgressions.filter((p) => p.id !== id);
        return {
          ...prev,
          customProgressions: remaining,
          activeProgressionId:
            prev.activeProgressionId === id
              ? (suggestedProgressions[0]?.id ?? "one-five")
              : prev.activeProgressionId,
        };
      });
    },
    [suggestedProgressions],
  );

  const handleUpdateMixer = useCallback((partial: Partial<MixerState>) => {
    setState((prev) => ({
      ...prev,
      mixer: {
        ...prev.mixer,
        ...partial,
        noteMixer: partial.noteMixer
          ? { ...prev.mixer.noteMixer, ...partial.noteMixer }
          : prev.mixer.noteMixer,
      },
    }));
  }, []);

  const handleUpdateDisplay = useCallback(
    (partial: Partial<FretboardDisplaySettings>) => {
      setState((prev) => ({
        ...prev,
        display: { ...prev.display, ...partial },
      }));
    },
    [],
  );

  const anyInternalModalOpen =
    isScaleDrawerOpen ||
    isJamDialogOpen ||
    isProgressionDrawerOpen ||
    isBeatPopoverOpen ||
    isVoicingPopoverOpen ||
    isMixerOpen ||
    isShortcutsOpen ||
    isPlaySettingsOpen ||
    editingCustomProg !== null;

  // How focus last moved: a button reached with Tab should get Space/Enter
  // (press it), while one that kept focus after a click or tap should not, so
  // Space still plays/stops. (:focus-visible can't tell: Chrome turns it on
  // as soon as any key is pressed.)
  const focusedByKeyboardRef = useRef(false);
  useEffect(() => {
    const onPointerDown = () => {
      focusedByKeyboardRef.current = false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Tab") focusedByKeyboardRef.current = true;
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);

  // Complete Play keyboard shortcuts
  useEffect(() => {
    if (!isActive || disableShortcuts) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        isTypingElement(e.target)
      ) {
        return;
      }

      // Allow V / ? / Esc to toggle modals cleanly, pause other shortcuts while modal is open
      if (e.key === "?") {
        e.preventDefault();
        setIsShortcutsOpen((v) => !v);
        return;
      }

      if (anyInternalModalOpen) {
        return;
      }

      if (e.code === "Space" || e.key === "Enter") {
        if (focusedByKeyboardRef.current && isPressableControl(e.target)) return;
        e.preventDefault();
        if (isRiffPlaying) {
          stopRiffSequencer();
        } else {
          audio.toggleProgression();
        }
        return;
      }

      if (e.key >= "1" && e.key <= "7") {
        const idx = Number(e.key) - 1;
        const chord = diatonicChords[idx];
        if (chord) {
          e.preventDefault();
          handleSelectChordPad(chord);
        }
        return;
      }

      if (e.key === "8" || e.key === "9") {
        const idx = e.key === "8" ? 0 : 1;
        const chord = diatonicChords[idx];
        if (chord) {
          e.preventDefault();
          handleSelectChordPad(chord, { bassOctaveUp: true });
        }
        return;
      }

      if (e.key === "0") {
        e.preventDefault();
        stopRiffSequencer();
        audio.stopAll();
        return;
      }

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setState((prev) => ({
          ...prev,
          rootPc: (((prev.rootPc - 1) % 12) + 12) % 12 as PitchClass,
        }));
        return;
      }

      if (e.key === "ArrowRight") {
        e.preventDefault();
        setState((prev) => ({
          ...prev,
          rootPc: ((prev.rootPc + 1) % 12) as PitchClass,
        }));
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === "r") {
        e.preventDefault();
        setIsScaleDrawerOpen(true);
      } else if (lower === "c") {
        e.preventDefault();
        handleCycleJamScale(1);
      } else if (lower === "x") {
        e.preventDefault();
        handleCycleJamScale(-1);
      } else if (lower === "s") {
        e.preventDefault();
        setState((prev) => {
          const nextView: FretboardViewMode =
            prev.display.visibleDegrees !== null
              ? "all"
              : prev.fretboardView === "all"
                ? "safe"
                : prev.fretboardView === "safe"
                  ? "chord"
                  : "all";
          return {
            ...prev,
            fretboardView: nextView,
            display: { ...prev.display, visibleDegrees: null },
          };
        });
      } else if (lower === "t") {
        e.preventDefault();
        handleCycleVoicing();
      } else if (lower === "m") {
        e.preventDefault();
        audio.toggleBeat();
      } else if (lower === "l") {
        e.preventDefault();
        setState((prev) => ({ ...prev, neckLocked: !prev.neckLocked }));
      } else if (lower === "d") {
        e.preventDefault();
        handleSurpriseMe();
      } else if (lower === "v") {
        e.preventDefault();
        setIsMixerOpen((v) => !v);
      } else if (lower === "p") {
        e.preventDefault();
        setState((prev) => ({
          ...prev,
          display: {
            ...prev.display,
            boardView:
              prev.display.boardView === "perspective" ? "flat" : "perspective",
          },
        }));
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    anyInternalModalOpen,
    audio,
    diatonicChords,
    disableShortcuts,
    handleCycleJamScale,
    handleCycleVoicing,
    handleSelectChordPad,
    handleSurpriseMe,
    isActive,
    isRiffPlaying,
    stopRiffSequencer,
  ]);

  const rootDisplayName = formatRootName(state.rootPc, mainScale);
  const jamScaleActive = state.jamScaleId !== null && state.jamScaleId !== mainScale.id;
  const tuningShortLabel = getTuningLabel(state.tuning);
  const targetSubLabel =
    state.targetDegree === "3"
      ? "3rd"
      : state.targetDegree === "5"
        ? "5th"
        : state.targetDegree === "7" && state.voicing === "seventh"
          ? "7th"
          : null;
  const is12Frets = state.display.fretCount === 12;
  const viewButtonLabel = targetSubLabel
    ? is12Frets
      ? `${targetSubLabel} · 12f`
      : targetSubLabel
    : is12Frets
      ? "12 frets"
      : "View";

  return (
    <div className="relative flex flex-col gap-3 md:flex-row md:items-stretch md:gap-4">
      {/* Left utility rail on tablet/desktop (Surprise me, Keyboard shortcuts, Mixer) */}
      <aside
        aria-label="Play quick utilities"
        className="hidden md:flex flex-col justify-end gap-2 pb-1 shrink-0"
      >
        <button
          id="btn-surprise-me"
          type="button"
          onClick={handleSurpriseMe}
          aria-label="Surprise me: random root and scale"
          title="Surprise me: random root and scale (D)"
          className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-800 hover:text-white touch-manipulation"
        >
          <Dices className="h-5 w-5" aria-hidden="true" />
        </button>

        <button
          id="btn-keyboard-shortcuts"
          type="button"
          onClick={() => setIsShortcutsOpen(true)}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
          className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-800 hover:text-white touch-manipulation"
        >
          <Keyboard className="h-5 w-5" aria-hidden="true" />
        </button>

        <button
          id="btn-open-mixer"
          type="button"
          onClick={() => setIsMixerOpen(true)}
          aria-label="Mixer"
          title="Mixer & audio settings (V)"
          className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-800 hover:text-white touch-manipulation"
        >
          <Sliders className="h-5 w-5" aria-hidden="true" />
        </button>
      </aside>

      {/* Main Play workspace column */}
      <div className="min-w-0 flex-1 space-y-3.5">
        {/* Top Control Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Left group: Hear scale, Jam scales, Scale selector, Tuning pill */}
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {/* Hear the scale (Ear button) */}
            <button
              id="btn-hear-scale"
              type="button"
              onClick={audio.toggleHearScale}
              aria-label={
                audio.isHearingScale ? "Stop playing the scale" : "Hear the scale"
              }
              aria-pressed={audio.isHearingScale}
              title={
                audio.isHearingScale
                  ? "Stop playing the scale"
                  : "Hear the scale"
              }
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-colors touch-manipulation ${
                audio.isHearingScale
                  ? "border-blue-400 bg-blue-500 text-white shadow-[0_0_14px_rgba(59,130,246,0.5)]"
                  : "border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800"
              }`}
            >
              {audio.isHearingScale ? (
                <Square className="h-4 w-4 fill-current" aria-hidden="true" />
              ) : (
                <Ear className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {/* Jam scales (Music note button) */}
            <button
              id="btn-jam-scales"
              type="button"
              onClick={() => setIsJamDialogOpen(true)}
              aria-label="Jam scales"
              title="Compatible scales to play over the current progression (C / X)"
              className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors touch-manipulation ${
                jamScaleActive
                  ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800"
              }`}
            >
              <Music className="h-4 w-4 shrink-0" aria-hidden="true" />
              {jamScaleActive && (
                <span className="max-w-[140px] truncate">
                  {formatRootName(state.rootPc, activeFretboardScale)}{" "}
                  {activeFretboardScale.shortName}
                </span>
              )}
            </button>

            {/* Scale Selector Dropdown Pill */}
            <button
              id="btn-scale-selector"
              type="button"
              onClick={() => setIsScaleDrawerOpen(true)}
              aria-label="Select key and scale"
              title="Select root key and scale (R)"
              className="inline-flex h-10 max-w-full items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900 px-4 text-sm font-semibold text-zinc-100 transition-colors hover:border-zinc-700 hover:bg-zinc-800 touch-manipulation"
            >
              <span className="truncate">
                {rootDisplayName} {mainScale.name}
                <span className="hidden sm:inline font-normal text-zinc-400">
                  {" "}
                  – {mainScale.mood}
                </span>
              </span>
              <ChevronDown
                className="h-4 w-4 shrink-0 text-zinc-400"
                aria-hidden="true"
              />
            </button>

            {/* Quick Tuning Selector Pill (e.g. 7-str Drop A) */}
            <button
              id="btn-tuning-pill"
              type="button"
              onClick={() => setIsPlaySettingsOpen(true)}
              aria-label={`Tuning: ${tuningShortLabel}. Click to change tuning`}
              title="Change string count & guitar tuning (4–9 strings, Drop A, Standard, Custom)"
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-400/10 px-3 text-xs font-semibold text-amber-200 transition-colors hover:border-amber-400/60 hover:bg-amber-400/15 touch-manipulation"
            >
              <Guitar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-[150px]">{tuningShortLabel}</span>
            </button>
          </div>

          {/* Right group: 2D / 3D + Chord / Safe / All toggles + View popover button */}
          <div className="flex items-center gap-2">
            {/* Flat 2D diagram / 3D player's view */}
            <div
              role="group"
              aria-label="Fretboard perspective"
              className="inline-flex h-10 items-center rounded-full border border-zinc-800 bg-zinc-900 p-1"
            >
              <button
                id="btn-board-2d"
                type="button"
                aria-pressed={state.display.boardView === "flat"}
                onClick={() => handleUpdateDisplay({ boardView: "flat" })}
                title="Flat fretboard diagram (P)"
                className={`h-8 rounded-full px-3 text-xs font-semibold transition-colors touch-manipulation ${
                  state.display.boardView === "flat"
                    ? "bg-zinc-700/90 text-zinc-100 shadow-sm"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                2D
              </button>
              <button
                id="btn-board-3d"
                type="button"
                aria-pressed={state.display.boardView === "perspective"}
                onClick={() => handleUpdateDisplay({ boardView: "perspective" })}
                title="3D player's view — the neck as you see it on your own guitar (P)"
                className={`h-8 rounded-full px-3 text-xs font-semibold transition-colors touch-manipulation ${
                  state.display.boardView === "perspective"
                    ? "bg-sky-500/20 text-sky-200 shadow-sm"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                3D
              </button>
            </div>

            {/* Chord / Safe / All segmented control */}
            <div
              role="group"
              aria-label="Fretboard view"
              className="inline-flex h-10 items-center rounded-full border border-zinc-800 bg-zinc-900 p-1"
            >
              {(
                [
                  {
                    id: "chord",
                    label: "Chord",
                    title:
                      "Show only active chord tones (1–3–5 in triad, 1–3–5–7 in 7th) (S)",
                  },
                  {
                    id: "safe",
                    label: "Safe",
                    title:
                      "Highlight chord tones and safe passing tones while dimming avoid notes (S)",
                  },
                  {
                    id: "all",
                    label: "All",
                    title:
                      "Show every scale note across the whole neck, colour-coded by degree (S)",
                  },
                ] as const
              ).map((opt) => {
                const active =
                  state.display.visibleDegrees === null &&
                  state.fretboardView === opt.id;
                return (
                  <button
                    key={opt.id}
                    id={`btn-view-${opt.id}`}
                    type="button"
                    aria-pressed={active}
                    title={opt.title}
                    onClick={() =>
                      setState((prev) => ({
                        ...prev,
                        fretboardView: opt.id,
                        display: { ...prev.display, visibleDegrees: null },
                      }))
                    }
                    className={`h-8 rounded-full px-3 text-xs font-semibold transition-colors touch-manipulation ${
                      active
                        ? "bg-zinc-700/90 text-zinc-100 shadow-sm"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* View (Neck display settings) button + popover */}
            <div className="relative">
              <button
                ref={viewTriggerRef}
                id="btn-neck-view"
                type="button"
                onClick={() => setIsViewPopoverOpen((v) => !v)}
                aria-label="Neck display settings"
                aria-expanded={isViewPopoverOpen}
                className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors touch-manipulation ${
                  targetSubLabel || is12Frets || isViewPopoverOpen
                    ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-200"
                    : "border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800"
                }`}
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
                <span>{viewButtonLabel}</span>
              </button>

              <ViewSettingsPopover
                isOpen={isViewPopoverOpen}
                triggerRef={viewTriggerRef}
                labelMode={state.labelMode}
                targetDegree={state.targetDegree}
                fretCount={state.display.fretCount}
                voicing={state.voicing}
                boardView={state.display.boardView}
                perspectiveTilt={state.display.perspectiveTilt}
                showBallIn2D={state.display.showBallIn2D}
                onToggleBallIn2D={(showBallIn2D) =>
                  handleUpdateDisplay({ showBallIn2D })
                }
                onChangePerspectiveTilt={(perspectiveTilt) =>
                  handleUpdateDisplay({ perspectiveTilt })
                }
                onClose={() => setIsViewPopoverOpen(false)}
                onSelectLabelMode={(labelMode) =>
                  setState((prev) => ({ ...prev, labelMode }))
                }
                onSelectTargetDegree={(targetDegree) =>
                  setState((prev) => ({ ...prev, targetDegree }))
                }
                onSelectFretCount={(fretCount) =>
                  handleUpdateDisplay({ fretCount })
                }
              />
            </div>
          </div>
        </div>

        {/* Drop A Mirror, Riff Lab, Solo Coach & Anti-Overload Focus Bar */}
        <FretboardFocusBar
          rootPc={state.rootPc}
          activeScale={activeFretboardScale}
          activeChord={activeChord}
          voicing={state.voicing}
          targetDegree={state.targetDegree}
          fretboardView={state.fretboardView}
          tuning={state.tuning}
          display={state.display}
          isRiffLabOpen={isRiffLabOpen}
          isRiffPlaying={isRiffPlaying}
          isSoloCoachOpen={isSoloCoachOpen}
          isPlayingChunkNotes={audio.isPlayingFretSequence}
          hearingCell={audio.hearingCell}
          onToggleRiffLab={() => setIsRiffLabOpen((v) => !v)}
          onToggleSoloCoach={() =>
            setIsSoloCoachOpen((open) => {
              const next = !open;
              if (next && !state.display.showColorTargets) {
                handleUpdateDisplay({ showColorTargets: true });
              }
              return next;
            })
          }
          onTogglePlayChunkNotes={handleTogglePlayChunkNotes}
          onUpdateDisplay={handleUpdateDisplay}
        />

        {/* Solo Phrase Prompts & Color-Note Targeter Coaching Strip */}
        {isSoloCoachOpen && (
          <SoloCoachStrip
            rootPc={state.rootPc}
            activeScale={activeFretboardScale}
            tuning={state.tuning}
            display={state.display}
            bpm={state.bpm}
            isBackingPlaying={
              audio.isProgressionPlaying || audio.isBeatPlaying || isRiffPlaying
            }
            onUpdateDisplay={handleUpdateDisplay}
            onHearColorResolution={handleHearColorResolution}
            onClose={() => setIsSoloCoachOpen(false)}
          />
        )}

        {/* Interactive 7-Degree Colour Legend & Filter Bar */}
        {activeChord && (
          <DegreeFilterBar
            rootPc={state.rootPc}
            activeScale={activeFretboardScale}
            activeChord={activeChord}
            voicing={state.voicing}
            targetDegree={state.targetDegree}
            fretboardView={state.fretboardView}
            display={state.display}
            onSelectFilter={(
              nextView: FretboardViewMode,
              nextVisibleDegrees: ScaleDegree[] | null,
            ) =>
              setState((prev) => ({
                ...prev,
                fretboardView: nextView,
                display: {
                  ...prev.display,
                  visibleDegrees: nextVisibleDegrees,
                },
              }))
            }
            onSelectDegreeReference={(degreeReference) =>
              handleUpdateDisplay({ degreeReference })
            }
          />
        )}

        {/* Interactive Multi-String Fretboard (flat 2D diagram or 3D player's view) */}
        {activeChord &&
          (() => {
            const fretboardProps = {
              rootPc: state.rootPc,
              activeScale: activeFretboardScale,
              activeChord,
              tuning: state.tuning,
              voicing: state.voicing,
              fretboardView: state.fretboardView,
              labelMode: state.labelMode,
              targetDegree: state.targetDegree,
              neckLocked: state.neckLocked,
              display: state.display,
              hearingMidi: audio.hearingMidi,
              hearingCell: audio.hearingCell,
              flashedMidi: audio.flashedMidi,
              activeRiffHighlight,
              onToggleNeckLock: () =>
                setState((prev) => ({ ...prev, neckLocked: !prev.neckLocked })),
              onPlayFretNote: audio.triggerFretNote,
            };
            return state.display.boardView === "perspective" ? (
              <Suspense fallback={<Fretboard {...fretboardProps} />}>
                <Fretboard3D
                  {...fretboardProps}
                  tiltDeg={state.display.perspectiveTilt}
                  isPlayingSequence={audio.isPlayingFretSequence}
                  onPlayPositionRun={handleTogglePlayChunkNotes}
                  onUnsupported={() => {
                    handleUpdateDisplay({ boardView: "flat" });
                    showToast("3D view isn't supported on this device");
                  }}
                />
              </Suspense>
            ) : (
              <Fretboard {...fretboardProps} />
            );
          })()}

        {/* Pedal-Point Riff Builder + Diatonic 3rd Harmonizer + 1-Finger Barres */}
        {isRiffLabOpen && (
          <RiffSandboxPanel
            riffLab={state.riffLab}
            rootPc={state.rootPc}
            activeScale={activeFretboardScale}
            tuning={state.tuning}
            maxFrets={state.display.fretCount}
            bpm={state.bpm}
            isPlaying={isRiffPlaying}
            activeHighlight={activeRiffHighlight}
            activeProgressionId={state.activeProgressionId}
            onUpdateRiffLab={handleUpdateRiffLab}
            onTogglePlay={handleToggleRiffPlay}
            onPreviewStep={handlePreviewRiffStep}
            onSelectDropABarrePreset={handleSelectDropABarrePreset}
            onClose={() => {
              stopRiffSequencer();
              setIsRiffLabOpen(false);
            }}
          />
        )}

        {/* Bottom Diatonic Chord Pads + Progression / Beat / Voicing Cards */}
        {activeChord && (
          <ChordDeck
            diatonicChords={diatonicChords}
            selectedChordDegree={safeSelectedDegree}
            activeChord={activeChord}
            tuning={state.tuning}
            isProgressionPlaying={audio.isProgressionPlaying}
            isAutoMode={isAutoMode}
            progressionSlots={progressionSlots}
            activeSlotIndex={audio.activeSlotIndex}
            slotProgress={audio.slotProgress}
            progressionName={progressionName}
            voicing={state.voicing}
            bpm={state.bpm}
            timeSignature={effectiveTimeSignature}
            beatSound={state.beatSound}
            isBeatPlaying={audio.isBeatPlaying}
            activeBeatInBar={audio.activeBeatInBar}
            showStartTip={state.display.showTips && !state.hasDismissedStartTip}
            onSelectChordPad={(chord) => {
              stopRiffSequencer();
              handleSelectChordPad(chord);
            }}
            onToggleProgression={() => {
              stopRiffSequencer();
              audio.toggleProgression();
            }}
            onOpenProgressionDrawer={() => setIsProgressionDrawerOpen(true)}
            onToggleBeat={() => {
              stopRiffSequencer();
              audio.toggleBeat();
            }}
            onOpenBeatPopover={() => setIsBeatPopoverOpen(true)}
            onCycleVoicing={handleCycleVoicing}
            onOpenVoicingPopover={() => setIsVoicingPopoverOpen(true)}
          />
        )}

        {/* Mobile utility bar (Surprise me, Shortcuts, Mixer) — phones only (<md) */}
        <div className="flex md:hidden items-center justify-between gap-2 pt-1 pb-2">
          <button
            type="button"
            onClick={handleSurpriseMe}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 text-xs font-medium text-zinc-200 touch-manipulation"
          >
            <Dices className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            Surprise me
          </button>
          <button
            type="button"
            onClick={() => setIsMixerOpen(true)}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 text-xs font-medium text-zinc-200 touch-manipulation"
          >
            <Sliders className="h-4 w-4 text-amber-400" aria-hidden="true" />
            Mixer
          </button>
          <button
            type="button"
            onClick={() => setIsShortcutsOpen(true)}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 touch-manipulation"
            aria-label="Keyboard shortcuts"
          >
            <Keyboard className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Transient Toast Banner */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-24 lg:bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full border border-emerald-400/40 bg-zinc-900/95 px-4 py-2 text-xs font-semibold text-emerald-200 shadow-2xl backdrop-blur-md animate-slide-up"
        >
          {toastMessage}
        </div>
      )}

      {/* Drawers, Popovers & Modals */}
      <ScaleSelectorDrawer
        isOpen={isScaleDrawerOpen}
        rootPc={state.rootPc}
        scaleId={state.scaleId}
        onClose={() => setIsScaleDrawerOpen(false)}
        onSelectRoot={handleSelectRoot}
        onSelectScale={handleSelectScale}
      />

      <JamScalesDialog
        isOpen={isJamDialogOpen}
        rootPc={state.rootPc}
        mainScale={mainScale}
        activeJamScaleId={state.jamScaleId}
        progressionName={progressionName}
        compatibleScales={compatibleScales}
        onClose={() => setIsJamDialogOpen(false)}
        onSelectJamScale={(jamScaleId) =>
          setState((prev) => ({ ...prev, jamScaleId }))
        }
      />

      <ProgressionDrawer
        isOpen={isProgressionDrawerOpen}
        rootPc={state.rootPc}
        mainScale={mainScale}
        diatonicChords={diatonicChords}
        suggestedProgressions={suggestedProgressions}
        customProgressions={state.customProgressions}
        activeProgressionId={state.activeProgressionId}
        onClose={() => setIsProgressionDrawerOpen(false)}
        onSelectProgression={(id) =>
          setState((prev) => ({ ...prev, activeProgressionId: id }))
        }
        onSelectDropABarrePreset={(preset) =>
          handleSelectDropABarrePreset(preset, false)
        }
        onSelectAuto={handleSelectAuto}
        onNewCustom={() => {
          setIsProgressionDrawerOpen(false);
          setEditingCustomProg(
            createBlankCustomProgression(state.timeSignature),
          );
        }}
        onEditCustom={(prog) => {
          setIsProgressionDrawerOpen(false);
          setEditingCustomProg(prog);
        }}
        onEditCopyOfPreset={(preset: ProgressionPreset) => {
          setIsProgressionDrawerOpen(false);
          setEditingCustomProg(
            createCustomProgressionFromPreset(
              preset,
              state.timeSignature,
              state.barsPerChord,
              state.scaleId,
              state.voicing,
              state.rootPc,
            ),
          );
        }}
        onDeleteCustom={handleDeleteCustomProgression}
      />

      {editingCustomProg && (
        <CustomProgressionEditor
          isOpen={true}
          initialProgression={editingCustomProg}
          rootPc={state.rootPc}
          mainScale={mainScale}
          defaultVoicing={state.voicing}
          bpm={state.bpm}
          isPreviewing={audio.isPreviewingCustom}
          onClose={() => {
            audio.stopCustomPreview();
            setEditingCustomProg(null);
          }}
          onOpenBeatSettings={() => setIsBeatPopoverOpen(true)}
          onTogglePreview={audio.togglePreviewCustomProgression}
          onSave={handleSaveCustomProgression}
        />
      )}

      <BeatSettingsPopover
        isOpen={isBeatPopoverOpen}
        isBeatPlaying={audio.isBeatPlaying}
        beatSound={state.beatSound}
        bpm={state.bpm}
        timeSignature={effectiveTimeSignature}
        barsPerChord={state.barsPerChord}
        onClose={() => setIsBeatPopoverOpen(false)}
        onToggleBeat={audio.toggleBeat}
        onChangeBeatSound={handleChangeBeatSound}
        onChangeBpm={(bpm) => setState((prev) => ({ ...prev, bpm }))}
        onTapTempo={handleTapTempo}
        onChangeTimeSignature={(timeSignature) =>
          setState((prev) => ({
            ...prev,
            timeSignature,
            beatSound:
              (prev.beatSound === "groove-4-4" ||
                isMetalGrooveId(prev.beatSound)) &&
              timeSignature !== "4/4"
                ? "click"
                : prev.beatSound === "groove-6-8" && timeSignature !== "6/8"
                  ? "click"
                  : prev.beatSound === "groove-7-4" && timeSignature !== "7/4"
                    ? "click"
                    : prev.beatSound,
          }))
        }
        onChangeBarsPerChord={(barsPerChord) =>
          setState((prev) => ({ ...prev, barsPerChord }))
        }
      />

      <VoicingSettingsPopover
        isOpen={isVoicingPopoverOpen}
        voicing={state.voicing}
        bassMode={state.bassMode}
        onClose={() => setIsVoicingPopoverOpen(false)}
        onChangeVoicing={handleChangeVoicing}
        onChangeBassMode={(bassMode) =>
          setState((prev) => ({ ...prev, bassMode }))
        }
      />

      <MixerPanel
        isOpen={isMixerOpen}
        mixer={state.mixer}
        onClose={() => setIsMixerOpen(false)}
        onUpdateMixer={handleUpdateMixer}
        onResetLevels={() =>
          handleUpdateMixer({
            chordsDb: DEFAULT_MIXER_STATE.chordsDb,
            fretboardDb: DEFAULT_MIXER_STATE.fretboardDb,
            beatDb: DEFAULT_MIXER_STATE.beatDb,
            masterDb: DEFAULT_MIXER_STATE.masterDb,
            chordsMuted: false,
            fretboardMuted: false,
            beatMuted: false,
            masterMuted: false,
            reverbMix: DEFAULT_MIXER_STATE.reverbMix,
            reverbDecay: DEFAULT_MIXER_STATE.reverbDecay,
            noteMixer: { ...DEFAULT_MIXER_STATE.noteMixer },
          })
        }
        onOpenAllSettings={() => setIsPlaySettingsOpen(true)}
      />

      <KeyboardShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      <PlaySettingsModal
        isOpen={isPlaySettingsOpen}
        tuning={state.tuning}
        display={state.display}
        mixer={state.mixer}
        onClose={() => setIsPlaySettingsOpen(false)}
        onUpdateTuning={(tuning) => setState((prev) => ({ ...prev, tuning }))}
        onUpdateDisplay={handleUpdateDisplay}
        onUpdateMixer={handleUpdateMixer}
        onReplayGuide={() =>
          setState((prev) => ({
            ...prev,
            hasDismissedStartTip: false,
            display: { ...prev.display, showTips: true },
          }))
        }
        onTestStringMidi={audio.triggerFretNote}
      />
    </div>
  );
}
