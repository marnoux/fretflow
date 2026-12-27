/**
 * Manages the iOS Safari / WebKit / PWA audio session so Web Audio synthesis
 * (metronome, scale player, ear trainer, note trainer) and riff playback remain
 * audible when the iPhone hardware Ring/Silent switch is set to Silent.
 *
 * Why this is needed:
 * - On iOS, `navigator.audioSession.type` defaults to `"auto"`, which maps
 *   Web Audio (`AudioContext`) to `AVAudioSessionCategoryAmbient` — a category
 *   that iOS mutes whenever the physical silent switch is on.
 * - Setting `navigator.audioSession.type = "playback"` (iOS 16.4+ / Safari 17+)
 *   switches WebKit to `AVAudioSessionCategoryPlayback`, matching native music
 *   apps so audio plays at media volume regardless of the silent switch.
 * - While a microphone stream (`getUserMedia`) is active (Guitar Mic, Voice
 *   mode, Riff Capture), we switch to `"play-and-record"` so both mic capture
 *   and speaker playback work and still bypass the silent switch, then restore
 *   `"playback"` when the mic closes.
 * - On background/foreground transitions, we cycle the session type to work
 *   around WebKit's `RemoteAudioSession` category cache (WebKit bug 323104) and
 *   resume any `AudioContext` left in `"suspended"` or Safari's `"interrupted"`
 *   state.
 * - On older iOS devices (< 16.4) without `navigator.audioSession`, we fall
 *   back to a looping silent `<audio>` WAV bridge while the page is visible.
 */

export type AudioSessionType =
  | "auto"
  | "playback"
  | "transient"
  | "transient-solo"
  | "ambient"
  | "play-and-record";

export type AudioSessionState = "active" | "interrupted" | "inactive";

type ExtendedAudioContextState = AudioContextState | "interrupted";

interface AudioSessionLike {
  type: AudioSessionType;
  readonly state?: AudioSessionState;
  addEventListener?: (type: "statechange", listener: () => void) => void;
  removeEventListener?: (type: "statechange", listener: () => void) => void;
}

interface NavigatorWithAudioSession {
  audioSession?: AudioSessionLike;
}

let initialized = false;
let activeMicCount = 0;
let activeBackgroundAudioCount = 0;
let sessionNeedsReassert = false;

const trackedContexts = new Set<AudioContext>();
const primedContexts = new WeakSet<AudioContext>();

let silentFallbackAudio: HTMLAudioElement | null = null;
let silentFallbackPlayPending = false;
let silentFallbackPlayToken = 0;
let cachedSilentWavDataUri: string | null = null;

/**
 * Detects iOS / iPadOS devices (including iPadOS desktop-class Safari UA).
 */
export function isIosDevice(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }
  const ua = navigator.userAgent || "";
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function getAudioSession(): AudioSessionLike | null {
  if (typeof navigator === "undefined") {
    return null;
  }
  const session = (navigator as unknown as NavigatorWithAudioSession)
    .audioSession;
  if (!session || typeof session !== "object" || !("type" in session)) {
    return null;
  }
  return session;
}

function getDesiredSessionType(): AudioSessionType {
  return activeMicCount > 0 ? "play-and-record" : "playback";
}

function applyAudioSessionType(
  target: AudioSessionType,
  forceCycle = false,
): boolean {
  const session = getAudioSession();
  if (!session) {
    return false;
  }
  try {
    if (forceCycle && session.type === target) {
      // Force WebKit to push a fresh SetCategory IPC even if its cached type
      // already matches `target` after a GPU process relaunch or interruption.
      session.type = target === "playback" ? "ambient" : "auto";
    }
    if (session.type !== target) {
      session.type = target;
    }
    return session.type === target;
  } catch {
    return false;
  }
}

/**
 * Builds a tiny valid 0.5 s 22.05 kHz 16-bit mono PCM silent WAV data URI for
 * older iOS versions that do not expose `navigator.audioSession`.
 */
export function buildSilentWavDataUri(): string {
  if (cachedSilentWavDataUri) {
    return cachedSilentWavDataUri;
  }

  const sampleRate = 22050;
  const numChannels = 1;
  const bitsPerSample = 16;
  const numSamples = 11025; // 0.5 seconds of digital silence
  const blockAlign = numChannels * (bitsPerSample / 8);
  const byteRate = sampleRate * blockAlign;
  const dataSize = numSamples * blockAlign;

  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);
  // Remaining sample bytes are zero-initialized (signed 16-bit PCM silence)

  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 4096;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }

  cachedSilentWavDataUri = `data:audio/wav;base64,${btoa(binary)}`;
  return cachedSilentWavDataUri;
}

