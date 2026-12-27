/**
 * Off-main-thread periodic ticker backed by an inline Blob Web Worker with a
 * graceful main-thread `setInterval` fallback.
 *
 * Why this is needed for background metronome playback:
 * - Browsers throttle main-thread `setTimeout`/`setInterval` to >= 1000 ms (or
 *   suspend them) once a tab is hidden or a phone screen locks.
 * - A dedicated Web Worker ticker paired with an expanded Web Audio lookahead
 *   window keeps lookahead scheduling steady while the app is backgrounded.
 */

const WORKER_SOURCE = `
let timerId = null;
self.onmessage = function (event) {
  const data = event.data;
  if (!data || typeof data !== "object") return;
  if (data.type === "start") {
    if (timerId !== null) {
      clearInterval(timerId);
    }
    const ms = Math.max(10, Number(data.intervalMs) || 25);
    timerId = setInterval(function () {
      self.postMessage("tick");
    }, ms);
  } else if (data.type === "stop") {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }
};
`;

export class BackgroundTicker {
  private worker: Worker | null = null;
  private workerFailed = false;
  private fallbackIntervalId: number | null = null;
  private onTickCallback: (() => void) | null = null;

  private ensureWorker(): Worker | null {
    if (this.worker || this.workerFailed) {
      return this.worker;
    }
    if (
      typeof Worker === "undefined" ||
      typeof Blob === "undefined" ||
      typeof URL === "undefined" ||
      typeof URL.createObjectURL !== "function"
    ) {
      this.workerFailed = true;
      return null;
    }

    let objectUrl: string | null = null;
    try {
      const blob = new Blob([WORKER_SOURCE], {
        type: "application/javascript",
      });
      objectUrl = URL.createObjectURL(blob);
      const worker = new Worker(objectUrl);
      worker.onmessage = () => {
        this.onTickCallback?.();
      };
      worker.onerror = () => {
        // Fall back to main-thread interval if worker errors at runtime
        const activeCallback = this.onTickCallback;
        this.terminateWorker();
        this.workerFailed = true;
        if (activeCallback && this.fallbackIntervalId === null) {
          this.fallbackIntervalId = window.setInterval(() => {
            this.onTickCallback?.();
          }, 25);
        }
      };
      this.worker = worker;
      return worker;
    } catch {
      this.workerFailed = true;
      return null;
    } finally {
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // Ignore revoke failures
        }
      }
    }
  }

  private terminateWorker(): void {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // Ignore termination failures
      }
      this.worker = null;
    }
  }

  start(intervalMs: number, onTick: () => void): void {
    this.stop();
    this.onTickCallback = onTick;
    const safeMs = Math.max(10, Math.round(intervalMs));

    const worker = this.ensureWorker();
    if (worker) {
      try {
        worker.postMessage({ type: "start", intervalMs: safeMs });
        return;
      } catch {
        this.terminateWorker();
        this.workerFailed = true;
      }
    }

    if (typeof window !== "undefined") {
      this.fallbackIntervalId = window.setInterval(() => {
        this.onTickCallback?.();
      }, safeMs);
    }
  }

  stop(): void {
    this.onTickCallback = null;
    if (this.worker) {
      try {
        this.worker.postMessage({ type: "stop" });
      } catch {
        this.terminateWorker();
      }
    }
    if (this.fallbackIntervalId !== null && typeof window !== "undefined") {
      window.clearInterval(this.fallbackIntervalId);
      this.fallbackIntervalId = null;
    }
  }

  dispose(): void {
    this.stop();
    this.terminateWorker();
  }
}
