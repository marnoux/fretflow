import voiceCatalogJson from "../data/voiceCatalog.json";
import { createAudioContext } from "./audioSynth";
import { unlockAudioContext } from "./iosAudioSession";

export type VoiceClipId = keyof typeof voiceCatalogJson.clips;

export interface VoiceClipEntry {
  group: string;
  text: string;
  speed?: number;
}

export const VOICE_PACK_VERSION = voiceCatalogJson.version;
export const VOICE_CACHE_NAME = `fretflow-voice-pack-v${VOICE_PACK_VERSION}`;
export const VOICE_PACK_DEFAULT_VOICE = voiceCatalogJson.defaultVoice;
export const VOICE_PACK_FORMAT = voiceCatalogJson.format;

export const VOICE_CLIPS: Record<VoiceClipId, VoiceClipEntry> =
  voiceCatalogJson.clips;

export const ALL_VOICE_CLIP_IDS = Object.keys(VOICE_CLIPS) as VoiceClipId[];

export interface SpeakVoiceOptions {
  /** Linear volume 0..1 (defaults to 0.92) */
  volume?: number;
  /** Silence gap between chained clips in milliseconds (defaults to 240) */
  gapMs?: number;
  /** Fallback spoken text if audio clip cannot be loaded offline */
  fallbackText?: string;
  /** Invoked once playback finishes naturally (never invoked if cancelled) */
  onEnd?: () => void;
}

export interface VoiceCacheStatus {
  cachedCount: number;
  totalCount: number;
  isFullyCached: boolean;
  cacheSupported: boolean;
}

let voiceAudioCtx: AudioContext | null = null;
const decodedBufferCache = new Map<VoiceClipId, AudioBuffer>();
const inFlightLoads = new Map<VoiceClipId, Promise<AudioBuffer | null>>();

let playbackToken = 0;
let activeSources: AudioBufferSourceNode[] = [];
let activeGainNode: GainNode | null = null;
let activeFailsafeTimer: number | null = null;

function resolveClipUrl(clipId: VoiceClipId): string {
  const base = (import.meta.env.BASE_URL || "/").replace(/\/?$/, "/");
  return `${base}audio/voice/${clipId}.${VOICE_PACK_FORMAT}?v=${VOICE_PACK_VERSION}`;
}

function getVoiceAudioContext(): AudioContext | null {
  if (typeof window === "undefined") {
    return null;
  }
  if (!voiceAudioCtx || voiceAudioCtx.state === "closed") {
    voiceAudioCtx = createAudioContext();
  }
  return voiceAudioCtx;
}

/**
 * Synchronously unlocks the dedicated voice AudioContext inside a user gesture
 * so voice playback bypasses the iOS hardware silent switch and starts cleanly.
 */
export function unlockVoiceCoach(): AudioContext | null {
  const ctx = getVoiceAudioContext();
  if (!ctx) {
    return null;
  }
  return unlockAudioContext(ctx);
}

function clearActivePlaybackNodes(): void {
  if (activeFailsafeTimer !== null) {
    window.clearTimeout(activeFailsafeTimer);
    activeFailsafeTimer = null;
  }
  for (const src of activeSources) {
    try {
      src.onended = null;
      src.stop();
    } catch {
      // already stopped
    }
    try {
      src.disconnect();
    } catch {
      // ignore
    }
  }
  activeSources = [];
  if (activeGainNode) {
    try {
      activeGainNode.disconnect();
    } catch {
      // ignore
    }
    activeGainNode = null;
  }
}

