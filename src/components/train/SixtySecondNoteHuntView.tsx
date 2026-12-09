import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookMarked,
  Check,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Timer,
  Trophy,
} from "lucide-react";
import type { PitchClass, TuningConfig } from "../../types/scalePlayer";
import type { NoteTrainerPersistedState } from "../../types/noteTrainer";
import { NoteTrainerAudioEngine } from "../../utils/noteTrainerAudio";
import { useGuitarPitchDetector } from "../../hooks/useGuitarPitchDetector";
import {
  findFretsForPitchClassOnString,
  getGuitarStringNumber,
} from "../../utils/noteTrainerLogic";
import {
  SHARP_NAMES,
  midiToNoteName,
  midiToPitchClass,
} from "../../utils/tunings";
import {
  NoteTrainerFretboard,
  type FretTapFlash,
} from "./NoteTrainerFretboard";

const HUNT_DURATION_SECONDS = 60;
const NATURAL_NOTES: readonly { pc: PitchClass; label: string }[] = [
  { pc: 5, label: "F" },
  { pc: 0, label: "C" },
  { pc: 7, label: "G" },
  { pc: 2, label: "D" },
  { pc: 9, label: "A" },
  { pc: 4, label: "E" },
  { pc: 11, label: "B" },
];
const ALL_12_NOTES: readonly { pc: PitchClass; label: string }[] = [
  ...NATURAL_NOTES,
  { pc: 1, label: "C♯" },
  { pc: 3, label: "E♭" },
  { pc: 6, label: "F♯" },
  { pc: 8, label: "A♭" },
  { pc: 10, label: "B♭" },
];

interface SixtySecondNoteHuntViewProps {
  tuning: TuningConfig;
  leftHanded: boolean;
  showNeckInlays: boolean;
  noteState: NoteTrainerPersistedState;
  audioEngine: NoteTrainerAudioEngine;
  isActive: boolean;
  initialTargetPc?: PitchClass | null;
  onRecordCellOutcome: (payload: {
    openMidi: number;
    pitchClass: PitchClass;
    isCorrect: boolean;
  }) => void;
  onCompleteHunt: (payload: {
    hits: number;
    attempts: number;
    sweeps: number;
    durationSeconds: number;
    targetSummary: string;
  }) => void;
  onAudioActiveChange?: (active: boolean) => void;
}

