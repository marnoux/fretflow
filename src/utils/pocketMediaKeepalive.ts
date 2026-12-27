import { buildSilentWavDataUri } from "./iosAudioSession";

export interface PocketMediaHandlers {
  /** Lock-screen / media notification title */
  title?: string;
  /** Lock-screen / media notification subtitle (shown as album) */
  subtitle: string;
  onPlay: () => void;
  onPause: () => void;
  onStop?: () => void;
  onNext?: () => void;
  onPrevious?: () => void;
}

const DEFAULT_TITLE = "Circle of Fifths · Pocket Mode";

const MEDIA_ARTWORK: MediaImage[] = [
  { src: "/pwa-192x192.png", sizes: "192x192", type: "image/png" },
  { src: "/pwa-512x512.png", sizes: "512x512", type: "image/png" },
];

/**
 * Lightweight looping silent `<audio>` bridge + MediaSession controller used
 * while hands-free Pocket Modes and background Metronome playback are running.
 *
 * Keeps mobile browser audio active when the phone is locked or the user
 * switches apps (and keeps background tabs exempt from aggressive audio/timer
 * throttling), while wiring Bluetooth earbud & lock-screen Play/Pause/Stop/
 * Next/Previous buttons to the active session.
 */
export class PocketMediaKeepalive {
  private audioEl: HTMLAudioElement | null = null;
  private isActive = false;
  private isPaused = false;
  private handlers: PocketMediaHandlers | null = null;
  private currentTitle = DEFAULT_TITLE;
  private currentSubtitle = "";

  private ensureAudioElement(): HTMLAudioElement {
    if (this.audioEl) {
      return this.audioEl;
    }

    const el = document.createElement("audio");
    el.loop = true;
    el.preload = "auto";
    el.setAttribute("playsinline", "");
    el.setAttribute("webkit-playsinline", "");
    el.src = buildSilentWavDataUri();

    // Sync OS / Control Center / headphone play/pause toggles that act directly
    // on the <audio> element instead of dispatching MediaSession action handlers.
    el.addEventListener("pause", () => {
      if (!this.isActive || this.isPaused) {
        return;
      }
      this.handlers?.onPause();
    });
    el.addEventListener("play", () => {
      if (!this.isActive || !this.isPaused) {
        return;
      }
      this.handlers?.onPlay();
    });

    this.audioEl = el;
    return el;
  }

  start(handlers: PocketMediaHandlers): void {
    if (typeof document === "undefined") return;
    this.handlers = handlers;
    this.isActive = true;
    this.isPaused = false;
    this.currentTitle = handlers.title ?? DEFAULT_TITLE;
    this.currentSubtitle = handlers.subtitle;

    this.ensureAudioElement();
    this.ensureAudioPlaying();

    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      try {
        const ms = navigator.mediaSession;
        this.applyMetadata();
        ms.playbackState = "playing";
        ms.setActionHandler("play", () => this.handlers?.onPlay());
        ms.setActionHandler("pause", () => this.handlers?.onPause());
        ms.setActionHandler("stop", () => {
          if (this.handlers?.onStop) {
            this.handlers.onStop();
          } else {
            this.handlers?.onPause();
          }
        });
        ms.setActionHandler(
          "nexttrack",
          handlers.onNext ? () => this.handlers?.onNext?.() : null,
        );
        ms.setActionHandler(
          "previoustrack",
          handlers.onPrevious ? () => this.handlers?.onPrevious?.() : null,
        );
      } catch {
        // MediaSession action unsupported on this platform
      }
    }
  }

  /**
   * Re-asserts the looping silent audio element if it was paused by an OS
   * interruption (e.g. notification or brief audio route change).
   */
  ensureAudioPlaying(): void {
    if (!this.isActive || this.isPaused || !this.audioEl) return;
    if (!this.audioEl.paused) return;
    try {
      const promise = this.audioEl.play();
      if (promise && typeof promise.catch === "function") {
        void promise.catch(() => {
          // Ignore autoplay rejection if triggered outside user gesture
        });
      }
    } catch {
      // ignore
    }
  }

  /**
   * Pauses the keepalive audio while keeping MediaSession metadata and the
   * "play" handler registered so users can resume from the lock screen or
   * Bluetooth headphones.
   */
  pause(): void {
    if (!this.isActive) return;
    this.isPaused = true;
    if (this.audioEl && !this.audioEl.paused) {
      try {
        this.audioEl.pause();
      } catch {
        // ignore
      }
    }
    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      try {
        navigator.mediaSession.playbackState = "paused";
      } catch {
        // ignore
      }
    }
  }

  updateSubtitle(subtitle: string): void {
    this.currentSubtitle = subtitle;
    if (!this.isActive) return;
    this.applyMetadata();
  }

  updateMetadata(meta: { title?: string; subtitle?: string }): void {
    if (meta.title !== undefined) {
      this.currentTitle = meta.title;
    }
    if (meta.subtitle !== undefined) {
      this.currentSubtitle = meta.subtitle;
    }
    if (!this.isActive) return;
    this.applyMetadata();
  }

  private applyMetadata(): void {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    try {
      if (typeof MediaMetadata !== "undefined") {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: this.currentTitle,
          artist: "FretFlow",
          album: this.currentSubtitle,
          artwork: MEDIA_ARTWORK,
        });
      }
    } catch {
      // ignore
    }
  }

  stop(): void {
    this.isActive = false;
    this.isPaused = false;
    this.handlers = null;
    if (this.audioEl && !this.audioEl.paused) {
      try {
        this.audioEl.pause();
      } catch {
        // ignore
      }
    }
    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      try {
        const ms = navigator.mediaSession;
        ms.playbackState = "none";
        ms.setActionHandler("play", null);
        ms.setActionHandler("pause", null);
        ms.setActionHandler("stop", null);
        ms.setActionHandler("nexttrack", null);
        ms.setActionHandler("previoustrack", null);
      } catch {
        // ignore
      }
    }
  }
}