function cancelWebSpeechFallback(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

/**
 * Immediately stops any active voice clip sequence or fallback speech.
 */
export function stopVoiceCoach(): void {
  playbackToken += 1;
  clearActivePlaybackNodes();
  cancelWebSpeechFallback();
}

let staleCachesPruned = false;

async function openVoiceCache(): Promise<Cache | null> {
  if (typeof window === "undefined" || !("caches" in window)) {
    return null;
  }
  try {
    if (!staleCachesPruned) {
      staleCachesPruned = true;
      void window.caches
        .keys()
        .then((names) =>
          Promise.all(
            names
              .filter(
                (n) =>
                  n.startsWith("fretflow-voice-pack-") &&
                  n !== VOICE_CACHE_NAME,
              )
              .map((n) => window.caches.delete(n)),
          ),
        )
        .catch(() => {});
    }
    return await window.caches.open(VOICE_CACHE_NAME);
  } catch {
    return null;
  }
}

async function fetchClipBytes(clipId: VoiceClipId): Promise<ArrayBuffer | null> {
  const url = resolveClipUrl(clipId);
  const cache = await openVoiceCache();

  if (cache) {
    try {
      const cached = await cache.match(url);
      if (cached && cached.ok) {
        const ct = cached.headers.get("content-type") || "";
        if (!ct.includes("text/html")) {
          const buf = await cached.arrayBuffer();
          if (buf.byteLength > 0) {
            return buf;
          }
        }
      }
    } catch {
      // fall through to network fetch
    }
  }

  try {
    const res = await fetch(url, { cache: "default" });
    if (!res.ok) {
      return null;
    }
    const ct = res.headers.get("content-type") || "";
    if (ct.includes("text/html")) {
      // Vite/SPA HTML fallback when audio asset does not exist
      return null;
    }
    if (cache) {
      try {
        await cache.put(url, res.clone());
      } catch {
        // Ignore storage quota or opaque response errors
      }
    }
    const buf = await res.arrayBuffer();
    return buf.byteLength > 0 ? buf : null;
  } catch {
    return null;
  }
}

async function decodeClipBuffer(
  ctx: AudioContext,
  clipId: VoiceClipId,
): Promise<AudioBuffer | null> {
  const existing = decodedBufferCache.get(clipId);
  if (existing) {
    return existing;
  }

  const inflight = inFlightLoads.get(clipId);
  if (inflight) {
    return inflight;
  }

  const loadPromise = (async () => {
    const bytes = await fetchClipBytes(clipId);
    if (!bytes) {
      return null;
    }
    try {
      // Slice before decoding because decodeAudioData detaches the buffer
      const decoded = await ctx.decodeAudioData(bytes.slice(0));
      decodedBufferCache.set(clipId, decoded);
      return decoded;
    } catch {
      return null;
    } finally {
      inFlightLoads.delete(clipId);
    }
  })();

  inFlightLoads.set(clipId, loadPromise);
  return loadPromise;
}

/**
 * Picks the highest-quality English fallback voice available on the device
 * when offline clips are unavailable.
 */
function pickBestFallbackVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return null;
  }
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) {
    return null;
  }

  const englishVoices = voices.filter((v) =>
    (v.lang || "").toLowerCase().startsWith("en"),
  );
  const pool = englishVoices.length > 0 ? englishVoices : voices;

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const name = (v.name || "").toLowerCase();
    const lang = (v.lang || "").toLowerCase();
    let score = 0;
    if (lang === "en-us") score += 20;
    else if (lang.startsWith("en-")) score += 10;
    if (name.includes("natural") || name.includes("neural")) score += 45;
    if (name.includes("premium") || name.includes("enhanced")) score += 40;
    if (name.includes("ava") || name.includes("zoe") || name.includes("allison"))
      score += 30;
    if (name.includes("google us english")) score += 28;
    if (name.includes("samantha") && !name.includes("compact")) score += 16;
    if (v.localService) score += 8;
    if (
      name.includes("albert") ||
      name.includes("fred") ||
      name.includes("zarvox") ||
      name.includes("novelty") ||
      name.includes("whisper")
    ) {
      score -= 100;
    }
    return score;
  };

  let best = pool[0] ?? null;
  let bestScore = best ? scoreVoice(best) : -Infinity;
  for (const v of pool) {
    const s = scoreVoice(v);
    if (s > bestScore) {
      best = v;
      bestScore = s;
    }
  }
  return best;
}