export function SixtySecondNoteHuntView({
  tuning,
  leftHanded,
  showNeckInlays,
  noteState,
  audioEngine,
  isActive,
  initialTargetPc = null,
  onRecordCellOutcome,
  onCompleteHunt,
  onAudioActiveChange,
}: SixtySecondNoteHuntViewProps) {
  const [inputMode, setInputMode] = useState<"tap" | "mic">("tap");
  const [includeAccidentals, setIncludeAccidentals] = useState(false);
  const [targetPc, setTargetPc] = useState<PitchClass>(
    initialTargetPc ?? 5, // Default to F ("Find every F across all 7 strings")
  );
  const [isRunning, setIsRunning] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const [remainingMs, setRemainingMs] = useState(HUNT_DURATION_SECONDS * 1000);

  // Per-string found frets for the active target note: stringIndex -> fret
  const [foundByString, setFoundByString] = useState<Record<number, number>>(
    {},
  );
  const [hits, setHits] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [sweeps, setSweeps] = useState(0);
  const [sweptLabels, setSweptLabels] = useState<string[]>([]);
  const [tapFlash, setTapFlash] = useState<FretTapFlash | null>(null);
  const [bannerText, setBannerText] = useState<string | null>(null);
  const [hasLoggedResult, setHasLoggedResult] = useState(false);

  const startedAtMsRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const micCooldownRef = useRef<number>(0);

  // Sync deep-link initial target PC (e.g., from Creative Constraint Roller)
  useEffect(() => {
    if (initialTargetPc !== null && initialTargetPc !== undefined) {
      setTargetPc(initialTargetPc);
      setFoundByString({});
    }
  }, [initialTargetPc]);

  const allStringIndices = useMemo(
    () => tuning.midiNotes.map((_, idx) => idx),
    [tuning.midiNotes],
  );

  const notePool = includeAccidentals ? ALL_12_NOTES : NATURAL_NOTES;
  const targetLabel =
    notePool.find((n) => n.pc === targetPc)?.label ?? SHARP_NAMES[targetPc];

  const foundCellSet = useMemo(() => {
    const set = new Set<string>();
    for (const [sIdxStr, fret] of Object.entries(foundByString)) {
      set.add(`${sIdxStr}:${fret}`);
    }
    return set;
  }, [foundByString]);

  // All valid MIDI notes across remaining unfound strings (for Guitar Mic detection)
  const remainingTargetMidis = useMemo(() => {
    const out: number[] = [];
    for (let sIdx = 0; sIdx < tuning.midiNotes.length; sIdx += 1) {
      if (foundByString[sIdx] !== undefined) continue;
      const openMidi = tuning.midiNotes[sIdx];
      const frets = findFretsForPitchClassOnString(openMidi, targetPc, 0, 12);
      for (const f of frets) {
        out.push(openMidi + f);
      }
    }
    return out;
  }, [foundByString, targetPc, tuning.midiNotes]);

  const pitch = useGuitarPitchDetector({
    targetMidis: remainingTargetMidis,
    targetPc,
    exactOctave: true,
    toleranceCents: noteState.settings.micToleranceCents,
    preferFlats: targetLabel.includes("♭"),
  });

  useEffect(() => {
    onAudioActiveChange?.(isActive && (isRunning || pitch.isListening));
  }, [isActive, isRunning, onAudioActiveChange, pitch.isListening]);

  // Clean up on deactivate / unmount
  useEffect(() => {
    if (!isActive) {
      pitch.stopListening();
      setIsRunning(false);
    }
  }, [isActive, pitch.stopListening]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  const pickNextTargetPc = useCallback(
    (exclude: PitchClass): PitchClass => {
      const choices = notePool.filter((n) => n.pc !== exclude);
      const next =
        choices[Math.floor(Math.random() * choices.length)] ?? notePool[0];
      return next.pc;
    },
    [notePool],
  );

  // 60-second high-precision countdown loop
  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => {
      if (startedAtMsRef.current === null) return;
      const elapsed = Date.now() - startedAtMsRef.current;
      const left = Math.max(0, HUNT_DURATION_SECONDS * 1000 - elapsed);
      setRemainingMs(left);
      if (left <= 0) {
        setIsRunning(false);
        setIsFinished(true);
        pitch.stopListening();
        audioEngine.playCorrectCue();
      }
    }, 80);
    return () => window.clearInterval(id);
  }, [audioEngine, isRunning, pitch.stopListening]);

  const registerFoundHit = useCallback(
    (stringIndex: number, fret: number, midi: number) => {
      audioEngine.playGuitarMidi(midi, 0.85);
      audioEngine.playCorrectCue();
      setHits((h) => h + 1);
      setAttempts((a) => a + 1);
      onRecordCellOutcome({
        openMidi: tuning.midiNotes[stringIndex],
        pitchClass: targetPc,
        isCorrect: true,
      });

      setTapFlash({
        stringIndex,
        fret,
        kind: "correct",
        label: targetLabel,
      });
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
      flashTimerRef.current = window.setTimeout(() => setTapFlash(null), 320);

      setFoundByString((prev) => {
        if (prev[stringIndex] !== undefined) return prev;
        const next = { ...prev, [stringIndex]: fret };
        if (Object.keys(next).length >= tuning.midiNotes.length) {
          // Completed all strings for this note!
          setSweeps((s) => s + 1);
          setSweptLabels((list) => [...list, targetLabel]);
          setBannerText(
            `7-STRING SWEEP on ${targetLabel}! Advancing to next note…`,
          );
          const nextPc = pickNextTargetPc(targetPc);
          window.setTimeout(() => {
            setTargetPc(nextPc);
            setFoundByString({});
            setBannerText(null);
          }, 420);
        }
        return next;
      });
    },
    [
      audioEngine,
      onRecordCellOutcome,
      pickNextTargetPc,
      targetLabel,
      targetPc,
      tuning.midiNotes,
    ],
  );

  // Mic auto-match for 60s Note Hunt (checks exact octave string match!)
  useEffect(() => {
    if (
      !isRunning ||
      inputMode !== "mic" ||
      !pitch.isListening ||
      !pitch.reading.isTargetMatch ||
      pitch.reading.detectedMidi === null
    ) {
      return;
    }
    const now = performance.now();
    if (now < micCooldownRef.current) return;

    const detectedMidi = pitch.reading.detectedMidi;
    for (let sIdx = 0; sIdx < tuning.midiNotes.length; sIdx += 1) {
      if (foundByString[sIdx] !== undefined) continue;
      const fret = detectedMidi - tuning.midiNotes[sIdx];
      if (fret >= 0 && fret <= 12 && midiToPitchClass(detectedMidi) === targetPc) {
        micCooldownRef.current = now + 380;
        registerFoundHit(sIdx, fret, detectedMidi);
        break;
      }
    }
  }, [
    foundByString,
    inputMode,
    isRunning,
    pitch.isListening,
    pitch.reading.detectedMidi,
    pitch.reading.isTargetMatch,
    registerFoundHit,
    targetPc,
    tuning.midiNotes,
  ]);

  const handleStartHunt = useCallback(() => {
    audioEngine.unlock();
    startedAtMsRef.current = Date.now();
    setRemainingMs(HUNT_DURATION_SECONDS * 1000);
    setFoundByString({});
    setHits(0);
    setAttempts(0);
    setSweeps(0);
    setSweptLabels([]);
    setBannerText(null);
    setIsFinished(false);
    setHasLoggedResult(false);
    setIsRunning(true);
    if (inputMode === "mic" && !pitch.isListening) {
      void pitch.startListening();
    }
  }, [audioEngine, inputMode, pitch]);

  const handleStopHunt = useCallback(() => {
    setIsRunning(false);
    pitch.stopListening();
  }, [pitch]);

  const handleFretClick = useCallback(
    (stringIndex: number, fret: number, midi: number) => {
      audioEngine.unlock();
      if (!isRunning) {
        audioEngine.playGuitarMidi(midi, 0.8);
        return;
      }
      if (foundByString[stringIndex] !== undefined) {
        return;
      }

      const pc = midiToPitchClass(midi);
      if (pc === targetPc) {
        registerFoundHit(stringIndex, fret, midi);
      } else {
        audioEngine.playMissCue();
        setAttempts((a) => a + 1);
        onRecordCellOutcome({
          openMidi: tuning.midiNotes[stringIndex],
          pitchClass: targetPc,
          isCorrect: false,
        });
        setTapFlash({
          stringIndex,
          fret,
          kind: "wrong",
          label: midiToNoteName(midi, targetLabel.includes("♭")),
        });
        if (flashTimerRef.current !== null) {
          window.clearTimeout(flashTimerRef.current);
        }
        flashTimerRef.current = window.setTimeout(() => setTapFlash(null), 520);
      }
    },
    [
      audioEngine,
      foundByString,
      isRunning,
      onRecordCellOutcome,
      registerFoundHit,
      targetLabel,
      targetPc,
      tuning.midiNotes,
    ],
  );

  const remainingSeconds = remainingMs / 1000;
  const progressPct = Math.max(
    0,
    Math.min(100, (remainingMs / (HUNT_DURATION_SECONDS * 1000)) * 100),
  );
  const foundCount = Object.keys(foundByString).length;
  const accuracy = attempts > 0 ? Math.round((hits / attempts) * 100) : 100;
  const bestHits = noteState.bestNoteHuntHits ?? 0;

  return (
    <div className="space-y-4">
      {/* Arcade HUD Card */}
      <section className="rounded-3xl border border-amber-400/35 bg-zinc-950 p-4 sm:p-5 space-y-4 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
              <Timer className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm sm:text-base font-bold tracking-wide text-zinc-100">
                60-SECOND NOTE HUNT
              </h2>
              <p className="text-xs text-zinc-400">
                Find every <strong className="text-amber-300">{targetLabel}</strong>{" "}
                across all {tuning.stringCount} strings (frets 0–12)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Input mode switcher: Tap vs Guitar Mic */}
            <div
              role="group"
              aria-label="Note hunt input mode"
              className="inline-flex rounded-xl border border-zinc-800 bg-zinc-900 p-0.5"
            >
              <button
                type="button"
                disabled={isRunning}
                onClick={() => setInputMode("tap")}
                aria-pressed={inputMode === "tap"}
                className={`h-8 rounded-lg px-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                  inputMode === "tap"
                    ? "bg-zinc-800 text-emerald-200"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Tap Board
              </button>
              <button
                type="button"
                disabled={isRunning}
                onClick={() => setInputMode("mic")}
                aria-pressed={inputMode === "mic"}
                className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                  inputMode === "mic"
                    ? "bg-violet-500/20 text-violet-200"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {pitch.isListening ? (
                  <Mic className="h-3.5 w-3.5 animate-pulse" />
                ) : (
                  <MicOff className="h-3.5 w-3.5" />
                )}
                Guitar Mic
              </button>
            </div>

            {bestHits > 0 && (
              <span className="inline-flex items-center gap-1 rounded-xl border border-amber-400/35 bg-amber-400/10 px-2.5 py-1.5 font-mono text-xs font-semibold text-amber-200">
                <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                Best: {bestHits}
              </span>
            )}
          </div>
        </div>

        {/* Target Note Picker (before starting) */}
        {!isRunning && !isFinished && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-800/80 bg-zinc-900/50 px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mr-1">
                Start Note:
              </span>
              {notePool.map((n) => (
                <button
                  key={n.pc}
                  type="button"
                  onClick={() => setTargetPc(n.pc)}
                  aria-pressed={targetPc === n.pc}
                  className={`h-7 min-w-[2rem] rounded-lg border px-2 font-mono text-xs font-bold transition-colors ${
                    targetPc === n.pc
                      ? "border-amber-400/70 bg-amber-400/20 text-amber-100"
                      : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {n.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setIncludeAccidentals((v) => !v)}
              aria-pressed={includeAccidentals}
              className={`h-7 rounded-lg border px-2.5 text-[11px] font-semibold ${
                includeAccidentals
                  ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                  : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              ♯/♭ Notes
            </button>
          </div>
        )}

        {/* Live Countdown + Big Target Callout + 7-String Sweep Chips */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-4 flex items-center gap-3.5 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3.5">
            <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl border-2 border-amber-400/70 bg-amber-400/15 text-amber-200">
              <span className="text-[9px] font-bold uppercase tracking-wider opacity-80">
                FIND
              </span>
              <span className="font-mono text-2xl font-extrabold leading-none">
                {targetLabel}
              </span>
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-baseline justify-between">
                <span
                  className={`font-mono text-2xl font-bold tabular-nums ${
                    remainingSeconds <= 10 && isRunning
                      ? "text-rose-400"
                      : "text-zinc-100"
                  }`}
                >
                  {remainingSeconds.toFixed(1)}s
                </span>
                <span className="font-mono text-xs text-emerald-300 font-semibold">
                  {hits} hits · {sweeps} sweeps
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className={`h-full rounded-full transition-[width] duration-100 ${
                    remainingSeconds <= 10 ? "bg-rose-400" : "bg-amber-400"
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* 7-String Checklist Pills */}
          <div className="md:col-span-5 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>
                Strings cleared for{" "}
                <strong className="text-zinc-100">{targetLabel}</strong>
              </span>
              <span className="font-mono font-bold text-emerald-300">
                {foundCount}/{tuning.stringCount}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {tuning.midiNotes.map((openMidi, sIdx) => {
                const gNum = getGuitarStringNumber(sIdx, tuning.stringCount);
                const foundFret = foundByString[sIdx];
                const isFound = foundFret !== undefined;
                return (
                  <span
                    key={sIdx}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                      isFound
                        ? "border-emerald-400/70 bg-emerald-500/20 text-emerald-200"
                        : "border-zinc-800 bg-zinc-900 text-zinc-400"
                    }`}
                  >
                    <span>
                      Str {gNum} ({midiToNoteName(openMidi)})
                    </span>
                    {isFound && (
                      <>
                        <span className="text-emerald-300">f{foundFret}</span>
                        <Check className="h-3 w-3 text-emerald-300" />
                      </>
                    )}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Start / Stop Action */}
          <div className="md:col-span-3 flex justify-end">
            {isRunning ? (
              <button
                id="btn-note-hunt-stop"
                type="button"
                onClick={handleStopHunt}
                className="w-full md:w-auto inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-rose-500/50 bg-rose-500/20 px-4 text-xs font-bold text-rose-200 hover:bg-rose-500/30 touch-manipulation"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Stop Hunt
              </button>
            ) : (
              <button
                id="btn-note-hunt-start"
                type="button"
                onClick={handleStartHunt}
                className="w-full md:w-auto inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 text-xs font-bold text-zinc-950 hover:bg-amber-300 active:scale-[0.98] transition-all touch-manipulation"
              >
                <Play className="h-4 w-4 fill-current" />
                {isFinished ? "Hunt Again (60s)" : "Start 60s Hunt"}
              </button>
            )}
          </div>
        </div>

        {bannerText && (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-200 animate-slide-up">
            <Sparkles className="h-4 w-4 text-emerald-300" />
            {bannerText}
          </div>
        )}

        {/* Finished Summary Banner */}
        {isFinished && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/50 bg-amber-400/10 p-4 animate-slide-up">
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-amber-200">
                Time&apos;s Up! {hits} Notes Found · {sweeps} Full-Neck Sweeps ·{" "}
                {accuracy}% Accuracy
              </p>
              <p className="text-xs text-zinc-300">
                {hits > bestHits
                  ? "New Personal Best! Your 7-string geography is getting automatic."
                  : `Personal Best: ${bestHits} hits.`}
                {sweptLabels.length > 0 &&
                  ` Swept: ${sweptLabels.join(", ")}.`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {!hasLoggedResult && (
                <button
                  id="btn-note-hunt-log"
                  type="button"
                  onClick={() => {
                    onCompleteHunt({
                      hits,
                      attempts,
                      sweeps,
                      durationSeconds: HUNT_DURATION_SECONDS,
                      targetSummary:
                        sweptLabels.length > 0
                          ? `Swept ${sweptLabels.join(", ")}`
                          : `Target ${targetLabel}`,
                    });
                    setHasLoggedResult(true);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-400/60 bg-amber-400/20 px-3 text-xs font-semibold text-amber-100 hover:bg-amber-400/30"
                >
                  <BookMarked className="h-3.5 w-3.5" />
                  Save &amp; Log
                </button>
              )}
              {hasLoggedResult && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                  <Check className="h-3.5 w-3.5" /> Logged!
                </span>
              )}
              <button
                type="button"
                onClick={handleStartHunt}
                className="inline-flex h-9 items-center gap-1 rounded-xl bg-zinc-100 px-3 text-xs font-bold text-zinc-950 hover:bg-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retry
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Interactive 7-String Fretboard (Frets 0..12) */}
      <NoteTrainerFretboard
        tuning={tuning}
        leftHanded={leftHanded}
        showNeckInlays={showNeckInlays}
        fretCount={12}
        minFret={0}
        maxFret={12}
        variant="drill"
        mode={inputMode === "mic" ? "mic" : "blind"}
        enabledStringIndices={allStringIndices}
        activePrompt={null}
        tapFlash={tapFlash}
        foundCells={foundCellSet}
        foundLabel={targetLabel}
        detectedMidi={pitch.reading.detectedMidi}
        detectedPc={pitch.reading.detectedPc}
        showDetectedOnNeck={inputMode === "mic" && pitch.isListening}
        preferFlats={targetLabel.includes("♭")}
        onFretClick={handleFretClick}
      />
    </div>
  );
}