function startSilentAudioFallback(): void {
  if (
    typeof document === "undefined" ||
    document.visibilityState === "hidden" ||
    !isIosDevice()
  ) {
    return;
  }

  if (!silentFallbackAudio) {
    const el = document.createElement("audio");
    el.loop = true;
    el.preload = "auto";
    el.setAttribute("playsinline", "");
    el.setAttribute("webkit-playsinline", "");
    el.setAttribute("x-webkit-airplay", "deny");
    if ("disableRemotePlayback" in el) {
      el.disableRemotePlayback = true;
    }
    el.src = buildSilentWavDataUri();
    silentFallbackAudio = el;
  }

  if (!silentFallbackAudio.paused || silentFallbackPlayPending) {
    return;
  }

  try {
    const token = ++silentFallbackPlayToken;
    const playPromise = silentFallbackAudio.play();
    if (playPromise && typeof playPromise.then === "function") {
      silentFallbackPlayPending = true;
      void playPromise
        .then(() => {
          if (silentFallbackPlayToken !== token) {
            return;
          }
          silentFallbackPlayPending = false;
          if (
            typeof document !== "undefined" &&
            document.visibilityState === "hidden" &&
            activeBackgroundAudioCount === 0
          ) {
            silentFallbackAudio?.pause();
          }
        })
        .catch(() => {
          if (silentFallbackPlayToken === token) {
            silentFallbackPlayPending = false;
          }
        });
    }
  } catch {
    silentFallbackPlayPending = false;
  }
}

function pauseSilentAudioFallback(): void {
  silentFallbackPlayToken += 1;
  silentFallbackPlayPending = false;
  if (silentFallbackAudio && !silentFallbackAudio.paused) {
    try {
      silentFallbackAudio.pause();
    } catch {
      // Ignore pause errors
    }
  }
}

function primeAudioContext(ctx: AudioContext): void {
  if (primedContexts.has(ctx)) {
    return;
  }
  if ((ctx.state as ExtendedAudioContextState) === "closed") {
    return;
  }
  try {
    const buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
    primedContexts.add(ctx);
  } catch {
    // Ignore priming failures; ctx.resume() handles standard unlock
  }
}

function resumeSingleContext(ctx: AudioContext, prime = false): void {
  const state = ctx.state as ExtendedAudioContextState;
  if (state === "closed") {
    trackedContexts.delete(ctx);
    return;
  }
  if (state !== "running") {
    try {
      void ctx.resume().catch(() => {
        // Ignore resume failure if called outside a user gesture
      });
    } catch {
      // Ignore synchronous resume error
    }
  }
  if (prime) {
    primeAudioContext(ctx);
  }
}

function resumeTrackedContexts(prime = false): void {
  for (const ctx of Array.from(trackedContexts)) {
    resumeSingleContext(ctx, prime);
  }
}

/**
 * Registers an AudioContext for automatic recovery after iOS interruptions
 * or backgrounding, and removes it automatically once closed.
 */
export function registerAudioContext(ctx: AudioContext): AudioContext {
  if ((ctx.state as ExtendedAudioContextState) === "closed") {
    return ctx;
  }
  if (!trackedContexts.has(ctx)) {
    trackedContexts.add(ctx);
    const handleStateChange = () => {
      const state = ctx.state as ExtendedAudioContextState;
      if (state === "closed") {
        trackedContexts.delete(ctx);
        ctx.removeEventListener("statechange", handleStateChange);
      } else if (state === "interrupted") {
        sessionNeedsReassert = true;
      }
    };
    ctx.addEventListener("statechange", handleStateChange);
  }
  return ctx;
}

/**
 * Ensures the browser audio session is configured to bypass the iOS hardware
 * silent switch (`"playback"`, or `"play-and-record"` while a mic is active).
 */
export function ensurePlaybackAudioSession(options?: {
  forceReassert?: boolean;
  fromUserGesture?: boolean;
}): void {
  initIosAudioSession();
  const desired = getDesiredSessionType();
  const shouldCycle = Boolean(options?.forceReassert || sessionNeedsReassert);
  const appliedNative = applyAudioSessionType(desired, shouldCycle);

  if (appliedNative && options?.fromUserGesture) {
    sessionNeedsReassert = false;
  }

  if (!appliedNative && options?.fromUserGesture) {
    startSilentAudioFallback();
  }
}

