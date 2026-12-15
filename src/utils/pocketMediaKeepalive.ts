import { buildSilentWavDataUri } from "./iosAudioSession";

export interface PocketMediaHandlers {
  /** Lock-screen / media notification title */
  title?: string;
  /** Lock-screen / media notification subtitle (shown as album) */
  subtitle: string;
  onPlay: () => void;
  onPause: () => void;
  onNext: () => void;
  onPrevious?: () => void;
}

const DEFAULT_TITLE = "Circle of Fifths · Pocket Mode";

/**
 * Lightweight looping silent `<audio>` bridge + MediaSession controller used
 * while hands-free Pocket Modes are running.
 *
 * Keeps mobile browser audio active across silent think pauses when the phone
 * is locked or in a pocket (and keeps background desktop tabs exempt from
 * aggressive audio/timer throttling), while wiring Bluetooth earbud &
 * lock-screen Play/Pause/Next/Previous buttons to the active session.
 */
export class PocketMediaKeepalive {
  private audioEl: HTMLAudioElement | null = null;
  private isActive = false;
  private currentTitle = DEFAULT_TITLE;
  private currentSubtitle = "";

  start(handlers: PocketMediaHandlers): void {
    if (typeof document === "undefined") return;
    this.isActive = true;
    this.currentTitle = handlers.title ?? DEFAULT_TITLE;
    this.currentSubtitle = handlers.subtitle;

    if (!this.audioEl) {
      const el = document.createElement("audio");
      el.loop = true;
      el.preload = "auto";
      el.setAttribute("playsinline", "");
      el.setAttribute("webkit-playsinline", "");
      el.src = buildSilentWavDataUri();
      this.audioEl = el;
    }

    this.ensureAudioPlaying();

    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      try {
        const ms = navigator.mediaSession;
        this.applyMetadata();
        ms.playbackState = "playing";
        ms.setActionHandler("play", () => handlers.onPlay());
        ms.setActionHandler("pause", () => handlers.onPause());
        ms.setActionHandler("stop", () => handlers.onPause());
        ms.setActionHandler("nexttrack", () => handlers.onNext());
        ms.setActionHandler(
          "previoustrack",
          handlers.onPrevious ? () => handlers.onPrevious?.() : null,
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
    if (!this.isActive || !this.audioEl) return;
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
        });
      }
    } catch {
      // ignore
    }
  }

  stop(): void {
    this.isActive = false;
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