function speakWithWebSpeechFallback(
  text: string,
  token: number,
  volume: number,
  onEnd?: () => void,
): void {
  if (
    typeof window === "undefined" ||
    !("speechSynthesis" in window) ||
    !text.trim()
  ) {
    if (token === playbackToken && onEnd) {
      activeFailsafeTimer = window.setTimeout(() => {
        activeFailsafeTimer = null;
        if (token === playbackToken) {
          onEnd();
        }
      }, 900);
    }
    return;
  }

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-US";
    utter.rate = 0.98;
    utter.pitch = 1.0;
    utter.volume = Math.max(0.15, Math.min(1, volume));
    const preferred = pickBestFallbackVoice();
    if (preferred) {
      utter.voice = preferred;
    }

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (activeFailsafeTimer !== null) {
        window.clearTimeout(activeFailsafeTimer);
        activeFailsafeTimer = null;
      }
      if (token === playbackToken) {
        onEnd?.();
      }
    };

    utter.onend = finish;
    utter.onerror = finish;
    window.speechSynthesis.speak(utter);

    const fallbackMs = Math.max(2200, Math.min(9000, text.length * 85));
    activeFailsafeTimer = window.setTimeout(finish, fallbackMs);
  } catch {
    if (token === playbackToken && onEnd) {
      activeFailsafeTimer = window.setTimeout(() => {
        activeFailsafeTimer = null;
        if (token === playbackToken) {
          onEnd();
        }
      }, 900);
    }
  }
}

/**
 * Plays one or more pre-generated Kokoro voice clips sequentially through the
 * Web Audio API (sample-accurate chaining, iOS silent-switch compatible, with
 * automatic fallback to cleaned-up Web Speech if an asset is unavailable).
 */
export function speakVoiceClips(
  clipIds: readonly VoiceClipId[],
  options?: SpeakVoiceOptions,
): void {
  const token = ++playbackToken;
  clearActivePlaybackNodes();
  cancelWebSpeechFallback();

  const volume = Math.max(0.05, Math.min(1, options?.volume ?? 0.92));
  const gapSec = Math.max(0, (options?.gapMs ?? 240) / 1000);
  const fallbackText =
    options?.fallbackText ??
    clipIds
      .map((id) => VOICE_CLIPS[id]?.text ?? "")
      .filter(Boolean)
      .join(" ");

  if (clipIds.length === 0) {
    if (fallbackText) {
      speakWithWebSpeechFallback(fallbackText, token, volume, options?.onEnd);
    } else if (options?.onEnd) {
      options.onEnd();
    }
    return;
  }

  const ctx = getVoiceAudioContext();
  if (!ctx) {
    speakWithWebSpeechFallback(fallbackText, token, volume, options?.onEnd);
    return;
  }

  void (async () => {
    const buffers = await Promise.all(
      clipIds.map((id) => decodeClipBuffer(ctx, id)),
    );
    if (token !== playbackToken) {
      return;
    }

    if (buffers.some((b) => b === null)) {
      speakWithWebSpeechFallback(fallbackText, token, volume, options?.onEnd);
      return;
    }

    const validBuffers = buffers as AudioBuffer[];

    if (ctx.state !== "running") {
      try {
        await ctx.resume();
      } catch {
        // Ignore resume rejection if called outside gesture; attempt playback anyway
      }
      if (token !== playbackToken) {
        return;
      }
    }

    try {
      const gain = ctx.createGain();
      // Slight presence boost (capped safely) since voice clips are normalized to -16 LUFS
      gain.gain.setValueAtTime(Math.min(1.08, volume * 1.05), ctx.currentTime);
      gain.connect(ctx.destination);
      activeGainNode = gain;

      let cursor = ctx.currentTime + 0.015;
      const startAt = cursor;
      const scheduled: AudioBufferSourceNode[] = [];

      for (let i = 0; i < validBuffers.length; i += 1) {
        const buf = validBuffers[i]!;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(gain);
        src.start(cursor);
        scheduled.push(src);
        cursor += buf.duration + (i < validBuffers.length - 1 ? gapSec : 0);
      }

      activeSources = scheduled;
      const totalMs = Math.max(250, (cursor - startAt) * 1000);

      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        if (activeFailsafeTimer !== null) {
          window.clearTimeout(activeFailsafeTimer);
          activeFailsafeTimer = null;
        }
        if (token === playbackToken) {
          clearActivePlaybackNodes();
          options?.onEnd?.();
        }
      };

      const lastSource = scheduled[scheduled.length - 1];
      if (lastSource) {
        lastSource.onended = finish;
      }

      // Failsafe in case iOS suspends the AudioContext mid-utterance
      activeFailsafeTimer = window.setTimeout(finish, totalMs + 1800);
    } catch {
      if (token === playbackToken) {
        speakWithWebSpeechFallback(fallbackText, token, volume, options?.onEnd);
      }
    }
  })();
}

