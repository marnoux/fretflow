/**
 * Tuning estimate and hybrid constant-Q spectrum for the chord model.
 *
 * The chord network (Music X Lab, ISMIR 2019; `lv-chordia`) was trained on
 * `librosa.hybrid_cqt(y, sr=22050, hop_length=512, fmin=F#0, n_bins=288,
 * bins_per_octave=36, tuning=None)` magnitudes. This module reproduces that
 * input in the browser:
 *
 * - `estimateTuning` ports `librosa.estimate_tuning` (piptrack peaks, median
 *   magnitude threshold, 0.01-bin histogram).
 * - Bins whose filters fit in two hops use librosa's pseudo-CQT: |STFT| (1024,
 *   Hann) projected onto the magnitude spectra of the CQT filters.
 * - Lower bins use a multi-rate constant-Q correlation: the signal is halved in
 *   rate once per octave (zero-phase FIR), and each bin correlates with its
 *   L1-normalised Hann-windowed complex exponential, as librosa's filters are
 *   built.
 * - A per-bin gain table, fitted against librosa on test audio, matches the
 *   remaining scale differences (librosa's resampler and FFT-domain scaling).
 */
import FFT from "fft.js";
import calibration from "./cqtCalibration.json";

export const CQT_SAMPLE_RATE = 22050;
export const CQT_HOP = 512;
export const CQT_BINS_PER_OCTAVE = 36;
export const CQT_BINS = 288;
/** F♯0, the chord model's lowest bin */
export const CQT_FMIN = 440 * 2 ** ((18 - 69) / 12);

const OCTAVES = CQT_BINS / CQT_BINS_PER_OCTAVE; // 8
/** librosa's relative bandwidth for evenly spaced log-frequency bins */
const ALPHA =
  (2 ** (2 / CQT_BINS_PER_OCTAVE) - 1) / (2 ** (2 / CQT_BINS_PER_OCTAVE) + 1);
const PSEUDO_FFT = 1024;

export function cqtFrameCount(sampleCount: number): number {
  return 1 + Math.floor(sampleCount / CQT_HOP);
}

function periodicHann(n: number): Float64Array {
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
  return w;
}

/**
 * Port of `librosa.estimate_tuning(y, sr, bins_per_octave)`: returns the
 * tuning offset in fractions of a bin (−0.5 … 0.49).
 */
export function estimateTuning(
  y: Float32Array,
  sr = CQT_SAMPLE_RATE,
  binsPerOctave = CQT_BINS_PER_OCTAVE,
): number {
  const nFft = 2048;
  const hop = nFft / 4;
  const half = nFft / 2;
  const bins = half + 1;
  const fmin = 150;
  const fmax = Math.min(4000, sr / 2);
  const window = periodicHann(nFft);
  const fft = new FFT(nFft);
  const frameIn = new Array<number>(nFft).fill(0);
  const spectrum = fft.createComplexArray() as number[];
  const mag = new Float64Array(bins);
  const kLo = Math.ceil((fmin * nFft) / sr);
  const kHi = Math.ceil((fmax * nFft) / sr) - 1; // f_k < fmax
  const frames = 1 + Math.floor(y.length / hop);

  const pitches: number[] = [];
  const mags: number[] = [];
  for (let t = 0; t < frames; t++) {
    const start = t * hop - half;
    for (let i = 0; i < nFft; i++) {
      const idx = start + i;
      frameIn[i] = idx >= 0 && idx < y.length ? y[idx] * window[i] : 0;
    }
    fft.realTransform(spectrum, frameIn);
    let maxMag = 0;
    for (let k = 0; k < bins; k++) {
      const re = spectrum[2 * k];
      const im = spectrum[2 * k + 1];
      const m = Math.sqrt(re * re + im * im);
      mag[k] = m;
      if (m > maxMag) maxMag = m;
    }
    const ref = 0.1 * maxMag;
    for (let k = Math.max(1, kLo); k <= Math.min(kHi, bins - 2); k++) {
      const c = mag[k];
      if (!(c > mag[k - 1] && c >= mag[k + 1] && c > ref)) continue;
      const a = mag[k + 1] + mag[k - 1] - 2 * c;
      const b = 0.5 * (mag[k + 1] - mag[k - 1]);
      const shift = Math.abs(b) < Math.abs(a) ? -b / a : 0;
      pitches.push(((k + shift) * sr) / nFft);
      mags.push(c + 0.5 * b * shift);
    }
  }
  if (pitches.length === 0) return 0;

  const sorted = Float64Array.from(mags).sort();
  const mid = sorted.length >> 1;
  const threshold =
    sorted.length % 2 ? sorted[mid] : 0.5 * (sorted[mid - 1] + sorted[mid]);

  const counts = new Int32Array(100);
  for (let i = 0; i < pitches.length; i++) {
    if (mags[i] < threshold) continue;
    let residual =
      (((binsPerOctave * Math.log2(pitches[i] / 27.5)) % 1) + 1) % 1;
    if (residual >= 0.5) residual -= 1;
    const bin = Math.min(99, Math.max(0, Math.floor((residual + 0.5) / 0.01)));
    counts[bin]++;
  }
  let best = 0;
  for (let i = 1; i < 100; i++) if (counts[i] > counts[best]) best = i;
  return -0.5 + best * 0.01;
}