/**
 * Synchronously unlocks and resumes an AudioContext inside a user gesture,
 * configuring the iOS playback audio session and handling both `"suspended"`
 * and Safari's `"interrupted"` states.
 */
export function unlockAudioContext(ctx: AudioContext): AudioContext {
  registerAudioContext(ctx);
  ensurePlaybackAudioSession({ fromUserGesture: true });
  resumeSingleContext(ctx, true);
  return ctx;
}

/**
 * Switches the audio session to `"play-and-record"` while a microphone stream
 * (`getUserMedia`) is active, then restores `"playback"` once all mic streams
 * have released. Safe to call release multiple times.
 */
export function acquireMicAudioSession(): () => void {
  initIosAudioSession();
  activeMicCount += 1;
  applyAudioSessionType("play-and-record", false);

  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    activeMicCount = Math.max(0, activeMicCount - 1);
    if (activeMicCount === 0) {
      applyAudioSessionType("playback", false);
      resumeTrackedContexts(false);
    }
  };
}

/**
 * Marks that an audio engine (such as the Metronome) intends to keep playing
 * while the app is backgrounded or the phone screen is locked. Prevents
 * visibility-hide handlers from pausing the silent fallback and allows
 * automatic AudioContext recovery after OS interruptions even while hidden.
 */
export function acquireBackgroundAudioSession(): () => void {
  initIosAudioSession();
  activeBackgroundAudioCount += 1;
  applyAudioSessionType(getDesiredSessionType(), false);

  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    activeBackgroundAudioCount = Math.max(0, activeBackgroundAudioCount - 1);
    if (
      activeBackgroundAudioCount === 0 &&
      typeof document !== "undefined" &&
      document.visibilityState === "hidden"
    ) {
      pauseSilentAudioFallback();
    }
  };
}

/**
 * Initializes page-level iOS audio session handling once at app startup.
 * Safe to call multiple times and safe in non-browser environments.
 */
export function initIosAudioSession(): void {
  if (initialized || typeof window === "undefined") {
    return;
  }
  initialized = true;

  // Set playback category eagerly before any AudioContext is constructed.
  applyAudioSessionType(getDesiredSessionType(), false);

  const handleForegroundRestore = () => {
    ensurePlaybackAudioSession({ forceReassert: true, fromUserGesture: false });
    resumeTrackedContexts(false);
  };

  const handleVisibilityChange = () => {
    if (document.visibilityState === "hidden") {
      sessionNeedsReassert = true;
      if (activeBackgroundAudioCount === 0) {
        pauseSilentAudioFallback();
      }
    } else {
      handleForegroundRestore();
    }
  };

  const handlePageHide = () => {
    sessionNeedsReassert = true;
    if (activeBackgroundAudioCount === 0) {
      pauseSilentAudioFallback();
    }
  };

  const handleUserGesture = () => {
    if (trackedContexts.size === 0) {
      // Keep the native AudioSession category declared (and re-asserted after
      // backgrounding) without starting the pre-iOS-16.4 silent <audio>
      // fallback until the user actually engages an audio feature.
      const appliedNative = applyAudioSessionType(
        getDesiredSessionType(),
        sessionNeedsReassert,
      );
      if (appliedNative) {
        sessionNeedsReassert = false;
      }
      return;
    }
    ensurePlaybackAudioSession({ fromUserGesture: true });
    resumeTrackedContexts(true);
  };

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", handleVisibilityChange);
  }
  window.addEventListener("pageshow", handleForegroundRestore);
  window.addEventListener("pagehide", handlePageHide);

  // Capture-phase listeners run before React onClick handlers so the audio
  // session is armed inside the same user gesture before Web Audio starts.
  window.addEventListener("touchend", handleUserGesture, {
    capture: true,
    passive: true,
  });
  window.addEventListener("click", handleUserGesture, {
    capture: true,
    passive: true,
  });
  window.addEventListener("keydown", handleUserGesture, {
    capture: true,
    passive: true,
  });

  const session = getAudioSession();
  session?.addEventListener?.("statechange", () => {
    if (session.state === "interrupted") {
      sessionNeedsReassert = true;
    } else if (
      typeof document === "undefined" ||
      document.visibilityState === "visible" ||
      activeBackgroundAudioCount > 0
    ) {
      if (sessionNeedsReassert) {
        ensurePlaybackAudioSession({
          forceReassert: true,
          fromUserGesture: false,
        });
      }
      resumeTrackedContexts(false);
    }
  });
}
