import { useEffect, useRef, useState } from "react";

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: "release", listener: () => void) => void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: "screen") => Promise<WakeLockSentinelLike>;
  };
}

/**
 * Automatically acquires Screen Wake Lock while a timer or metronome is active,
 * re-acquires on visibilitychange, and fails silently on unsupported browsers.
 */
export function useWakeLock(isActive: boolean) {
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  useEffect(() => {
    const wakeLockApi =
      typeof navigator !== "undefined"
        ? (navigator as unknown as NavigatorWithWakeLock).wakeLock
        : undefined;

    if (!wakeLockApi || typeof wakeLockApi.request !== "function") {
      setIsLocked(false);
      return;
    }

    let cancelled = false;

    const releaseLock = async () => {
      const current = sentinelRef.current;
      sentinelRef.current = null;
      if (current && !current.released) {
        try {
          await current.release();
        } catch {
          // Ignore already-released errors
        }
      }
      if (!cancelled) {
        setIsLocked(false);
      }
    };

    const requestLock = async () => {
      if (cancelled || document.visibilityState !== "visible") {
        return;
      }
      if (sentinelRef.current && !sentinelRef.current.released) {
        return;
      }
      try {
        const sentinel = await wakeLockApi.request("screen");
        if (cancelled) {
          await sentinel.release().catch(() => {});
          return;
        }
        sentinelRef.current = sentinel;
        setIsLocked(true);
        sentinel.addEventListener?.("release", () => {
          if (sentinelRef.current === sentinel) {
            sentinelRef.current = null;
            if (!cancelled) {
              setIsLocked(false);
            }
          }
        });
      } catch {
        // Silent failure on low battery, older iOS Safari, or background tab
        if (!cancelled) {
          setIsLocked(false);
        }
      }
    };

    if (isActive) {
      void requestLock();
    } else {
      void releaseLock();
    }

    const handleVisibilityChange = () => {
      if (isActive && document.visibilityState === "visible") {
        void requestLock();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      void releaseLock();
    };
  }, [isActive]);

  return { isLocked };
}