interface BinFilter {
  start: number; // first tap offset relative to the frame centre
  cos: Float32Array;
  sin: Float32Array;
}

/** Hann-windowed complex exponential, L1-normalised (librosa.filters.wavelet) */
function buildFilter(freq: number, sr: number): BinFilter & { length: number } {
  const length = sr / (ALPHA * freq);
  const start = Math.floor(-length / 2);
  const stop = Math.floor(length / 2);
  const n = stop - start;
  const window = periodicHann(n);
  let norm = 0;
  for (let i = 0; i < n; i++) norm += window[i];
  const cos = new Float32Array(n);
  const sin = new Float32Array(n);
  const omega = (2 * Math.PI * freq) / sr;
  for (let i = 0; i < n; i++) {
    const phase = omega * (start + i);
    cos[i] = (window[i] * Math.cos(phase)) / norm;
    sin[i] = (window[i] * Math.sin(phase)) / norm;
  }
  return { start, cos, sin, length };
}

/** Zero-phase half-rate decimation (33-tap Blackman-windowed sinc, cutoff fs/4) */
const DECIMATE_TAPS = (() => {
  const taps = 33;
  const mid = (taps - 1) / 2;
  const h = new Float64Array(taps);
  let sum = 0;
  for (let m = 0; m < taps; m++) {
    const x = m - mid;
    const sinc = x === 0 ? 1 : Math.sin((Math.PI * x) / 2) / ((Math.PI * x) / 2);
    const blackman =
      0.42 -
      0.5 * Math.cos((2 * Math.PI * m) / (taps - 1)) +
      0.08 * Math.cos((4 * Math.PI * m) / (taps - 1));
    h[m] = sinc * blackman;
    sum += h[m];
  }
  for (let m = 0; m < taps; m++) h[m] /= sum;
  return h;
})();

function decimate(x: Float32Array): Float32Array {
  const taps = DECIMATE_TAPS;
  const mid = (taps.length - 1) / 2;
  const out = new Float32Array(Math.ceil(x.length / 2));
  for (let n = 0; n < out.length; n++) {
    const base = 2 * n - mid;
    let acc = 0;
    if (base >= 0 && base + taps.length <= x.length) {
      for (let m = 0; m < taps.length; m++) acc += taps[m] * x[base + m];
    } else {
      for (let m = 0; m < taps.length; m++) {
        const i = base + m;
        if (i >= 0 && i < x.length) acc += taps[m] * x[i];
      }
    }
    out[n] = acc;
  }
  return out;
}

/** Magnitude spectra of the pseudo-CQT filters, sparsified like librosa (1 %) */
function buildPseudoBasis(freqs: number[], sr: number) {
  const fft = new FFT(PSEUDO_FFT);
  const half = PSEUDO_FFT / 2;
  return freqs.map((freq) => {
    const filter = buildFilter(freq, sr);
    // librosa centres each filter in the n_fft frame and scales by length / n_fft
    const frame = new Array<number>(PSEUDO_FFT).fill(0);
    const im = new Array<number>(PSEUDO_FFT).fill(0);
    const n = filter.cos.length;
    const offset = Math.floor((PSEUDO_FFT - n) / 2);
    const scale = filter.length / PSEUDO_FFT;
    for (let i = 0; i < n; i++) {
      frame[offset + i] = filter.cos[i] * scale;
      im[offset + i] = filter.sin[i] * scale;
    }
    const complexIn = new Array<number>(PSEUDO_FFT * 2);
    for (let i = 0; i < PSEUDO_FFT; i++) {
      complexIn[2 * i] = frame[i];
      complexIn[2 * i + 1] = im[i];
    }
    const out = fft.createComplexArray() as number[];
    fft.transform(out, complexIn);
    const magnitude = new Float64Array(half + 1);
    for (let k = 0; k <= half; k++) {
      magnitude[k] = Math.hypot(out[2 * k], out[2 * k + 1]);
    }
    // sparsify_rows(quantile=0.01): drop the smallest values holding 1 % of the mass
    const order = Array.from(magnitude.keys()).sort(
      (a, b) => magnitude[a] - magnitude[b],
    );
    let total = 0;
    for (const v of magnitude) total += v;
    let dropped = 0;
    for (const k of order) {
      if (dropped + magnitude[k] >= 0.01 * total) break;
      dropped += magnitude[k];
      magnitude[k] = 0;
    }
    const bins: number[] = [];
    const weights: number[] = [];
    magnitude.forEach((v, k) => {
      if (v > 0) {
        bins.push(k);
        weights.push(v / Math.sqrt(PSEUDO_FFT));
      }
    });
    return { bins: Int32Array.from(bins), weights: Float64Array.from(weights) };
  });
}

export interface CqtResult {
  /** frames × 288 magnitudes, row-major */
  data: Float32Array;
  frames: number;
  tuning: number;
}

