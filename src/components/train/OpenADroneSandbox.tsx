import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Dices,
  Flame,
  Music2,
  Play,
  Radio,
  Shuffle,
  SlidersHorizontal,
  Square,
  Volume2,
  Zap,
} from "lucide-react";
import type { PitchClass } from "../../types/scalePlayer";
import type { EarTrainerSettings } from "../../types/earTrainer";
import { EarTrainerAudioEngine } from "../../utils/earTrainerAudio";
import {
  EAR_TRAINER_KEYS,
  getKeyMeta,
  getNoteNameForDegree,
} from "../../utils/earTrainerTheory";
import {
  METAL_BUCKETS,
  METAL_BUCKET_BY_ID,
  METAL_INTERVALS_FRETS_1_TO_12,
  METAL_INTERVAL_BY_FRET,
  generateRiffRouletteChallenge,
  type MetalBucketId,
  type RiffRouletteChallenge,
} from "../../utils/metalEarBuckets";

import { OpenAMetalPocketPanel } from "./OpenAMetalPocketPanel";

const INLAY_FRETS_12 = new Set([3, 5, 7, 9, 12]);

type BackingMode = "off" | "drone" | "chug";

interface OpenADroneSandboxProps {
  settings: EarTrainerSettings;
  audioEngine: EarTrainerAudioEngine;
  isActive: boolean;
  globalMasterVolume: number;
  disableShortcuts: boolean;
  onUpdateSettings: (patch: Partial<EarTrainerSettings>) => void;
  onOpenSettings: () => void;
  onAudioRunningChange: (running: boolean) => void;
  onLogToPractice?: (payload: {
    section: string;
    durationSeconds: number;
    note?: string;
  }) => void;
  onExit: () => void;
}

