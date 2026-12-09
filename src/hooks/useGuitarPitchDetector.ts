import { useCallback, useEffect, useRef, useState } from "react";
import type { PitchClass } from "../types/scalePlayer";
import type { MicPermissionState } from "./useVoicePitchDetector";
import { createAudioContext } from "../utils/audioSynth";
import {
  acquireMicAudioSession,
  unlockAudioContext,
} from "../utils/iosAudioSession";
import {
  FLAT_NAMES,
  SHARP_NAMES,
  midiToOctave,
  midiToPitchClass,
} from "../utils/tunings";

export interface GuitarPitchReading {
  detectedHz: number | null;
  detectedMidiFloat: number | null;
  detectedMidi: number | null;
  detectedPc: PitchClass | null;
  detectedNoteName: string | null;
  detectedNoteWithOctave: string | null;
  /** Signed cents (-50..+50) relative to the closest chromatic note */
  centsFromNearestNote: number | null;
  /** Signed cents relative to target (exact MIDI if exactOctave=true, else octave-invariant PC) */
  centsFromTarget: number | null;
  /** True when the detected pitch is within tolerance of the active target */
  isTargetMatch: boolean;
  /** Live input amplitude normalized 0..1 */
  rmsLevel: number;
}

const EMPTY_READING: GuitarPitchReading = {
  detectedHz: null,
  detectedMidiFloat: null,
  detectedMidi: null,
  detectedPc: null,
  detectedNoteName: null,
  detectedNoteWithOctave: null,
  centsFromNearestNote: null,
  centsFromTarget: null,
  isTargetMatch: false,
  rmsLevel: 0,
};

/**
 * Guitar-tuned YIN pitch estimator supporting 41 Hz (E1 / 7-8 string Drop A/F#/bass)
 * up to 1400 Hz (24th fret high E) with sub-harmonic protection against strong 2nd harmonics.
 */