/**
 * Hybrid CQT of mono 22,050 Hz audio at the chord model's resolution.
 * Pass `tuning` to skip the estimate.
 */
export function computeCqt(
  y: Float32Array,
  options: {
    tuning?: number;
    onProgress?: (done: number, total: number) => void;
  } = {},
): CqtResult {
  const sr = CQT_SAMPLE_RATE;
  const tuning = options.tuning ?? estimateTuning(y, sr);
  const fmin = CQT_FMIN * 2 ** (tuning / CQT_BINS_PER_OCTAVE);
  const freqs = Array.from(
    { length: CQT_BINS },
    (_, k) => fmin * 2 ** (k / CQT_BINS_PER_OCTAVE),
  );
  const frames = cqtFrameCount(y.length);
  const data = new Float32Array(frames * CQT_BINS);
  const gains = calibration.gains as number[];

  // librosa: filters whose padded length fits within two hops use pseudo-CQT
  const lengths = freqs.map((f) => sr / (ALPHA * f));
  const isPseudo = lengths.map((l) => 2 ** Math.ceil(Math.log2(l)) < 2 * CQT_HOP);
  const firstPseudo = isPseudo.indexOf(true);
  const fullBins = firstPseudo === -1 ? CQT_BINS : firstPseudo;
  const totalSteps = OCTAVES + 1;
  let step = 0;

  // --- Pseudo-CQT bins: |STFT| projected onto |filter spectra|
  if (fullBins < CQT_BINS) {
    const basis = buildPseudoBasis(freqs.slice(fullBins), sr);
    const fft = new FFT(PSEUDO_FFT);
    const half = PSEUDO_FFT / 2;
    const window = periodicHann(PSEUDO_FFT);
    const frameIn = new Array<number>(PSEUDO_FFT).fill(0);
    const spectrum = fft.createComplexArray() as number[];
    const mag = new Float64Array(half + 1);
    for (let t = 0; t < frames; t++) {
      const start = t * CQT_HOP - half;
      for (let i = 0; i < PSEUDO_FFT; i++) {
        const idx = start + i;
        frameIn[i] = idx >= 0 && idx < y.length ? y[idx] * window[i] : 0;
      }
      fft.realTransform(spectrum, frameIn);
      for (let k = 0; k <= half; k++) {
        mag[k] = Math.hypot(spectrum[2 * k], spectrum[2 * k + 1]);
      }
      const row = t * CQT_BINS;
      for (let b = 0; b < basis.length; b++) {
        const { bins, weights } = basis[b];
        let acc = 0;
        for (let i = 0; i < bins.length; i++) acc += weights[i] * mag[bins[i]];
        data[row + fullBins + b] = acc * gains[fullBins + b];
      }
    }
  }
  options.onProgress?.(++step, totalSteps);

  // --- Full CQT bins, octave by octave from the top, halving the rate each time
  let signal = y;
  let factor = 1;
  for (let octave = OCTAVES - 1; octave >= 0; octave--) {
    const lo = octave * CQT_BINS_PER_OCTAVE;
    const hi = Math.min(lo + CQT_BINS_PER_OCTAVE, fullBins);
    if (lo < hi) {
      const rate = sr / factor;
      const hop = CQT_HOP / factor;
      for (let k = lo; k < hi; k++) {
        const { start, cos, sin } = buildFilter(freqs[k], rate);
        const n = cos.length;
        const gain = gains[k];
        for (let t = 0; t < frames; t++) {
          const base = t * hop + start;
          let re = 0;
          let im = 0;
          if (base >= 0 && base + n <= signal.length) {
            for (let i = 0; i < n; i++) {
              const v = signal[base + i];
              re += v * cos[i];
              im += v * sin[i];
            }
          } else {
            for (let i = 0; i < n; i++) {
              const idx = base + i;
              if (idx < 0 || idx >= signal.length) continue;
              const v = signal[idx];
              re += v * cos[i];
              im += v * sin[i];
            }
          }
          data[t * CQT_BINS + k] = Math.sqrt(re * re + im * im) * gain;
        }
      }
    }
    options.onProgress?.(++step, totalSteps);
    if (octave > 0 && hop2Ok(factor)) {
      signal = decimate(signal);
      factor *= 2;
    }
  }
  return { data, frames, tuning };
}

/** The hop must stay an integer number of samples after halving */
function hop2Ok(factor: number): boolean {
  return (CQT_HOP / factor) % 2 === 0;
}

/**
 * Fold CQT magnitudes into a 12-bin chroma per frame (pitch class 0 = C).
 * Bin 3·s is the centre of semitone s above F♯0.
 */
export function cqtToChroma(cqt: CqtResult): Float32Array {
  const chroma = new Float32Array(cqt.frames * 12);
  for (let t = 0; t < cqt.frames; t++) {
    const row = t * CQT_BINS;
    for (let k = 0; k < CQT_BINS; k++) {
      const semitone = Math.round(k / 3);
      const pc = (semitone + 6) % 12; // F♯ = 6
      chroma[t * 12 + pc] += cqt.data[row + k];
    }
  }
  return chroma;
}