export function OpenADroneSandbox({
  settings,
  audioEngine,
  isActive,
  globalMasterVolume,
  disableShortcuts,
  onUpdateSettings,
  onOpenSettings,
  onAudioRunningChange,
  onLogToPractice,
  onExit,
}: OpenADroneSandboxProps) {
  // Default anchor to A (PitchClass 9) when opening the Open-A Sandbox, user can change freely
  const [rootPc, setRootPc] = useState<PitchClass>(settings.fixedRootPc ?? 9);
  const [backingMode, setBackingMode] = useState<BackingMode>("off");
  const [chugBpm, setChugBpm] = useState<number>(126);
  const [register, setRegister] = useState<"mid-5th" | "low-7th">("mid-5th");
  const [sandboxView, setSandboxView] = useState<"explore" | "pocket">(
    "explore",
  );
  const [isPocketRunning, setIsPocketRunning] = useState(false);
  const [bucketFilter, setBucketFilter] = useState<MetalBucketId | "all">("all");

  // Active inspected & flashing fret state
  const [selectedFret, setSelectedFret] = useState<number>(6); // Start inspecting iconic Tritone (fret 6)
  const [flashingFret, setFlashingFret] = useState<number | null>(null);
  const [chugPulseBeat, setChugPulseBeat] = useState<number>(0);

  // Mood-Switch Riff Roulette state
  const [includeConnector, setIncludeConnector] = useState(false);
  const [shuffleBuckets, setShuffleBuckets] = useState(false);
  const [roulette, setRoulette] = useState<RiffRouletteChallenge>(() =>
    generateRiffRouletteChallenge({
      rootPc: settings.fixedRootPc ?? 9,
      includeConnector: false,
      shuffleBuckets: false,
    }),
  );
  const [isPlayingRoulette, setIsPlayingRoulette] = useState(false);
  const [activeRouletteEventIdx, setActiveRouletteEventIdx] = useState<
    number | null
  >(null);

  const flashTimerRef = useRef<number | null>(null);

  const keyMeta = getKeyMeta(rootPc);
  const selectedMeta = METAL_INTERVAL_BY_FRET[selectedFret] ?? METAL_INTERVAL_BY_FRET[7];
  const selectedBucket = METAL_BUCKET_BY_ID[selectedMeta.bucketId];

  // Sync backing audio (Distorted Open-A Drone or Palm-Muted Chug Pulse)
  useEffect(() => {
    // Pocket Mode manages its own drone/chug; leave audio alone while it is shown.
    if (sandboxView === "pocket") return;
    if (!isActive || backingMode === "off") {
      audioEngine.stopDrone(0.18);
      audioEngine.stopChugPulse();
      return;
    }

    if (backingMode === "drone") {
      audioEngine.stopChugPulse();
      audioEngine.startDrone(rootPc, "distorted-a", settings.tuning);
      return;
    }

    // Chug pulse mode
    audioEngine.stopDrone(0.15);
    audioEngine.startChugPulse(rootPc, chugBpm, (idx) => {
      setChugPulseBeat(idx % 4);
    });
  }, [
    audioEngine,
    backingMode,
    chugBpm,
    isActive,
    rootPc,
    sandboxView,
    settings.tuning,
  ]);

  // Report wake-lock audio activity
  useEffect(() => {
    onAudioRunningChange(
      isActive &&
        (backingMode !== "off" || isPlayingRoulette || isPocketRunning),
    );
  }, [
    backingMode,
    isActive,
    isPlayingRoulette,
    isPocketRunning,
    onAudioRunningChange,
  ]);

  const handleEnterPocket = useCallback(() => {
    // Silence anything the explore view had running before Pocket takes over.
    audioEngine.stopChugPulse();
    audioEngine.stopDrone(0.1);
    audioEngine.stopActiveNotes();
    setBackingMode("off");
    setIsPlayingRoulette(false);
    setActiveRouletteEventIdx(null);
    setFlashingFret(null);
    setSandboxView("pocket");
  }, [audioEngine]);

  useEffect(() => {
    if (sandboxView === "explore") setIsPocketRunning(false);
  }, [sandboxView]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      audioEngine.stopDrone(0.15);
      audioEngine.stopChugPulse();
      audioEngine.stopActiveNotes();
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
      onAudioRunningChange(false);
    };
  }, [audioEngine, onAudioRunningChange]);

  const flashFretBriefly = useCallback((fret: number, ms = 520) => {
    setFlashingFret(fret);
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setFlashingFret(null);
    }, ms);
  }, []);

  const handlePlayFret = useCallback(
    (fret: number, palmMute = false) => {
      audioEngine.unlock();
      if (fret >= 1 && fret <= 12) {
        setSelectedFret(fret);
      }
      flashFretBriefly(fret, palmMute ? 220 : 580);
      audioEngine.playMetalFretNote(rootPc, fret, {
        register: fret === 0 ? "low-7th" : register,
        palmMute,
        duration: palmMute ? 0.16 : 1.45,
        stopPrevious: !palmMute,
      });
    },
    [audioEngine, flashFretBriefly, register, rootPc],
  );

  const handleResolveSelected = useCallback(() => {
    audioEngine.unlock();
    const targetFret = selectedFret >= 8 ? 12 : 0;
    const events = [
      { fret: selectedFret, palmMute: false, stepIndex: 0 },
      { fret: targetFret, palmMute: targetFret === 0, stepIndex: null },
    ];
    audioEngine.playRiffRouletteSequence(rootPc, events, {
      bpm: 112,
      register,
      onEventStep: (idx) => {
        const ev = events[idx];
        if (ev) flashFretBriefly(ev.fret, 480);
      },
    });
  }, [audioEngine, flashFretBriefly, register, rootPc, selectedFret]);

  const handleSpinRoulette = useCallback(
    (autoPlay = true) => {
      const next = generateRiffRouletteChallenge({
        rootPc,
        includeConnector,
        shuffleBuckets,
      });
      setRoulette(next);
      setIsPlayingRoulette(false);
      setActiveRouletteEventIdx(null);
      if (autoPlay) {
        audioEngine.unlock();
        // Temporarily pause continuous chug pulse so riff roulette stays super crisp
        if (backingMode === "chug") {
          setBackingMode("off");
        }
        setIsPlayingRoulette(true);
        audioEngine.playRiffRouletteSequence(rootPc, next.playbackEvents, {
          bpm: chugBpm,
          register,
          onEventStep: (idx) => {
            setActiveRouletteEventIdx(idx);
            const ev = next.playbackEvents[idx];
            if (ev) {
              setFlashingFret(ev.fret);
              if (ev.fret >= 1 && ev.fret <= 12) {
                setSelectedFret(ev.fret);
              }
            }
          },
          onComplete: () => {
            setIsPlayingRoulette(false);
            setActiveRouletteEventIdx(null);
            setFlashingFret(null);
          },
        });
      }
    },
    [
      audioEngine,
      backingMode,
      chugBpm,
      includeConnector,
      register,
      rootPc,
      shuffleBuckets,
    ],
  );

  const handleTogglePlayRoulette = useCallback(() => {
    if (isPlayingRoulette) {
      audioEngine.stopActiveNotes();
      setIsPlayingRoulette(false);
      setActiveRouletteEventIdx(null);
      setFlashingFret(null);
      return;
    }

    audioEngine.unlock();
    if (backingMode === "chug") {
      setBackingMode("off");
    }
    setIsPlayingRoulette(true);
    audioEngine.playRiffRouletteSequence(rootPc, roulette.playbackEvents, {
      bpm: chugBpm,
      register,
      onEventStep: (idx) => {
        setActiveRouletteEventIdx(idx);
        const ev = roulette.playbackEvents[idx];
        if (ev) {
          setFlashingFret(ev.fret);
          if (ev.fret >= 1 && ev.fret <= 12) {
            setSelectedFret(ev.fret);
          }
        }
      },
      onComplete: () => {
        setIsPlayingRoulette(false);
        setActiveRouletteEventIdx(null);
        setFlashingFret(null);
      },
    });
  }, [
    audioEngine,
    backingMode,
    chugBpm,
    isPlayingRoulette,
    register,
    rootPc,
    roulette.playbackEvents,
  ]);

  const handleChangeRoot = (nextRoot: PitchClass) => {
    setRootPc(nextRoot);
    onUpdateSettings({ fixedRootPc: nextRoot });
    setRoulette(
      generateRiffRouletteChallenge({
        rootPc: nextRoot,
        includeConnector,
        shuffleBuckets,
      }),
    );
  };

  const activeRouletteStepIndex =
    activeRouletteEventIdx !== null
      ? (roulette.playbackEvents[activeRouletteEventIdx]?.stepIndex ?? null)
      : null;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      {/* Top Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <button
            id="btn-metal-sandbox-back"
            type="button"
            onClick={onExit}
            aria-label="Back to Ear Trainer home"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold tracking-wide text-zinc-100">
                OPEN-{keyMeta.label} METAL SANDBOX
              </h2>
              <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-200">
                High-Gain
              </span>
            </div>
            <p className="text-[11px] text-zinc-400">
              {sandboxView === "pocket"
                ? `Background interval quiz over Open ${keyMeta.label}`
                : `Hear all 4 Emotional Buckets over a distorted Open ${keyMeta.label} drone or chug`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Root Key Selector */}
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-400">
            <span>Drone Key</span>
            <select
              aria-label="Sandbox drone root key"
              value={rootPc}
              onChange={(e) =>
                handleChangeRoot(Number(e.target.value) as PitchClass)
              }
              className="bg-transparent font-bold text-amber-300 focus:outline-none"
            >
              {EAR_TRAINER_KEYS.map((k) => (
                <option
                  key={k.pc}
                  value={k.pc}
                  className="bg-zinc-900 text-zinc-100"
                >
                  {k.label}
                </option>
              ))}
            </select>
          </label>

          {/* String Register Toggle */}
          <div
            role="group"
            aria-label="Fretboard register"
            className="inline-flex rounded-xl border border-zinc-800 bg-zinc-900 p-0.5"
          >
            <button
              type="button"
              onClick={() => setRegister("mid-5th")}
              aria-pressed={register === "mid-5th"}
              className={`h-8 rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
                register === "mid-5th"
                  ? "bg-zinc-800 text-amber-200"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              5th Str ({keyMeta.label}2)
            </button>
            <button
              type="button"
              onClick={() => setRegister("low-7th")}
              aria-pressed={register === "low-7th"}
              className={`h-8 rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
                register === "low-7th"
                  ? "bg-zinc-800 text-amber-200"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              7th Str ({keyMeta.label}1)
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Audio settings"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700 hover:text-zinc-100"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* View toggle: Explore vs background Pocket Mode */}
      <div
        role="group"
        aria-label="Sandbox view"
        className="inline-flex rounded-xl border border-zinc-800 bg-zinc-900 p-1"
      >
        <button
          id="btn-sandbox-view-explore"
          type="button"
          onClick={() => setSandboxView("explore")}
          aria-pressed={sandboxView === "explore"}
          className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors touch-manipulation ${
            sandboxView === "explore"
              ? "bg-zinc-800 text-zinc-100"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Explore
        </button>
        <button
          id="btn-sandbox-view-pocket"
          type="button"
          onClick={handleEnterPocket}
          aria-pressed={sandboxView === "pocket"}
          className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors touch-manipulation ${
            sandboxView === "pocket"
              ? "bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/50"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Pocket Mode
        </button>
      </div>

      {sandboxView === "explore" ? (
        <>
      {/* Distorted Open-A Backing & Bucket Filter Bar */}
      <section className="rounded-3xl border border-zinc-800/90 bg-zinc-950 p-4 sm:p-5 space-y-4 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Backing Mode: Off | Distorted Drone | Open-A Chug */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Open-A backing mode"
              className="inline-flex rounded-xl border border-zinc-800 bg-zinc-900 p-1"
            >
              <button
                id="btn-backing-off"
                type="button"
                onClick={() => setBackingMode("off")}
                aria-pressed={backingMode === "off"}
                className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors ${
                  backingMode === "off"
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Silent
              </button>
              <button
                id="btn-backing-drone"
                type="button"
                onClick={() => {
                  audioEngine.unlock();
                  setBackingMode("drone");
                }}
                aria-pressed={backingMode === "drone"}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                  backingMode === "drone"
                    ? "bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/50"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Radio
                  className={`h-3.5 w-3.5 ${backingMode === "drone" ? "animate-pulse" : ""}`}
                  aria-hidden="true"
                />
                Open-{keyMeta.label} Drone
              </button>
              <button
                id="btn-backing-chug"
                type="button"
                onClick={() => {
                  audioEngine.unlock();
                  setBackingMode("chug");
                }}
                aria-pressed={backingMode === "chug"}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                  backingMode === "chug"
                    ? "bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/50"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Zap
                  className={`h-3.5 w-3.5 ${backingMode === "chug" ? "animate-pulse" : ""}`}
                  aria-hidden="true"
                />
                Chug Loop
              </button>
            </div>

            {backingMode === "chug" && (
              <div className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1">
                <span className="font-mono text-[11px] font-semibold text-rose-300 tabular-nums">
                  {chugBpm} BPM
                </span>
                <input
                  aria-label="Chug tempo BPM"
                  type="range"
                  min={85}
                  max={175}
                  step={2}
                  value={chugBpm}
                  onChange={(e) => setChugBpm(Number(e.target.value))}
                  className="calm-slider w-20"
                />
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full transition-transform ${
                    chugPulseBeat === 0
                      ? "scale-125 bg-rose-400"
                      : "bg-zinc-600"
                  }`}
                />
              </div>
            )}
          </div>

          {/* Emotional Bucket Quick Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBucketFilter("all")}
              aria-pressed={bucketFilter === "all"}
              className={`h-7 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                bucketFilter === "all"
                  ? "border-zinc-500 bg-zinc-800 text-zinc-100"
                  : "border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              All 12
            </button>
            {METAL_BUCKETS.map((b) => {
              const active = bucketFilter === b.id;
              return (
                <button
                  key={b.id}
                  id={`btn-bucket-filter-${b.id}`}
                  type="button"
                  onClick={() =>
                    setBucketFilter((curr) => (curr === b.id ? "all" : b.id))
                  }
                  aria-pressed={active}
                  className={`h-7 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? b.badgeClass
                      : "border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                  }`}
                >
                  {b.shortName}
                </button>
              );
            })}
          </div>
        </div>

        {/* Single-String Interactive Frets 0..12 Metal Strip */}
        <div className="overflow-x-auto pb-1">
          <div className="min-w-[680px] rounded-2xl border border-zinc-800/90 bg-[#07070a] p-3">
            <div className="grid grid-cols-13 gap-1.5 items-stretch" style={{ gridTemplateColumns: "minmax(58px, 1fr) repeat(12, minmax(46px, 1fr))" }}>
              {/* Open String 0 Chug Button */}
              <button
                id="btn-sandbox-fret-0"
                type="button"
                onClick={() => handlePlayFret(0, true)}
                className={`relative flex flex-col items-center justify-between rounded-xl border-2 px-1.5 py-2.5 transition-all active:scale-95 touch-manipulation ${
                  flashingFret === 0
                    ? "border-white bg-amber-400/30 text-white shadow-[0_0_18px_rgba(255,255,255,0.65)] scale-[1.03]"
                    : "border-zinc-600 bg-zinc-900 text-zinc-100 hover:border-amber-400/70"
                }`}
                title={`Palm-muted Open ${keyMeta.label} chug (Fret 0)`}
              >
                <span className="font-mono text-[10px] font-bold uppercase text-amber-300">
                  OPEN
                </span>
                <span className="font-mono text-lg font-extrabold leading-none">
                  0
                </span>
                <span className="text-[10px] font-semibold text-zinc-400">
                  {keyMeta.label} PM
                </span>
              </button>

              {/* Frets 1..12 colored by Emotional Bucket */}
              {METAL_INTERVALS_FRETS_1_TO_12.map((item) => {
                const bucket = METAL_BUCKET_BY_ID[item.bucketId];
                const isSelected = selectedFret === item.fret;
                const isFlashing = flashingFret === item.fret;
                const dimmed =
                  bucketFilter !== "all" && bucketFilter !== item.bucketId;
                const noteName = getNoteNameForDegree(rootPc, item.semitone);
                const isInlay = INLAY_FRETS_12.has(item.fret);

                return (
                  <button
                    key={item.fret}
                    id={`btn-sandbox-fret-${item.fret}`}
                    type="button"
                    onClick={() => handlePlayFret(item.fret, false)}
                    style={{
                      borderColor: isFlashing
                        ? "#ffffff"
                        : isSelected
                          ? bucket.color
                          : `${bucket.color}66`,
                      backgroundColor: isFlashing
                        ? `${bucket.color}55`
                        : isSelected
                          ? `${bucket.color}28`
                          : `${bucket.color}12`,
                      opacity: dimmed && !isFlashing ? 0.22 : 1,
                    }}
                    className={`relative flex flex-col items-center justify-between rounded-xl border px-1 py-2 transition-all active:scale-95 touch-manipulation ${
                      isFlashing
                        ? "ring-2 ring-white/90 shadow-[0_0_18px_rgba(255,255,255,0.55)] scale-105"
                        : isSelected
                          ? "ring-1 ring-white/40"
                          : "hover:scale-[1.03]"
                    }`}
                  >
                    <span
                      className="text-[10px] font-bold leading-none"
                      style={{ color: bucket.color }}
                    >
                      {item.degreeLabel}
                    </span>
                    <span className="my-1 font-mono text-base font-extrabold text-zinc-100 leading-none">
                      {item.fret}
                    </span>
                    <span className="text-[10px] font-medium text-zinc-300 leading-none">
                      {noteName}
                    </span>
                    {/* Physical inlay marker cue at bottom of fret */}
                    <span className="mt-1.5 flex h-1.5 items-center justify-center gap-0.5">
                      {item.fret === 12 ? (
                        <>
                          <span className="h-1 w-1 rounded-full bg-zinc-300" />
                          <span className="h-1 w-1 rounded-full bg-zinc-300" />
                        </>
                      ) : isInlay ? (
                        <span className="h-1 w-1 rounded-full bg-zinc-400" />
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Selected Fret / Emotional Bucket Live Inspector Card */}
        <div
          className="rounded-2xl border p-4 transition-colors"
          style={{
            borderColor: `${selectedBucket.color}55`,
            background: `linear-gradient(135deg, ${selectedBucket.color}16 0%, rgba(9,9,11,0.92) 72%)`,
          }}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${selectedBucket.badgeClass}`}
                >
                  {selectedBucket.name}
                </span>
                <span className="font-mono text-sm font-bold text-zinc-100">
                  Fret {selectedMeta.fret} · {selectedMeta.intervalName} (
                  {selectedMeta.degreeLabel})
                </span>
                <span className="rounded-md bg-zinc-900 border border-zinc-800 px-2 py-0.5 font-mono text-xs text-zinc-300">
                  {getNoteNameForDegree(rootPc, selectedMeta.semitone)} over{" "}
                  {keyMeta.label}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
                {selectedMeta.highGainCue} —{" "}
                <span className="text-zinc-400">{selectedMeta.resolutionHint}.</span>
              </p>

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400">
                  <Music2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Song refs:
                </span>
                {selectedMeta.songRefs.map((ref) => (
                  <span
                    key={ref}
                    className="rounded-lg border border-zinc-700/80 bg-zinc-950/90 px-2 py-0.5 text-xs font-semibold text-zinc-200"
                  >
                    {ref}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => handlePlayFret(selectedMeta.fret, false)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-xs font-semibold text-zinc-100 hover:bg-zinc-800 touch-manipulation"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                Ring
              </button>
              <button
                type="button"
                onClick={handleResolveSelected}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-400/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-400/25 touch-manipulation"
              >
                Resolve → {selectedMeta.fret >= 8 ? "12" : "0"}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Mood-Switch Riff Roulette */}
      <section
        aria-label="Mood-Switch Riff Roulette"
        className="rounded-3xl border border-zinc-800/90 bg-zinc-950 p-4 sm:p-5 space-y-4 shadow-xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300">
              <Flame className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-bold tracking-wide text-zinc-100">
                MOOD-SWITCH RIFF ROULETTE
              </h3>
              <p className="text-xs text-zinc-400">
                Pulls 1 note from each Emotional Bucket anchored to an Open {keyMeta.label} chug
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIncludeConnector((v) => !v)}
              aria-pressed={includeConnector}
              className={`h-8 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                includeConnector
                  ? "border-sky-400/60 bg-sky-500/15 text-sky-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              + Connector
            </button>
            <button
              type="button"
              onClick={() => setShuffleBuckets((v) => !v)}
              aria-pressed={shuffleBuckets}
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                shuffleBuckets
                  ? "border-purple-400/60 bg-purple-500/15 text-purple-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Shuffle className="h-3 w-3" aria-hidden="true" />
              Shuffle Order
            </button>
          </div>
        </div>

        {/* Rolled Challenge Chain */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handlePlayFret(0, true)}
            className={`flex flex-col items-start rounded-2xl border px-3.5 py-2.5 text-left transition-all ${
              flashingFret === 0 && isPlayingRoulette
                ? "border-white bg-zinc-800 scale-[1.02]"
                : "border-zinc-800 bg-zinc-900/80 hover:border-zinc-700"
            }`}
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Anchor
            </span>
            <span className="mt-0.5 font-mono text-sm font-bold text-zinc-100">
              Open {keyMeta.label} [0]
            </span>
            <span className="text-[10px] text-zinc-500">Palm-mute chug</span>
          </button>

          {roulette.steps.map((step, idx) => {
            const bucket = METAL_BUCKET_BY_ID[step.bucketId];
            const isStepActive = activeRouletteStepIndex === idx;
            return (
              <div key={`${step.bucketId}-${idx}`} className="flex items-center gap-2">
                <span className="text-zinc-600 font-bold" aria-hidden="true">
                  →
                </span>
                <button
                  type="button"
                  onClick={() => handlePlayFret(step.interval.fret, false)}
                  style={{
                    borderColor: isStepActive ? "#ffffff" : `${bucket.color}75`,
                    backgroundColor: isStepActive
                      ? `${bucket.color}38`
                      : `${bucket.color}16`,
                  }}
                  className={`flex flex-col items-start rounded-2xl border px-3.5 py-2.5 text-left transition-all active:scale-95 ${
                    isStepActive ? "ring-2 ring-white/80 scale-[1.04]" : ""
                  }`}
                >
                  <span
                    className="text-[10px] font-bold uppercase tracking-wider"
                    style={{ color: bucket.color }}
                  >
                    {bucket.shortName}
                  </span>
                  <span className="mt-0.5 font-mono text-sm font-extrabold text-zinc-100">
                    Fret {step.interval.fret}{" "}
                    <span className="font-normal text-zinc-300">
                      ({step.interval.degreeLabel})
                    </span>
                  </span>
                  <span className="text-[10px] text-zinc-400">
                    {step.noteName} · {step.interval.shortName}
                  </span>
                </button>
              </div>
            );
          })}
        </div>

        {/* Mini TAB & Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800/80 bg-zinc-900/60 px-3.5 py-3">
          <div className="min-w-0 space-y-0.5">
            <div className="font-mono text-xs sm:text-sm font-bold tracking-wider text-amber-200">
              {keyMeta.label} | {roulette.tabLine} |
            </div>
            <p className="text-[11px] text-zinc-400">{roulette.flavorHint}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              id="btn-play-roulette"
              type="button"
              onClick={handleTogglePlayRoulette}
              className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-colors touch-manipulation ${
                isPlayingRoulette
                  ? "bg-rose-500 text-white hover:bg-rose-400"
                  : "border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
              }`}
            >
              {isPlayingRoulette ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  Stop
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  Hear Riff
                </>
              )}
            </button>

            <button
              id="btn-spin-roulette"
              type="button"
              onClick={() => handleSpinRoulette(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-amber-400 px-4 text-xs font-bold text-zinc-950 hover:bg-amber-300 active:scale-[0.98] transition-all touch-manipulation"
            >
              <Dices className="h-4 w-4" aria-hidden="true" />
              Spin Riff
            </button>
          </div>
        </div>
      </section>
        </>
      ) : (
        <OpenAMetalPocketPanel
          rootPc={rootPc}
          register={register}
          tuning={settings.tuning}
          noteVolume={settings.noteVolume}
          globalMasterVolume={globalMasterVolume}
          audioEngine={audioEngine}
          isActive={isActive}
          disableShortcuts={disableShortcuts}
          onRunningChange={setIsPocketRunning}
          onLogToPractice={onLogToPractice}
        />
      )}
    </div>
  );
}
