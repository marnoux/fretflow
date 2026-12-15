/** Decoding, resampling and click-track playback for the Transcribe spike. */

export const ANALYSIS_RATE = 22050;

export interface DecodedSong {
  name: string;
  buffer: AudioBuffer;
  samples: Float32Array; // mono 22,050 Hz
  decodeMs: number;
}

let sharedContext: AudioContext | null = null;
export function audioContext(): AudioContext {
  sharedContext ??= new AudioContext();
  return sharedContext;
}

function linearResample(input: Float32Array, from: number, to: number): Float32Array {
  const out = new Float32Array(Math.floor((input.length * to) / from));
  const step = from / to;
  for (let i = 0; i < out.length; i++) {
    const x = i * step;
    const j = Math.floor(x);
    const f = x - j;
    out[i] = input[j] * (1 - f) + (input[j + 1] ?? input[j]) * f;
  }
  return out;
}

export async function decodeSong(file: Blob, name: string): Promise<DecodedSong> {
  const t0 = performance.now();
  const bytes = await file.arrayBuffer();
  const buffer = await audioContext().decodeAudioData(bytes);
  let samples: Float32Array;
  try {
    const length = Math.ceil(buffer.duration * ANALYSIS_RATE);
    const offline = new OfflineAudioContext(1, length, ANALYSIS_RATE);
    const source = offline.createBufferSource();
    source.buffer = buffer;
    source.connect(offline.destination);
    source.start();
    samples = (await offline.startRendering()).getChannelData(0).slice();
  } catch {
    // Some browsers refuse a 22,050 Hz offline context: mix down and resample by hand
    const mono = new Float32Array(buffer.length);
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const ch = buffer.getChannelData(c);
      for (let i = 0; i < ch.length; i++) mono[i] += ch[i] / buffer.numberOfChannels;
    }
    samples = linearResample(mono, buffer.sampleRate, ANALYSIS_RATE);
  }
  return { name, buffer, samples, decodeMs: Math.round(performance.now() - t0) };
}

export interface Playback {
  stop: () => void;
  /** Song time in seconds */
  position: () => number;
}

/** Play the song from `offset`, with an optional click on beats (accent on downbeats). */
export function playWithClicks(
  buffer: AudioBuffer,
  offset: number,
  beats: { time: number; beatInBar: number }[],
  clicks: boolean,
  onEnded: () => void,
): Playback {
  const ctx = audioContext();
  void ctx.resume();
  const start = ctx.currentTime + 0.08;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const songGain = ctx.createGain();
  songGain.gain.value = clicks ? 0.7 : 1;
  source.connect(songGain).connect(ctx.destination);
  source.start(start, offset);
  source.onended = onEnded;
  const nodes: AudioScheduledSourceNode[] = [source];
  if (clicks) {
    for (const b of beats) {
      if (b.time < offset) continue;
      const at = start + (b.time - offset);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = b.beatInBar === 1 ? 1760 : 1100;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(b.beatInBar === 1 ? 0.5 : 0.3, at + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.06);
      nodes.push(osc);
    }
  }
  return {
    stop: () => {
      source.onended = null;
      for (const n of nodes) {
        try {
          n.stop();
        } catch {
          /* already stopped */
        }
      }
    },
    position: () => offset + Math.max(0, ctx.currentTime - start),
  };
}

/** Desktop check: does sharing a browser tab give us its audio, or silence? */
export async function testTabAudioCapture(seconds = 5): Promise<string> {
  if (!navigator.mediaDevices?.getDisplayMedia) return "Not supported in this browser.";
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
  } catch (error) {
    return `Not shared (${error instanceof Error ? error.name : "cancelled"}).`;
  }
  try {
    const track = stream.getAudioTracks()[0];
    if (!track) return "Shared, but with no audio track (tick “Share tab audio”).";
    const ctx = audioContext();
    await ctx.resume();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    ctx.createMediaStreamSource(new MediaStream([track])).connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    let peak = 0;
    const until = performance.now() + seconds * 1000;
    while (performance.now() < until) {
      await new Promise((r) => setTimeout(r, 100));
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += v * v;
      peak = Math.max(peak, Math.sqrt(sum / data.length));
    }
    const db = peak > 0 ? 20 * Math.log10(peak) : -Infinity;
    return peak > 0.003
      ? `Sound captured (peak ${db.toFixed(0)} dBFS).`
      : `Silent (peak ${Number.isFinite(db) ? db.toFixed(0) : "−∞"} dBFS): the tab's audio was muted or protected.`;
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}

/** Spotify oEmbed straight from the browser: does CORS allow it? */
export async function testSpotifyOembed(link: string): Promise<string> {
  const url = `https://open.spotify.com/oembed?url=${encodeURIComponent(link)}`;
  try {
    const response = await fetch(url);
    if (!response.ok) return `Reached Spotify, but it answered ${response.status}.`;
    const body = (await response.json()) as { title?: string; thumbnail_url?: string };
    return `Works from the browser: “${body.title ?? "?"}”${body.thumbnail_url ? " (with cover art)" : ""}.`;
  } catch (error) {
    return `Blocked from the browser (${error instanceof Error ? error.message : "network/CORS"}): would need a small server relay.`;
  }
}

export async function describeDevice(): Promise<Record<string, string>> {
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    gpu?: { requestAdapter: () => Promise<{ features: Set<string>; info?: { vendor?: string; architecture?: string } } | null> };
  };
  let webgpu = "no";
  if (nav.gpu) {
    try {
      const adapter = await nav.gpu.requestAdapter();
      webgpu = adapter
        ? `yes${adapter.features.has("shader-f16") ? " (fp16)" : ""}${adapter.info?.vendor ? ` · ${adapter.info.vendor}` : ""}`
        : "no adapter";
    } catch {
      webgpu = "error";
    }
  }
  return {
    browser: navigator.userAgent,
    webgpu,
    "cross-origin isolated": String(globalThis.crossOriginIsolated === true),
    cores: String(navigator.hardwareConcurrency ?? "?"),
    "device memory": nav.deviceMemory ? `${nav.deviceMemory} GB` : "not reported",
  };
}
