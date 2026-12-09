import { useEffect, useState } from "react";
import { Radio, Sparkles, Volume2 } from "lucide-react";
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
  const [droneOn, setDroneOn] = useState(false);
  const [selectedDegree, setSelectedDegree] = useState<ScaleDegreeSemitone>(4); // Start on warm 3
  const [playingDegree, setPlayingDegree] =
    useState<ScaleDegreeSemitone | null>(null);

  const rootPc = settings.fixedRootPc;
  const keyMeta = getKeyMeta(rootPc);
  const activeMeta = SCALE_DEGREES_BY_SEMITONE[selectedDegree];

  useEffect(() => {
    if (!isActive || !droneOn) {
      audioEngine.stopDrone(0.18);
      onAudioRunningChange(false);
      return;
    }
    audioEngine.startDrone(rootPc, settings.droneMode, settings.tuning);
    onAudioRunningChange(true);
  }, [
    audioEngine,
    droneOn,
    isActive,
    onAudioRunningChange,
    rootPc,
    settings.droneMode,
    settings.tuning,
  ]);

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
    </div>
  );
}
