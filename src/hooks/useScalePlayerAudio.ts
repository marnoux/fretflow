import { useCallback, useEffect, useRef, useState } from "react";
import type {
  BassMode,
  BeatSoundMode,
  ChordVoicing,
  CustomProgression,
  DiatonicChord,
  MixerState,
  PitchClass,
  PlayTimeSignature,
  ScaleDefinition,
} from "../types/scalePlayer";
import {
  TIME_SIGNATURE_SPECS,
  resolveCustomStepChord,
} from "../utils/musicTheory";
import { ScaleAudioEngine } from "../utils/scaleAudioEngine";
import {
  audioTimeToTimeline,
  noteTimeline,
} from "../utils/noteTimeline";
import { signalPracticeActivity } from "./useFeatureTracking";

/** Timeline sources published by this hook (for the 3D board's ball) */
const TIMELINE_FRET_SEQ = "fret-seq";
const TIMELINE_SCALE_RUN = "scale-run";

export interface ResolvedProgressionSlot {
  id: string;
  chord: DiatonicChord | null; // null = silence
  durationBeats: number;
  startBeat: number;
  degreeIndex?: number;
}

export interface FretSequenceNote {
  stringIndex: number;
  fret: number;
  midi: number;
  velocity?: number;
}

export interface HearingFretCell {
  stringIndex: number;
  fret: number;
  midi: number;
}

export interface UseScalePlayerAudioParams {
  rootPc: PitchClass;
  mainScale: ScaleDefinition;
  activeFretboardScale: ScaleDefinition;
  diatonicChords: DiatonicChord[];
  voicing: ChordVoicing;
  bassMode: BassMode;
  bpm: number;
  timeSignature: PlayTimeSignature;
  beatSound: BeatSoundMode;
  barsPerChord: number;
  isAutoMode: boolean;
  progressionSlots: ResolvedProgressionSlot[];
  mixer: MixerState;
  globalMasterVolume: number;
  onChordChangeFromPlayback: (chord: DiatonicChord, slotIndex: number) => void;
  /**
   * Optional: places a pitch-only run (e.g. "Hear the scale") on exact
   * string/fret cells so the 3D board's ball can follow it.
   */
  resolveRunCells?: (midis: readonly number[]) => FretSequenceNote[] | null;
}

const SCHEDULE_AHEAD_SEC = 0.11;
const LOOKAHEAD_MS = 25;