export function detectGuitarPitchYin(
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
  // Responsive noise floor for clean/acoustic/DI guitar signals
  if (rms < 0.0085) {
    return { hz: null, rms };
  }

  const minTau = Math.max(2, Math.floor(sampleRate / 1450)); // ~F#6
  const maxTau = Math.min(Math.floor(n * 0.48), Math.floor(sampleRate / 40)); // ~E1 (41.2 Hz)
  if (maxTau <= minTau + 2) {
    return { hz: null, rms };
  }

  // ~30ms analysis window covers >1.6 cycles of low A1 (55 Hz) while staying lightweight
  const windowSize = Math.min(
    Math.max(1024, Math.floor(sampleRate * 0.03)),
    n - maxTau - 1,
  );
  if (windowSize < 256) {
    return { hz: null, rms };
  }

  const diff = new Float32Array(maxTau + 1);
  // Start at tau = 1 so the cumulative mean normalization (CMNDF) denominator is exact near minTau
  for (let tau = 1; tau <= maxTau; tau += 1) {
    let sum = 0;
    for (let i = 0; i < windowSize; i += 1) {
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

  const threshold = 0.15;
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
    let minVal = 0.22;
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

  // Guard against a weak fundamental + strong 2nd harmonic locking an octave high on
  // low wound bass strings (<= 170 Hz, e.g. E1..E3). High plain strings have tiny period tau
  // where fractional-sample rounding can make 2*tau look artificially deeper, so skip above 170 Hz.
  const octaveTauApprox = bestTau * 2;
  const minOctaveGuardTau = Math.floor(sampleRate / 170);
  if (
    cmndf[bestTau] > 0.045 &&
    octaveTauApprox >= minOctaveGuardTau &&
    octaveTauApprox < maxTau - 2
  ) {
    const searchLow = Math.max(minTau + 1, octaveTauApprox - 3);
    const searchHigh = Math.min(maxTau - 1, octaveTauApprox + 3);
    let octBestTau = octaveTauApprox;
    let octMinVal = cmndf[octaveTauApprox];
    for (let t = searchLow; t <= searchHigh; t += 1) {
      if (cmndf[t] < octMinVal) {
        octMinVal = cmndf[t];
        octBestTau = t;
      }
    }
    if (octMinVal < 0.045 && cmndf[bestTau] - octMinVal > 0.035) {
      bestTau = octBestTau;
    }
  }

  // Parabolic interpolation around bestTau for sub-sample cent precision
  const x0 = cmndf[bestTau - 1];
  const x1 = cmndf[bestTau];
  const x2 = cmndf[bestTau + 1];
  const denom = 2 * x1 - x2 - x0;
  const shift = Math.abs(denom) > 1e-6 ? (x2 - x0) / (2 * denom) : 0;
  const refinedTau = bestTau + Math.max(-0.5, Math.min(0.5, shift));

  const hz = sampleRate / refinedTau;
  if (!Number.isFinite(hz) || hz < 38 || hz > 1480) {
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

function wrapOctaveSemitones(diff: number): number {
  let wrapped = ((diff % 12) + 12) % 12;
  if (wrapped >= 6) {
    wrapped -= 12;
  }
  return wrapped;
}

export function useGuitarPitchDetector(params: {
  targetMidis: readonly number[];
  targetPc: PitchClass | null;
  exactOctave: boolean;
  toleranceCents: number;
  preferFlats: boolean;
}) {
  const { targetMidis, targetPc, exactOctave, toleranceCents, preferFlats } =
    params;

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
  const [reading, setReading] = useState<GuitarPitchReading>(EMPTY_READING);

  const targetMidisRef = useRef(targetMidis);
  const targetPcRef = useRef(targetPc);
  const exactOctaveRef = useRef(exactOctave);
  const toleranceRef = useRef(toleranceCents);
  const preferFlatsRef = useRef(preferFlats);

  useEffect(() => {
    targetMidisRef.current = targetMidis;
  }, [targetMidis]);
  useEffect(() => {
    targetPcRef.current = targetPc;
  }, [targetPc]);
  useEffect(() => {
    exactOctaveRef.current = exactOctave;
  }, [exactOctave]);
  useEffect(() => {
    toleranceRef.current = toleranceCents;
  }, [toleranceCents]);
  useEffect(() => {
    preferFlatsRef.current = preferFlats;
  }, [preferFlats]);

  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const recentMidiRef = useRef<number[]>([]);
  const lastAnalysisRef = useRef<number>(0);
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
    setReading(EMPTY_READING);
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
      // Raw audio capture preserves low guitar fundamentals & natural string sustain
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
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
      analyser.fftSize = ctx.sampleRate > 50000 ? 8192 : 4096;
      analyser.smoothingTimeConstant = 0;
      source.connect(analyser);

      streamRef.current = stream;
      ctxRef.current = ctx;
      analyserRef.current = analyser;
      recentMidiRef.current = [];
      lastAnalysisRef.current = 0;

      setPermissionState("granted");
      setIsListening(true);

      const timeBuf = new Float32Array(analyser.fftSize);

      const loop = (nowMs: number) => {
        if (!analyserRef.current || !ctxRef.current) {
          return;
        }

        // Run YIN analysis at ~30 Hz (~33ms) for snappy response + light CPU
        if (nowMs - lastAnalysisRef.current >= 33) {
          lastAnalysisRef.current = nowMs;
          analyserRef.current.getFloatTimeDomainData(timeBuf);
          const { hz, rms } = detectGuitarPitchYin(
            timeBuf,
            ctxRef.current.sampleRate,
          );

          if (hz !== null) {
            const midiFloat = 69 + 12 * Math.log2(hz / 440);
            const buf = recentMidiRef.current;
            if (buf.length > 0) {
              const prevMed = median(buf);
              // Fast reset on new plucked note (> 0.65 semitone jump)
              if (Math.abs(midiFloat - prevMed) > 0.65) {
                recentMidiRef.current = [midiFloat];
              } else {
                buf.push(midiFloat);
                if (buf.length > 4) {
                  buf.shift();
                }
              }
            } else {
              recentMidiRef.current = [midiFloat];
            }
          } else if (recentMidiRef.current.length > 0) {
            recentMidiRef.current.shift();
          }

          const clampedRms = Math.min(1, rms * 8);
          if (hz !== null && recentMidiRef.current.length >= 2) {
            const smoothMidi = median(recentMidiRef.current);
            const roundedMidi = Math.round(smoothMidi);
            const detectedPc = midiToPitchClass(roundedMidi);
            const useFlats = preferFlatsRef.current;
            const noteName = useFlats
              ? FLAT_NAMES[detectedPc]
              : SHARP_NAMES[detectedPc];
            const noteWithOctave = `${noteName}${midiToOctave(roundedMidi)}`;
            const centsFromNearestNote = Math.round(
              (smoothMidi - roundedMidi) * 100,
            );

            let centsFromTarget: number | null = null;
            let isTargetMatch = false;
            const tol = toleranceRef.current;

            if (exactOctaveRef.current && targetMidisRef.current.length > 0) {
              // Closest valid exact MIDI note on the target string within range
              let bestDiffSemitones = Number.POSITIVE_INFINITY;
              for (const tMidi of targetMidisRef.current) {
                const diff = smoothMidi - tMidi;
                if (Math.abs(diff) < Math.abs(bestDiffSemitones)) {
                  bestDiffSemitones = diff;
                }
              }
              if (Number.isFinite(bestDiffSemitones)) {
                centsFromTarget = Math.round(bestDiffSemitones * 100);
                isTargetMatch = Math.abs(centsFromTarget) <= tol;
              }
            } else if (targetPcRef.current !== null) {
              const diffSemitones = wrapOctaveSemitones(
                smoothMidi - targetPcRef.current,
              );
              centsFromTarget = Math.round(diffSemitones * 100);
              isTargetMatch = Math.abs(centsFromTarget) <= tol;
            }

            setReading({
              detectedHz: Math.round(hz * 10) / 10,
              detectedMidiFloat: smoothMidi,
              detectedMidi: roundedMidi,
              detectedPc,
              detectedNoteName: noteName,
              detectedNoteWithOctave: noteWithOctave,
              centsFromNearestNote,
              centsFromTarget,
              isTargetMatch,
              rmsLevel: clampedRms,
            });
          } else {
            setReading({
              ...EMPTY_READING,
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
          ? "Microphone permission was denied. Allow mic access in browser settings to use Guitar Mic mode."
          : "Could not access the microphone. Check that a mic or audio interface is connected.";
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
