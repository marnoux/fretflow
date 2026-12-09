import { useEffect, useState } from "react";
import { Flame, Music2, Radio, Sparkles, Volume2 } from "lucide-react";
import type {
  EarTrainerSettings,
  ScaleDegreeSemitone,
} from "../../types/earTrainer";
import { EarTrainerAudioEngine } from "../../utils/earTrainerAudio";
import {
  CHROMATIC_DEGREES,
  SCALE_DEGREES_BY_SEMITONE,
  SCALE_DEGREES_CIRCLE_ORDER,
  getKeyMeta,
  getNoteNameForDegree,
} from "../../utils/earTrainerTheory";
import {
  METAL_BUCKETS,
  METAL_INTERVAL_BY_FRET,
} from "../../utils/metalEarBuckets";
import { SonofieldCircle } from "./SonofieldCircle";
import { DegreePill } from "./DegreePill";

interface TrainGuideViewProps {
  settings: EarTrainerSettings;
  audioEngine: EarTrainerAudioEngine;
  isActive: boolean;
  onAudioRunningChange: (running: boolean) => void;
}

export function TrainGuideView({
  settings,
  audioEngine,
  isActive,
  onAudioRunningChange,
}: TrainGuideViewProps) {
  const [guideTab, setGuideTab] = useState<"metal-buckets" | "sonofield">(
    "metal-buckets",
  );
  const [droneOn, setDroneOn] = useState(false);
  const [selectedDegree, setSelectedDegree] = useState<ScaleDegreeSemitone>(4); // Start on warm 3
  const [playingDegree, setPlayingDegree] =
    useState<ScaleDegreeSemitone | null>(null);
  const [playingMetalFret, setPlayingMetalFret] = useState<number | null>(null);

  const rootPc = settings.fixedRootPc;
  const keyMeta = getKeyMeta(rootPc);
  const activeMeta = SCALE_DEGREES_BY_SEMITONE[selectedDegree];

  useEffect(() => {
    if (!isActive || !droneOn) {
      audioEngine.stopDrone(0.18);
      onAudioRunningChange(false);
      return;
    }
    const modeToUse =
      guideTab === "metal-buckets" ? "distorted-a" : settings.droneMode;
    audioEngine.startDrone(rootPc, modeToUse, settings.tuning);
    onAudioRunningChange(true);
  }, [
    audioEngine,
    droneOn,
    guideTab,
    isActive,
    onAudioRunningChange,
    rootPc,
    settings.droneMode,
    settings.tuning,
  ]);

  const auditionMetalFret = (fret: number) => {
    audioEngine.unlock();
    if (!droneOn) {
      setDroneOn(true);
      audioEngine.startDrone(rootPc, "distorted-a", settings.tuning);
    }
    setPlayingMetalFret(fret);
    audioEngine.playMetalFretNote(rootPc, fret, {
      register: "mid-5th",
      duration: 1.5,
      stopPrevious: true,
    });
    window.setTimeout(() => {
      setPlayingMetalFret((curr) => (curr === fret ? null : curr));
    }, 750);
  };

  useEffect(() => {
    return () => {
      audioEngine.stopDrone(0.15);
      audioEngine.stopActiveNotes();
      onAudioRunningChange(false);
    };
  }, [audioEngine, onAudioRunningChange]);

  const auditionDegree = (semitone: ScaleDegreeSemitone) => {
    audioEngine.unlock();
    if (!droneOn) {
      setDroneOn(true);
      audioEngine.startDrone(rootPc, settings.droneMode, settings.tuning);
    }
    setSelectedDegree(semitone);
    setPlayingDegree(semitone);
    audioEngine.playDegree(rootPc, semitone, {
      instrument: settings.instrument,
      tuning: settings.tuning,
      duration: 1.7,
      stopPrevious: true,
    });
    window.setTimeout(() => {
      setPlayingDegree((curr) => (curr === semitone ? null : curr));
    }, 700);
  };

  const resolveSelected = () => {
    audioEngine.unlock();
    if (!droneOn) {
      setDroneOn(true);
      audioEngine.startDrone(rootPc, settings.droneMode, settings.tuning);
    }
    audioEngine.playResolution(rootPc, selectedDegree, {
      instrument: settings.instrument,
      tuning: settings.tuning,
      onStep: (deg) => setPlayingDegree(deg),
      onComplete: () => setPlayingDegree(null),
    });
  };

  return (
    <div className="space-y-6">
      {/* Guide Mode Switcher: Metal Emotional Buckets vs Sonofield Feeling Tour */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Guide view mode"
          className="inline-flex rounded-xl border border-zinc-800 bg-zinc-900 p-1"
        >
          <button
            id="btn-guide-metal-buckets"
            type="button"
            onClick={() => setGuideTab("metal-buckets")}
            aria-pressed={guideTab === "metal-buckets"}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
              guideTab === "metal-buckets"
                ? "bg-amber-400/20 text-amber-200"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Flame className="h-3.5 w-3.5" aria-hidden="true" />
            Metal Emotional Buckets
          </button>
          <button
            id="btn-guide-sonofield"
            type="button"
            onClick={() => setGuideTab("sonofield")}
            aria-pressed={guideTab === "sonofield"}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
              guideTab === "sonofield"
                ? "bg-indigo-500/20 text-indigo-200"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            12-Degree Circle Tour
          </button>
        </div>

        <button
          type="button"
          onClick={() => setDroneOn((d) => !d)}
          className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
            droneOn
              ? guideTab === "metal-buckets"
                ? "border-amber-400/60 bg-amber-400/15 text-amber-200"
                : "border-indigo-400/50 bg-indigo-500/20 text-indigo-200"
              : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700"
          }`}
        >
          <Radio className={`h-3.5 w-3.5 ${droneOn ? "animate-pulse" : ""}`} />
          {droneOn
            ? `${keyMeta.label} ${guideTab === "metal-buckets" ? "Distorted " : ""}Drone On`
            : `Start ${keyMeta.label} ${guideTab === "metal-buckets" ? "Distorted " : ""}Drone`}
        </button>
      </div>

      {guideTab === "metal-buckets" ? (
        <section className="space-y-4">
          <div className="rounded-3xl border border-amber-400/25 bg-zinc-900/60 p-5 space-y-2">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-zinc-100">
                The 4 Metal Emotional Buckets (High-Gain Reference)
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              Instead of dry theory charts, group the 12 intervals by how they{" "}
              <strong className="text-zinc-200">behave under heavy distortion</strong>{" "}
              and link each fret to an iconic riff. Tap any interval card to hear it
              ring over a distorted <strong className="text-amber-300">{keyMeta.label}</strong> drone.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {METAL_BUCKETS.map((bucket) => (
              <div
                key={bucket.id}
                className={`rounded-3xl border bg-zinc-950/85 p-4 sm:p-5 space-y-3.5 ${bucket.borderClass}`}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      className="text-sm font-bold tracking-wide"
                      style={{ color: bucket.color }}
                    >
                      {bucket.name}
                    </h3>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${bucket.badgeClass}`}
                    >
                      Frets {bucket.frets.join(" · ")}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-zinc-200">
                    {bucket.vibe}
                  </p>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    {bucket.highGainBehavior}
                  </p>
                </div>

                <div className="space-y-2">
                  {bucket.frets.map((fret) => {
                    const meta = METAL_INTERVAL_BY_FRET[fret];
                    if (!meta) return null;
                    const noteName = getNoteNameForDegree(rootPc, meta.semitone);
                    const isPlaying = playingMetalFret === fret;
                    return (
                      <button
                        key={fret}
                        type="button"
                        onClick={() => auditionMetalFret(fret)}
                        className={`flex w-full items-start justify-between gap-3 rounded-2xl border p-3 text-left transition-all active:scale-[0.99] touch-manipulation ${
                          isPlaying
                            ? `${bucket.borderClass} bg-zinc-900 ${bucket.glowClass}`
                            : "border-zinc-800/90 bg-zinc-900/65 hover:border-zinc-700 hover:bg-zinc-900"
                        }`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className="inline-flex h-6 min-w-[2.25rem] items-center justify-center rounded-lg px-1.5 font-mono text-xs font-bold text-zinc-950"
                              style={{ backgroundColor: bucket.color }}
                            >
                              Fret {fret}
                            </span>
                            <span className="text-xs font-bold text-zinc-100">
                              {meta.intervalName}
                            </span>
                            <span className="font-mono text-[11px] text-zinc-400">
                              ({meta.degreeLabel} · {noteName})
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-400">
                            {meta.highGainCue}
                          </p>
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            <Music2
                              className="h-3 w-3 text-zinc-500 shrink-0"
                              aria-hidden="true"
                            />
                            {meta.songRefs.map((ref) => (
                              <span
                                key={ref}
                                className="rounded-md border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300"
                              >
                                {ref}
                              </span>
                            ))}
                          </div>
                        </div>
                        <Volume2
                          className={`mt-1 h-4 w-4 shrink-0 ${
                            isPlaying ? "text-amber-300 animate-pulse" : "text-zinc-500"
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <>
          {/* The 3 Core Concepts */}
      <section className="rounded-3xl border border-zinc-800/90 bg-zinc-900/50 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-300" />
          <h2 className="text-sm font-semibold text-zinc-100">
            The Feeling-First Method
          </h2>
        </div>
        <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
          Thinking is slow; feeling is instant. Instead of doing interval math
          between isolated pitches, every exercise plays over a steady{" "}
          <strong className="text-zinc-200">tonic drone</strong> so your ear
          learns each note&apos;s unmistakable emotional character inside a key.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/75 p-3.5">
            <div className="text-xs font-semibold text-indigo-300">
              1. Tonic (Home Base)
            </div>
            <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
              The restful gravitational center. All 12 notes derive their color
              from how they pull toward or float above the tonic.
            </p>
          </div>
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/75 p-3.5">
            <div className="text-xs font-semibold text-emerald-300">
              2. Scale Degrees
            </div>
            <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
              Universal numbers (<span className="text-zinc-200">1, ♭3, 5, ♯4</span>)
              work in every key immediately — a glowing <span className="text-zinc-200">3</span> feels
              identical in C, E♭, or Drop A.
            </p>
          </div>
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/75 p-3.5">
            <div className="text-xs font-semibold text-rose-300">
              3. Feeling-States
            </div>
            <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
              The right half of the Circle of Fifths glows warm &amp; bright; the
              left half pulls dark &amp; heavy. Adjacent degrees share kinship.
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Guided Tour of the 12 Feeling-States */}
      <section className="rounded-3xl border border-zinc-800/90 bg-zinc-900/50 p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Interactive Tour of Musical Feeling
            </h2>
            <p className="text-xs text-zinc-400">
              Tap any degree on the circle or list below to hear it over a{" "}
              {keyMeta.label} drone
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDroneOn((d) => !d)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
              droneOn
                ? "border-indigo-400/50 bg-indigo-500/20 text-indigo-200"
                : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700"
            }`}
          >
            <Radio className={`h-3.5 w-3.5 ${droneOn ? "animate-pulse" : ""}`} />
            {droneOn ? `${keyMeta.label} Drone On` : `Start ${keyMeta.label} Drone`}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-5">
            <SonofieldCircle
              size="md"
              activeDegrees={CHROMATIC_DEGREES}
              highlightedDegree={playingDegree}
              nodeFeedback={{ [selectedDegree]: "selected" }}
              onSelectDegree={auditionDegree}
              centerContent={
                <div className="px-2 space-y-1">
                  <div
                    className="text-2xl font-bold"
                    style={{ color: activeMeta.color }}
                  >
                    {activeMeta.label}
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    {getNoteNameForDegree(rootPc, selectedDegree)} in{" "}
                    {keyMeta.label}
                  </div>
                </div>
              }
            />
          </div>

          <div className="lg:col-span-7 space-y-3">
            {/* Highlighted Degree Detail */}
            <div
              className="rounded-2xl border p-4 space-y-2.5"
              style={{
                borderColor: `${activeMeta.color}55`,
                background: `linear-gradient(135deg, ${activeMeta.color}18 0%, rgba(9,9,11,0.85) 75%)`,
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <DegreePill
                  semitone={selectedDegree}
                  noteName={getNoteNameForDegree(rootPc, selectedDegree)}
                  status="active"
                  size="lg"
                  onPlay={() => auditionDegree(selectedDegree)}
                />
                {selectedDegree !== 0 && (
                  <button
                    type="button"
                    onClick={resolveSelected}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-zinc-700/80 bg-zinc-950/80 px-3 text-xs font-medium text-zinc-200 hover:border-indigo-400/50"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Resolve → 1
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {activeMeta.feelings.map((adj) => (
                  <span
                    key={adj}
                    className="rounded-full border px-2.5 py-0.5 text-xs font-medium"
                    style={{
                      borderColor: `${activeMeta.color}55`,
                      backgroundColor: `${activeMeta.color}1e`,
                      color: "#fafafa",
                    }}
                  >
                    {adj}
                  </span>
                ))}
              </div>
              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                {activeMeta.summary}
              </p>
            </div>

            {/* Compact 12-degree grid in Circle-of-Fifths order */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {SCALE_DEGREES_CIRCLE_ORDER.map((deg) => {
                const isSelected = deg.semitone === selectedDegree;
                return (
                  <button
                    key={deg.semitone}
                    type="button"
                    onClick={() => auditionDegree(deg.semitone)}
                    className={`rounded-xl border p-2.5 text-left transition-colors ${
                      isSelected
                        ? "bg-zinc-900 text-white"
                        : "border-zinc-800/80 bg-zinc-950/70 text-zinc-300 hover:border-zinc-700"
                    }`}
                    style={
                      isSelected
                        ? {
                            borderColor: deg.color,
                            boxShadow: `0 0 14px ${deg.color}25`,
                          }
                        : undefined
                    }
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className="text-sm font-bold"
                        style={{ color: deg.color }}
                      >
                        {deg.label}
                      </span>
                      <span className="text-[10px] text-zinc-500">
                        {getNoteNameForDegree(rootPc, deg.semitone)}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-zinc-400">
                      {deg.feelings.slice(0, 2).join(" · ")}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>
        </>
      )}
    </div>
  );
}