export function useScalePlayerAudio(params: UseScalePlayerAudioParams) {
  const {
    rootPc,
    mainScale,
    activeFretboardScale,
    diatonicChords,
    voicing,
    bassMode,
    bpm,
    timeSignature,
    beatSound,
    barsPerChord,
    isAutoMode,
    progressionSlots,
    mixer,
    globalMasterVolume,
    onChordChangeFromPlayback,
    resolveRunCells,
  } = params;

  const engineRef = useRef<ScaleAudioEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new ScaleAudioEngine(mixer);
  }

  const [isBeatPlaying, setIsBeatPlaying] = useState(false);
  const [isProgressionPlaying, setIsProgressionPlaying] = useState(false);
  const [isHearingScale, setIsHearingScale] = useState(false);
  const [isPlayingFretSequence, setIsPlayingFretSequence] = useState(false);
  const [isPreviewingCustom, setIsPreviewingCustom] = useState(false);

  const [activeBeatInBar, setActiveBeatInBar] = useState<number>(-1);
  const [activeSlotIndex, setActiveSlotIndex] = useState<number>(0);
  const [slotProgress, setSlotProgress] = useState<number>(0);
  const [hearingMidi, setHearingMidi] = useState<number | null>(null);
  const [hearingCell, setHearingCell] = useState<HearingFretCell | null>(null);
  const [flashedMidi, setFlashedMidi] = useState<number | null>(null);

  // Latest state refs for lookahead scheduler
  const rootPcRef = useRef(rootPc);
  const mainScaleRef = useRef(mainScale);
  const diatonicChordsRef = useRef(diatonicChords);
  const voicingRef = useRef(voicing);
  const bassModeRef = useRef(bassMode);
  const bpmRef = useRef(bpm);
  const timeSignatureRef = useRef(timeSignature);
  const beatSoundRef = useRef(beatSound);
  const barsPerChordRef = useRef(barsPerChord);
  const isAutoModeRef = useRef(isAutoMode);
  const slotsRef = useRef(progressionSlots);
  const onChordCallbackRef = useRef(onChordChangeFromPlayback);
  const resolveRunCellsRef = useRef(resolveRunCells);
  resolveRunCellsRef.current = resolveRunCells;

  useEffect(() => {
    rootPcRef.current = rootPc;
  }, [rootPc]);
  useEffect(() => {
    mainScaleRef.current = mainScale;
  }, [mainScale]);
  useEffect(() => {
    diatonicChordsRef.current = diatonicChords;
  }, [diatonicChords]);
  useEffect(() => {
    voicingRef.current = voicing;
  }, [voicing]);
  useEffect(() => {
    bassModeRef.current = bassMode;
  }, [bassMode]);
  useEffect(() => {
    bpmRef.current = bpm;
  }, [bpm]);
  useEffect(() => {
    timeSignatureRef.current = timeSignature;
  }, [timeSignature]);
  useEffect(() => {
    beatSoundRef.current = beatSound;
  }, [beatSound]);
  useEffect(() => {
    barsPerChordRef.current = barsPerChord;
  }, [barsPerChord]);
  useEffect(() => {
    isAutoModeRef.current = isAutoMode;
  }, [isAutoMode]);
  useEffect(() => {
    slotsRef.current = progressionSlots;
  }, [progressionSlots]);
  useEffect(() => {
    onChordCallbackRef.current = onChordChangeFromPlayback;
  }, [onChordChangeFromPlayback]);

  // Apply mixer updates live
  useEffect(() => {
    engineRef.current?.applyMixer(mixer, globalMasterVolume);
  }, [mixer, globalMasterVolume]);

  // Scheduler refs
  const beatRunningRef = useRef(false);
  const progRunningRef = useRef(false);
  const hearingRunningRef = useRef(false);
  const fretSeqRunningRef = useRef(false);
  const fretSeqNotesRef = useRef<FretSequenceNote[]>([]);
  const fretSeqIndexRef = useRef(0);
  const fretSeqNextTimeRef = useRef(0);
  const fretSeqSchedulerRef = useRef<number | null>(null);
  const fretSeqVisualTimersRef = useRef<Set<number>>(new Set());
  const schedulerTimerRef = useRef<number | null>(null);
  const visualTimersRef = useRef<Set<number>>(new Set());
  const scalePreviewTimersRef = useRef<Set<number>>(new Set());
  const flashTimerRef = useRef<number | null>(null);

  // Transport state (in half-beat ticks so 8th-note grooves work cleanly in /4 meters)
  const nextTickTimeRef = useRef<number>(0);
  const tickCountRef = useRef<number>(0);
  const lastAutoDegreeRef = useRef<number>(-1);

  // Smooth progress animation ref
  const slotWindowRef = useRef<{
    startPerfMs: number;
    durationMs: number;
  } | null>(null);
  const rafRef = useRef<number | null>(null);

  // Custom editor preview refs
  const previewTimersRef = useRef<Set<number>>(new Set());
  const previewRunningRef = useRef(false);

  const scaleRootBassMidi = useCallback((pc: PitchClass) => {
    return pc >= 9 ? 24 + pc : 36 + pc;
  }, []);

  const clearVisualTimers = useCallback(() => {
    visualTimersRef.current.forEach((id) => window.clearTimeout(id));
    visualTimersRef.current.clear();
  }, []);

  const stopScalePreview = useCallback(() => {
    const wasRunning = hearingRunningRef.current;
    hearingRunningRef.current = false;
    scalePreviewTimersRef.current.forEach((id) => window.clearTimeout(id));
    scalePreviewTimersRef.current.clear();
    if (wasRunning) {
      engineRef.current?.stopScalePreviewAudio();
      noteTimeline.cancelUpcoming(TIMELINE_SCALE_RUN);
    }
    setIsHearingScale(false);
    setHearingMidi(null);
  }, []);

  const stopFretSequence = useCallback(() => {
    const wasRunning = fretSeqRunningRef.current;
    fretSeqRunningRef.current = false;
    fretSeqNotesRef.current = [];
    fretSeqIndexRef.current = 0;
    if (fretSeqSchedulerRef.current !== null) {
      window.clearTimeout(fretSeqSchedulerRef.current);
      fretSeqSchedulerRef.current = null;
    }
    fretSeqVisualTimersRef.current.forEach((id) => window.clearTimeout(id));
    fretSeqVisualTimersRef.current.clear();
    if (wasRunning) {
      engineRef.current?.stopScalePreviewAudio();
      noteTimeline.cancelUpcoming(TIMELINE_FRET_SEQ);
    }
    setIsPlayingFretSequence(false);
    setHearingCell(null);
  }, []);

  const stopCustomPreview = useCallback(() => {
    previewRunningRef.current = false;
    previewTimersRef.current.forEach((id) => window.clearTimeout(id));
    previewTimersRef.current.clear();
    engineRef.current?.stopAllChords();
    setIsPreviewingCustom(false);
  }, []);

  // Animate progress bar smoothly while progression plays
  useEffect(() => {
    if (!isProgressionPlaying) {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      setSlotProgress(0);
      return;
    }

    const tickProgress = () => {
      const win = slotWindowRef.current;
      if (win && win.durationMs > 0) {
        const elapsed = performance.now() - win.startPerfMs;
        setSlotProgress(Math.max(0, Math.min(1, elapsed / win.durationMs)));
      }
      rafRef.current = window.requestAnimationFrame(tickProgress);
    };
    rafRef.current = window.requestAnimationFrame(tickProgress);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isProgressionPlaying]);

  const scheduleTick = useCallback(
    (globalHalfBeat: number, scheduledTime: number) => {
      const engine = engineRef.current;
      const ctx = engine?.getContext();
      if (!engine || !ctx) {
        return;
      }

      const sig = timeSignatureRef.current;
      const spec = TIME_SIGNATURE_SPECS[sig];
      const beatDurationSec =
        (60 / Math.max(40, Math.min(240, bpmRef.current))) *
        spec.beatQuarterMultiplier;

      const isSubdivisionHalf = globalHalfBeat % 2 === 1;
      const globalBeat = Math.floor(globalHalfBeat / 2);
      const beatInBar = globalBeat % spec.beatsPerBar;

      // 1. Beat / Groove sound
      if (beatRunningRef.current) {
        engine.scheduleBeatPulse(
          scheduledTime,
          beatInBar,
          isSubdivisionHalf,
          sig,
          beatSoundRef.current,
          beatDurationSec / 2,
        );
      }

      // Sync visual beat pulse
      if (!isSubdivisionHalf && (beatRunningRef.current || progRunningRef.current)) {
        const delayMs = Math.max(0, (scheduledTime - ctx.currentTime) * 1000);
        const timerId = window.setTimeout(() => {
          visualTimersRef.current.delete(timerId);
          if (beatRunningRef.current || progRunningRef.current) {
            setActiveBeatInBar(beatInBar);
          }
        }, delayMs);
        visualTimersRef.current.add(timerId);
      }

      // 2. Progression chord triggers (always on integer beat boundaries)
      if (!isSubdivisionHalf && progRunningRef.current) {
        const chords = diatonicChordsRef.current;
        if (isAutoModeRef.current && chords.length > 0) {
          const beatsPerChord = Math.max(1, barsPerChordRef.current * spec.beatsPerBar);
          if (globalBeat % beatsPerChord === 0) {
            // Pick random chord avoiding immediate repeat when possible
            let nextIdx = Math.floor(Math.random() * chords.length);
            if (chords.length > 1 && nextIdx === lastAutoDegreeRef.current) {
              nextIdx = (nextIdx + 1 + Math.floor(Math.random() * (chords.length - 1))) % chords.length;
            }
            lastAutoDegreeRef.current = nextIdx;
            const chosenChord = chords[nextIdx];
            const chordDurationSec = Math.max(0.35, beatsPerChord * beatDurationSec * 0.96);

            engine.playChord(chosenChord, {
              bassMode: bassModeRef.current,
              scaleRootMidi: scaleRootBassMidi(rootPcRef.current),
              time: scheduledTime,
              duration: chordDurationSec,
              stopPrevious: true,
            });

            const delayMs = Math.max(0, (scheduledTime - ctx.currentTime) * 1000);
            const durationMs = beatsPerChord * beatDurationSec * 1000;
            const timerId = window.setTimeout(() => {
              visualTimersRef.current.delete(timerId);
              if (!progRunningRef.current) return;
              setActiveSlotIndex(nextIdx);
              slotWindowRef.current = {
                startPerfMs: performance.now(),
                durationMs,
              };
              onChordCallbackRef.current(chosenChord, nextIdx);
            }, delayMs);
            visualTimersRef.current.add(timerId);
          }
        } else {
          const slots = slotsRef.current;
          const totalBeats = slots.reduce((acc, s) => acc + s.durationBeats, 0);
          if (totalBeats > 0) {
            const beatInLoop = globalBeat % totalBeats;
            const slotIdx = slots.findIndex((s) => s.startBeat === beatInLoop);
            if (slotIdx !== -1) {
              const slot = slots[slotIdx];
              const chordDurationSec = Math.max(
                0.25,
                slot.durationBeats * beatDurationSec * 0.96,
              );

              if (slot.chord) {
                engine.playChord(slot.chord, {
                  bassMode: bassModeRef.current,
                  scaleRootMidi: scaleRootBassMidi(rootPcRef.current),
                  time: scheduledTime,
                  duration: chordDurationSec,
                  stopPrevious: true,
                });
              } else {
                engine.stopAllChords();
              }

              const delayMs = Math.max(0, (scheduledTime - ctx.currentTime) * 1000);
              const durationMs = slot.durationBeats * beatDurationSec * 1000;
              const timerId = window.setTimeout(() => {
                visualTimersRef.current.delete(timerId);
                if (!progRunningRef.current) return;
                setActiveSlotIndex(slotIdx);
                slotWindowRef.current = {
                  startPerfMs: performance.now(),
                  durationMs,
                };
                if (slot.chord) {
                  onChordCallbackRef.current(slot.chord, slotIdx);
                }
              }, delayMs);
              visualTimersRef.current.add(timerId);
            }
          }
        }
      }
    },
    [scaleRootBassMidi],
  );

  const runLookahead = useCallback(() => {
    const engine = engineRef.current;
    const ctx = engine?.getContext();
    if (!ctx || (!beatRunningRef.current && !progRunningRef.current)) {
      return;
    }

    if (nextTickTimeRef.current < ctx.currentTime - 0.3) {
      nextTickTimeRef.current = ctx.currentTime + 0.04;
    }

    while (nextTickTimeRef.current < ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      scheduleTick(tickCountRef.current, nextTickTimeRef.current);

      const sig = timeSignatureRef.current;
      const spec = TIME_SIGNATURE_SPECS[sig];
      const halfBeatSec =
        ((60 / Math.max(40, Math.min(240, bpmRef.current))) *
          spec.beatQuarterMultiplier) /
        2;

      nextTickTimeRef.current += halfBeatSec;
      tickCountRef.current += 1;
    }

    schedulerTimerRef.current = window.setTimeout(runLookahead, LOOKAHEAD_MS);
  }, [scheduleTick]);

  const ensureSchedulerRunning = useCallback(() => {
    const engine = engineRef.current;
    const ctx = engine?.unlock();
    if (!ctx) {
      return;
    }
    if (schedulerTimerRef.current === null) {
      tickCountRef.current = 0;
      nextTickTimeRef.current = ctx.currentTime + 0.04;
      runLookahead();
    }
  }, [runLookahead]);

  const stopSchedulerIfIdle = useCallback(() => {
    if (!beatRunningRef.current && !progRunningRef.current) {
      if (schedulerTimerRef.current !== null) {
        window.clearTimeout(schedulerTimerRef.current);
        schedulerTimerRef.current = null;
      }
      clearVisualTimers();
      setActiveBeatInBar(-1);
      slotWindowRef.current = null;
    }
  }, [clearVisualTimers]);

  const startBeat = useCallback(() => {
    stopCustomPreview();
    beatRunningRef.current = true;
    setIsBeatPlaying(true);
    ensureSchedulerRunning();
  }, [ensureSchedulerRunning, stopCustomPreview]);

  const stopBeat = useCallback(() => {
    beatRunningRef.current = false;
    setIsBeatPlaying(false);
    stopSchedulerIfIdle();
  }, [stopSchedulerIfIdle]);

  const toggleBeat = useCallback(() => {
    if (beatRunningRef.current) {
      stopBeat();
    } else {
      startBeat();
    }
  }, [startBeat, stopBeat]);

  const startProgression = useCallback(() => {
    stopCustomPreview();
    stopScalePreview();
    stopFretSequence();
    progRunningRef.current = true;
    setIsProgressionPlaying(true);
    // Reset phase cleanly when starting progression from stop
    if (!beatRunningRef.current) {
      tickCountRef.current = 0;
      const ctx = engineRef.current?.unlock();
      if (ctx) {
        nextTickTimeRef.current = ctx.currentTime + 0.04;
      }
    } else {
      // Align next chord immediately on the next bar or now
      const spec = TIME_SIGNATURE_SPECS[timeSignatureRef.current];
      const currentBeat = Math.floor(tickCountRef.current / 2);
      const rem = currentBeat % spec.beatsPerBar;
      if (rem !== 0) {
        tickCountRef.current = 0;
      }
    }
    ensureSchedulerRunning();
  }, [ensureSchedulerRunning, stopCustomPreview, stopFretSequence, stopScalePreview]);

  const stopProgression = useCallback(() => {
    progRunningRef.current = false;
    setIsProgressionPlaying(false);
    slotWindowRef.current = null;
    setSlotProgress(0);
    engineRef.current?.stopAllChords();
    stopSchedulerIfIdle();
  }, [stopSchedulerIfIdle]);

  const toggleProgression = useCallback(() => {
    if (progRunningRef.current) {
      stopProgression();
    } else {
      startProgression();
    }
  }, [startProgression, stopProgression]);

  const stopAll = useCallback(() => {
    beatRunningRef.current = false;
    progRunningRef.current = false;
    setIsBeatPlaying(false);
    setIsProgressionPlaying(false);
    slotWindowRef.current = null;
    setSlotProgress(0);
    stopScalePreview();
    stopFretSequence();
    stopCustomPreview();
    engineRef.current?.stopAllChords();
    stopSchedulerIfIdle();
  }, [stopCustomPreview, stopFretSequence, stopScalePreview, stopSchedulerIfIdle]);

  /**
   * Plays a single chord pad interactively.
   */
  const triggerChordPad = useCallback(
    (chord: DiatonicChord, options?: { bassOctaveUp?: boolean }) => {
      signalPracticeActivity("play");
      engineRef.current?.playChord(chord, {
        bassMode: bassModeRef.current,
        scaleRootMidi: scaleRootBassMidi(rootPcRef.current),
        bassOctaveUp: options?.bassOctaveUp,
        duration: 2.3,
        stopPrevious: true,
      });
    },
    [scaleRootBassMidi],
  );

  /**
   * Plays a single clicked fretboard note and briefly flashes its halo.
   */
  const triggerFretNote = useCallback((midi: number) => {
    signalPracticeActivity("play");
    engineRef.current?.playFretNote(midi, { duration: 1.1 });
    setFlashedMidi(midi);
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setFlashedMidi(null);
    }, 340);
  }, []);

  /**
   * "Hear the scale" — plays ascending + octave root of the active fretboard scale
   * with audio-synced halo highlights on the fretboard.
   */
  const toggleHearScale = useCallback(() => {
    if (hearingRunningRef.current) {
      stopScalePreview();
      return;
    }

    const ctx = engineRef.current?.unlock();
    if (!ctx) {
      return;
    }

    stopFretSequence();
    stopScalePreview();
    hearingRunningRef.current = true;
    setIsHearingScale(true);

    // Base octave around MIDI 45..56 (A2..G#3) so it sits cleanly on the guitar neck
    const baseMidi = 48 + rootPc;
    const ascending = [
      ...activeFretboardScale.intervals.map((i) => baseMidi + i),
      baseMidi + 12,
    ];
    // Play ascending then descending back to root
    const sequence = [...ascending, ...ascending.slice(0, -1).reverse()];
    const stepSec = Math.max(0.2, Math.min(0.42, 60 / bpmRef.current / 1.5));
    const startAt = ctx.currentTime + 0.04;

    sequence.forEach((midi, idx) => {
      const noteTime = startAt + idx * stepSec;
      engineRef.current?.playFretNote(midi, {
        time: noteTime,
        duration: stepSec * 1.45,
        velocity: idx === 0 || idx === ascending.length - 1 ? 0.95 : 0.82,
        trackForScalePreview: true,
      });

      const delayMs = Math.max(0, (noteTime - ctx.currentTime) * 1000);
      const tId = window.setTimeout(() => {
        scalePreviewTimersRef.current.delete(tId);
        if (hearingRunningRef.current) {
          setHearingMidi(midi);
        }
      }, delayMs);
      scalePreviewTimersRef.current.add(tId);
    });

    const runCells = resolveRunCellsRef.current?.(sequence) ?? null;
    if (runCells && runCells.length === sequence.length) {
      noteTimeline.publish(
        TIMELINE_SCALE_RUN,
        runCells.map((cell, idx) => ({
          stringIndex: cell.stringIndex,
          fret: cell.fret,
          midi: cell.midi,
          time: audioTimeToTimeline(ctx, startAt + idx * stepSec),
        })),
      );
    }

    const endDelayMs = Math.max(
      100,
      (startAt + sequence.length * stepSec - ctx.currentTime + 0.15) * 1000,
    );
    const endTimer = window.setTimeout(() => {
      scalePreviewTimersRef.current.delete(endTimer);
      hearingRunningRef.current = false;
      setIsHearingScale(false);
      setHearingMidi(null);
    }, endDelayMs);
    scalePreviewTimersRef.current.add(endTimer);
  }, [activeFretboardScale.intervals, rootPc, stopFretSequence, stopScalePreview]);

  /**
   * Lookahead scheduler for playing an ordered list of exact (string, fret, midi)
   * fretboard cells (e.g., 3NPS Chunked Position highlighted notes) with exact-cell sync.
   */
  const runFretSeqLookahead = useCallback(() => {
    const engine = engineRef.current;
    const ctx = engine?.getContext();
    if (!engine || !ctx || !fretSeqRunningRef.current) {
      return;
    }

    const notes = fretSeqNotesRef.current;
    const stepSec = Math.max(0.16, Math.min(0.55, 60 / bpmRef.current / 1.5));

    if (fretSeqNextTimeRef.current < ctx.currentTime - 0.25) {
      fretSeqNextTimeRef.current = ctx.currentTime + 0.03;
    }

    while (
      fretSeqIndexRef.current < notes.length &&
      fretSeqNextTimeRef.current < ctx.currentTime + SCHEDULE_AHEAD_SEC
    ) {
      const idx = fretSeqIndexRef.current;
      const note = notes[idx];
      const noteTime = fretSeqNextTimeRef.current;
      const isLast = idx === notes.length - 1;

      engine.playFretNote(note.midi, {
        time: noteTime,
        duration: isLast ? Math.max(0.55, stepSec * 2.0) : stepSec * 1.25,
        velocity: note.velocity ?? 0.85,
        trackForScalePreview: true,
      });

      // Publish this note and the projected rest of the run for the 3D ball.
      // Replace from half a step early: the audio-to-timeline clock mapping
      // jitters by a few ms, and the stale projection of this note must go.
      const timelineStart = audioTimeToTimeline(ctx, noteTime);
      noteTimeline.publish(
        TIMELINE_FRET_SEQ,
        notes.slice(idx).map((n, k) => ({
          stringIndex: n.stringIndex,
          fret: n.fret,
          midi: n.midi,
          time: timelineStart + k * stepSec,
        })),
        timelineStart - stepSec * 0.5,
      );

      const delayMs = Math.max(0, (noteTime - ctx.currentTime) * 1000);
      const visTimer = window.setTimeout(() => {
        fretSeqVisualTimersRef.current.delete(visTimer);
        if (fretSeqRunningRef.current) {
          setHearingCell({
            stringIndex: note.stringIndex,
            fret: note.fret,
            midi: note.midi,
          });
        }
      }, delayMs);
      fretSeqVisualTimersRef.current.add(visTimer);

      fretSeqIndexRef.current += 1;
      fretSeqNextTimeRef.current += stepSec;

      if (isLast) {
        const endDelayMs = Math.max(
          120,
          (noteTime + stepSec - ctx.currentTime + 0.14) * 1000,
        );
        const endTimer = window.setTimeout(() => {
          fretSeqVisualTimersRef.current.delete(endTimer);
          if (!fretSeqRunningRef.current) return;
          fretSeqRunningRef.current = false;
          fretSeqNotesRef.current = [];
          fretSeqIndexRef.current = 0;
          fretSeqSchedulerRef.current = null;
          setIsPlayingFretSequence(false);
          setHearingCell(null);
        }, endDelayMs);
        fretSeqVisualTimersRef.current.add(endTimer);
        return;
      }
    }

    if (fretSeqIndexRef.current < notes.length && fretSeqRunningRef.current) {
      fretSeqSchedulerRef.current = window.setTimeout(
        runFretSeqLookahead,
        LOOKAHEAD_MS,
      );
    }
  }, []);

  /**
   * Plays or stops a sequence of exact fretboard notes, lighting up each note in sync.
   */
  const togglePlayFretSequence = useCallback(
    (notes: readonly FretSequenceNote[]) => {
      if (fretSeqRunningRef.current) {
        stopFretSequence();
        return;
      }
      if (notes.length === 0) {
        return;
      }
      const ctx = engineRef.current?.unlock();
      if (!ctx) {
        return;
      }

      stopScalePreview();
      stopFretSequence();
      fretSeqRunningRef.current = true;
      fretSeqNotesRef.current = [...notes];
      fretSeqIndexRef.current = 0;
      fretSeqNextTimeRef.current = ctx.currentTime + 0.04;
      setIsPlayingFretSequence(true);
      runFretSeqLookahead();
    },
    [runFretSeqLookahead, stopFretSequence, stopScalePreview],
  );

  /**
   * Previews a CustomProgression inside the editor modal.
   */
  const togglePreviewCustomProgression = useCallback(
    (customProg: CustomProgression) => {
      if (previewRunningRef.current) {
        stopCustomPreview();
        return;
      }

      const ctx = engineRef.current?.unlock();
      if (!ctx || customProg.steps.length === 0) {
        return;
      }

      // Stop main transport while auditioning inside editor
      stopAll();
      previewRunningRef.current = true;
      setIsPreviewingCustom(true);

      const spec = TIME_SIGNATURE_SPECS[customProg.timeSignature];
      const beatSec =
        (60 / Math.max(40, Math.min(240, bpmRef.current))) *
        spec.beatQuarterMultiplier;

      let cursorTime = ctx.currentTime + 0.05;
      for (const step of customProg.steps) {
        const durSec = Math.max(0.2, step.durationBeats * beatSec);
        const chord = resolveCustomStepChord(
          step,
          rootPcRef.current,
          mainScaleRef.current,
          voicingRef.current,
        );
        if (chord) {
          engineRef.current?.playChord(chord, {
            bassMode: bassModeRef.current,
            scaleRootMidi: scaleRootBassMidi(rootPcRef.current),
            time: cursorTime,
            duration: durSec * 0.94,
            stopPrevious: false,
          });
        }
        cursorTime += durSec;
      }

      const endMs = Math.max(150, (cursorTime - ctx.currentTime + 0.1) * 1000);
      const tId = window.setTimeout(() => {
        previewTimersRef.current.delete(tId);
        previewRunningRef.current = false;
        setIsPreviewingCustom(false);
      }, endMs);
      previewTimersRef.current.add(tId);
    },
    [scaleRootBassMidi, stopAll, stopCustomPreview],
  );

  // Dispose on unmount
  useEffect(() => {
    return () => {
      beatRunningRef.current = false;
      progRunningRef.current = false;
      hearingRunningRef.current = false;
      fretSeqRunningRef.current = false;
      previewRunningRef.current = false;
      if (schedulerTimerRef.current !== null) {
        window.clearTimeout(schedulerTimerRef.current);
      }
      if (fretSeqSchedulerRef.current !== null) {
        window.clearTimeout(fretSeqSchedulerRef.current);
      }
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
      clearVisualTimers();
      scalePreviewTimersRef.current.forEach((id) => window.clearTimeout(id));
      fretSeqVisualTimersRef.current.forEach((id) => window.clearTimeout(id));
      previewTimersRef.current.forEach((id) => window.clearTimeout(id));
      engineRef.current?.dispose();
    };
  }, [clearVisualTimers]);

  return {
    isBeatPlaying,
    isProgressionPlaying,
    isHearingScale,
    isPlayingFretSequence,
    isPreviewingCustom,
    isAnyAudioPlaying:
      isBeatPlaying ||
      isProgressionPlaying ||
      isHearingScale ||
      isPlayingFretSequence ||
      isPreviewingCustom,
    activeBeatInBar,
    activeSlotIndex,
    slotProgress,
    hearingMidi,
    hearingCell,
    flashedMidi,
    startBeat,
    stopBeat,
    toggleBeat,
    startProgression,
    stopProgression,
    toggleProgression,
    stopAll,
    triggerChordPad,
    triggerFretNote,
    toggleHearScale,
    stopScalePreview,
    togglePlayFretSequence,
    stopFretSequence,
    togglePreviewCustomProgression,
    stopCustomPreview,
  };
}
