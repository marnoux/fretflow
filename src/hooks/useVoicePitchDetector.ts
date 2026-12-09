import { useCallback, useEffect, useRef, useState } from "react";
import type { PitchClass } from "../types/scalePlayer";
import type {
  EarTrainerTuning,
  ScaleDegreeSemitone,
} from "../types/earTrainer";
import { createAudioContext } from "../utils/audioSynth";
import {
  acquireMicAudioSession,
  unlockAudioContext,
} from "../utils/iosAudioSession";
import {
  SCALE_DEGREES_BY_SEMITONE,
  getKeyMeta,
} from "../utils/earTrainerTheory";
import { FLAT_NAMES, SHARP_NAMES } from "../utils/tunings";

export type MicPermissionState =
  | "idle"
  | "requesting"
  | "granted"
  | "denied"
  | "unsupported";

export interface VoicePitchReading {
  detectedHz: number | null;
  detectedMidiFloat: number | null;
  detectedDegree: ScaleDegreeSemitone | null;
  detectedNoteName: string | null;
  /** Signed cents error (-50..+50) relative to target scale degree (octave-invariant) */
  centsFromTarget: number | null;
  /** Live vocal input amplitude (0..1) */
  rmsLevel: number;
}

/**
 * YIN-inspired time-domain fundamental frequency estimator.
 * Accurate across singing range (~75 Hz to ~1050 Hz) with strong octave-error resistance.
 */