/**
 * Convenience helper for playing a single voice clip by ID.
 */
export function speakVoiceClip(
  clipId: VoiceClipId,
  options?: SpeakVoiceOptions,
): void {
  speakVoiceClips([clipId], options);
}

/**
 * Silently fetches and decodes a set of clips in the background so upcoming
 * spoken prompts start with zero latency.
 */
export function prefetchVoiceClips(clipIds: readonly VoiceClipId[]): void {
  const ctx = getVoiceAudioContext();
  if (!ctx || clipIds.length === 0) {
    return;
  }
  const unique = Array.from(new Set(clipIds));
  void (async () => {
    const batchSize = 4;
    for (let i = 0; i < unique.length; i += batchSize) {
      const slice = unique.slice(i, i + batchSize);
      await Promise.all(slice.map((id) => decodeClipBuffer(ctx, id)));
    }
  })();
}

/**
 * Checks how many clips from the Kokoro voice pack are currently cached in
 * Cache Storage for offline playback.
 */
export async function getVoiceCacheStatus(): Promise<VoiceCacheStatus> {
  const totalCount = ALL_VOICE_CLIP_IDS.length;
  const cache = await openVoiceCache();
  if (!cache) {
    return {
      cachedCount: 0,
      totalCount,
      isFullyCached: false,
      cacheSupported: false,
    };
  }

  let cachedCount = 0;
  try {
    const keys = await cache.keys();
    const cachedPaths = new Set(
      keys.map((req) => {
        try {
          return new URL(req.url).pathname;
        } catch {
          return req.url;
        }
      }),
    );
    for (const id of ALL_VOICE_CLIP_IDS) {
      const path = new URL(resolveClipUrl(id), window.location.origin).pathname;
      if (cachedPaths.has(path)) {
        cachedCount += 1;
      }
    }
  } catch {
    cachedCount = 0;
  }

  return {
    cachedCount,
    totalCount,
    isFullyCached: cachedCount >= totalCount,
    cacheSupported: true,
  };
}

/**
 * Downloads and stores all voice pack clips into Cache Storage so Commute Mode,
 * Ear Trainer Pocket Mode, and Micro-Sprints work 100% offline.
 */
export async function preloadAllVoiceClips(
  onProgress?: (progress: { loaded: number; total: number }) => void,
): Promise<{ cachedCount: number; totalCount: number; failedCount: number }> {
  const totalCount = ALL_VOICE_CLIP_IDS.length;
  const cache = await openVoiceCache();
  let loaded = 0;
  let failedCount = 0;

  const batchSize = 6;
  for (let i = 0; i < ALL_VOICE_CLIP_IDS.length; i += batchSize) {
    const batch = ALL_VOICE_CLIP_IDS.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (clipId) => {
        const url = resolveClipUrl(clipId);
        try {
          if (cache) {
            const existing = await cache.match(url);
            if (existing && existing.ok) {
              loaded += 1;
              return;
            }
          }
          const res = await fetch(url, { cache: "default" });
          const ct = res.headers.get("content-type") || "";
          if (!res.ok || ct.includes("text/html")) {
            failedCount += 1;
            return;
          }
          if (cache) {
            await cache.put(url, res.clone());
          }
          loaded += 1;
        } catch {
          failedCount += 1;
        }
      }),
    );
    onProgress?.({ loaded, total: totalCount });
  }

  return {
    cachedCount: loaded,
    totalCount,
    failedCount,
  };
}