function detectPitchYin(
  buffer: Float32Array,
  sampleRate: number,
): { hz: number | null; rms: number } {
  const n = buffer.length;
  let sumSq = 0;
  for (let i = 0; i < n; i += 1) {
    const v = buffer[i];
    sumSq += v * v;
  }
  const rms = Math.sqrt(sumSq / n);
  if (rms < 0.014) {
    return { hz: null, rms };
  }

  const half = Math.floor(n / 2);
  const minTau = Math.max(2, Math.floor(sampleRate / 1050)); // ~C6
  const maxTau = Math.min(half - 1, Math.floor(sampleRate / 72)); // ~D2
  if (maxTau <= minTau) {
    return { hz: null, rms };
  }

  const diff = new Float32Array(maxTau + 1);
  for (let tau = minTau; tau <= maxTau; tau += 1) {
    let sum = 0;
    for (let i = 0; i < half; i += 1) {
      const d = buffer[i] - buffer[i + tau];
      sum += d * d;
    }
    diff[tau] = sum;
  }

  // Cumulative mean normalized difference function (CMNDF)
  const cmndf = new Float32Array(maxTau + 1);
  cmndf[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau += 1) {
    runningSum += diff[tau];
    cmndf[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1;
  }

  // Find first local minimum below periodicity threshold
  const threshold = 0.16;
  let bestTau = -1;
  for (let tau = minTau; tau < maxTau; tau += 1) {
    if (cmndf[tau] < threshold) {
      while (tau + 1 < maxTau && cmndf[tau + 1] < cmndf[tau]) {
        tau += 1;
      }
      bestTau = tau;
      break;
    }
  }

  if (bestTau === -1) {
    // Fallback to global minimum if reasonably periodic
    let minVal = 0.24;
    for (let tau = minTau; tau < maxTau; tau += 1) {
      if (cmndf[tau] < minVal) {
        minVal = cmndf[tau];
        bestTau = tau;
      }
    }
  }

  if (bestTau <= minTau || bestTau >= maxTau) {
    return { hz: null, rms };
  }

  // Parabolic interpolation around bestTau for sub-sample cent accuracy
  const x0 = cmndf[bestTau - 1];
  const x1 = cmndf[bestTau];
  const x2 = cmndf[bestTau + 1];
  const denom = 2 * x1 - x2 - x0;
  const shift = Math.abs(denom) > 1e-6 ? (x2 - x0) / (2 * denom) : 0;
  const refinedTau = bestTau + Math.max(-0.5, Math.min(0.5, shift));

  const hz = sampleRate / refinedTau;
  if (!Number.isFinite(hz) || hz < 70 || hz > 1100) {
    return { hz: null, rms };
  }

  return { hz, rms };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Wraps semitone difference into [-6, +6) for octave-invariant pitch class matching.
 */
function wrapOctaveSemitones(diff: number): number {
  let wrapped = ((diff % 12) + 12) % 12;
  if (wrapped >= 6) {
    wrapped -= 12;
  }
  return wrapped;
}

export function useVoicePitchDetector(params: {
  rootPc: PitchClass;
  targetDegree: ScaleDegreeSemitone | null;
  tuning: EarTrainerTuning;
}) {
  const { rootPc, targetDegree, tuning } = params;

  const [permissionState, setPermissionState] = useState<MicPermissionState>(
    () => {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        return "unsupported";
      }
      return "idle";
    },
  );
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<VoicePitchReading>({
    detectedHz: null,
    detectedMidiFloat: null,
    detectedDegree: null,
    detectedNoteName: null,
    centsFromTarget: null,
    rmsLevel: 0,
  });

  const rootPcRef = useRef(rootPc);
  const targetDegreeRef = useRef(targetDegree);
  const tuningRef = useRef(tuning);
  useEffect(() => {
    rootPcRef.current = rootPc;
  }, [rootPc]);
  useEffect(() => {
    targetDegreeRef.current = targetDegree;
  }, [targetDegree]);
  useEffect(() => {
    tuningRef.current = tuning;
  }, [tuning]);

  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const recentMidiRef = useRef<number[]>([]);
  const lastUiUpdateRef = useRef<number>(0);
  const requestIdRef = useRef<number>(0);
  const releaseMicSessionRef = useRef<(() => void) | null>(null);

  const releaseMicSession = useCallback(() => {
    if (releaseMicSessionRef.current) {
      releaseMicSessionRef.current();
      releaseMicSessionRef.current = null;
    }
  }, []);

  const stopListening = useCallback(() => {
    requestIdRef.current += 1;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (ctxRef.current) {
      void ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }
    analyserRef.current = null;
    recentMidiRef.current = [];
    releaseMicSession();
    setIsListening(false);
    setReading({
      detectedHz: null,
      detectedMidiFloat: null,
      detectedDegree: null,
      detectedNoteName: null,
      centsFromTarget: null,
      rmsLevel: 0,
    });
  }, [releaseMicSession]);

  const startListening = useCallback(async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      setPermissionState("unsupported");
      setError("Microphone access is not supported in this browser.");
      return;
    }

    stopListening();
    const requestId = requestIdRef.current;
    const releaseMic = acquireMicAudioSession();
    releaseMicSessionRef.current = releaseMic;
    setPermissionState("requesting");
    setError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
        },
      });

      if (requestIdRef.current !== requestId) {
        stream.getTracks().forEach((t) => t.stop());
        releaseMic();
        return;
      }

      const ctx = createAudioContext();
      if (!ctx) {
        stream.getTracks().forEach((t) => t.stop());
        releaseMicSession();
        setPermissionState("unsupported");
        setError("Web Audio is unavailable in this browser.");
        return;
      }

      unlockAudioContext(ctx);
      if ((ctx.state as string) !== "running" && (ctx.state as string) !== "closed") {
        await ctx.resume();
      }

      if (requestIdRef.current !== requestId) {
        stream.getTracks().forEach((t) => t.stop());
        void ctx.close().catch(() => {});
        releaseMic();
        return;
      }

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0;
      source.connect(analyser);

      streamRef.current = stream;
      ctxRef.current = ctx;
      analyserRef.current = analyser;
      recentMidiRef.current = [];

      setPermissionState("granted");
      setIsListening(true);

      const timeBuf = new Float32Array(analyser.fftSize);

      const loop = (nowMs: number) => {
        if (!analyserRef.current || !ctxRef.current) {
          return;
        }
        analyserRef.current.getFloatTimeDomainData(timeBuf);
        const { hz, rms } = detectPitchYin(timeBuf, ctxRef.current.sampleRate);

        if (hz !== null) {
          const midiFloat = 69 + 12 * Math.log2(hz / 440);
          recentMidiRef.current.push(midiFloat);
          if (recentMidiRef.current.length > 5) {
            recentMidiRef.current.shift();
          }
        } else if (recentMidiRef.current.length > 0) {
          recentMidiRef.current.shift();
        }

        // Throttle React state updates to ~25fps for silky smooth UI without wasted renders
        if (nowMs - lastUiUpdateRef.current >= 40) {
          lastUiUpdateRef.current = nowMs;

          const clampedRms = Math.min(1, rms * 6.5);
          if (hz !== null && recentMidiRef.current.length >= 2) {
            const smoothMidi = median(recentMidiRef.current);
            const roundedMidi = Math.round(smoothMidi);
            const detectedPc = (((roundedMidi % 12) + 12) % 12) as PitchClass;
            const currentRoot = rootPcRef.current;
            const degreeSemitone = (((detectedPc - currentRoot) % 12) +
              12) %
              12 as ScaleDegreeSemitone;

            const keyMeta = getKeyMeta(currentRoot);
            const noteName = keyMeta.preferFlats
              ? FLAT_NAMES[detectedPc]
              : SHARP_NAMES[detectedPc];

            let centsFromTarget: number | null = null;
            const target = targetDegreeRef.current;
            if (target !== null) {
              // Exact fractional target offset in semitones relative to tonic (supports JI too)
              const targetOffsetSemitones =
                tuningRef.current === "just"
                  ? 12 * Math.log2(SCALE_DEGREES_BY_SEMITONE[target].justRatio)
                  : target;
              const sungOffsetFromRoot = smoothMidi - currentRoot;
              const diffSemitones = wrapOctaveSemitones(
                sungOffsetFromRoot - targetOffsetSemitones,
              );
              centsFromTarget = Math.round(diffSemitones * 100);
            }

            setReading({
              detectedHz: Math.round(hz * 10) / 10,
              detectedMidiFloat: smoothMidi,
              detectedDegree: degreeSemitone,
              detectedNoteName: noteName,
              centsFromTarget,
              rmsLevel: clampedRms,
            });
          } else {
            setReading({
              detectedHz: null,
              detectedMidiFloat: null,
              detectedDegree: null,
              detectedNoteName: null,
              centsFromTarget: null,
              rmsLevel: clampedRms,
            });
          }
        }

        rafRef.current = window.requestAnimationFrame(loop);
      };

      rafRef.current = window.requestAnimationFrame(loop);
    } catch (err) {
      releaseMic();
      if (releaseMicSessionRef.current === releaseMic) {
        releaseMicSessionRef.current = null;
      }
      if (requestIdRef.current !== requestId) {
        return;
      }
      const msg =
        err instanceof DOMException && err.name === "NotAllowedError"
          ? "Microphone permission was denied. Allow mic access in browser settings to use Voice mode."
          : "Could not access the microphone. Check that a mic is connected and available.";
      setPermissionState("denied");
      setError(msg);
      setIsListening(false);
    }
  }, [releaseMicSession, stopListening]);

  useEffect(() => {
    return () => {
      stopListening();
    };
  }, [stopListening]);

  return {
    permissionState,
    isListening,
    error,
    reading,
    startListening,
    stopListening,
  };
}
