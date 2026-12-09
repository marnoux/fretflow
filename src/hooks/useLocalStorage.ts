import { useCallback, useEffect, useRef, useState } from "react";

let persistenceRequested = false;

/**
 * Requests durable storage once to reduce OS eviction of IndexedDB riff audio
 * under low-disk conditions. Fails silently on unsupported browsers.
 */
export function requestDurableStorageOnce(): void {
  if (persistenceRequested || typeof navigator === "undefined") {
    return;
  }
  persistenceRequested = true;
  try {
    if (navigator.storage && typeof navigator.storage.persist === "function") {
      void navigator.storage.persist().catch(() => {
        // Silent fallback when browser denies or does not support persistence
      });
    }
  } catch {
    // Ignore storage API restrictions
  }
}

export function readSafeLocalStorage<T>(
  key: string,
  fallback: () => T,
  deserialize?: (raw: unknown) => T | null,
): { value: T; error: string | null } {
  if (typeof window === "undefined") {
    return { value: fallback(), error: null };
  }

  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) {
      return { value: fallback(), error: null };
    }
    const parsed: unknown = JSON.parse(raw);
    if (deserialize) {
      const validated = deserialize(parsed);
      if (validated !== null) {
        return { value: validated, error: null };
      }
      return { value: fallback(), error: null };
    }
    return { value: parsed as T, error: null };
  } catch {
    return {
      value: fallback(),
      error:
        "Local storage unavailable — changes will stay in memory for this session.",
    };
  }
}

export function writeSafeLocalStorage<T>(key: string, value: T): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    requestDurableStorageOnce();
    return null;
  } catch {
    return "Could not save to local storage (storage may be full or restricted). Export a JSON backup in Settings.";
  }
}

/**
 * Versioned, safe JSON read/write hook synced to localStorage.
 */
export function useLocalStorage<T>(
  key: string,
  initialValue: () => T,
  deserialize?: (raw: unknown) => T | null,
) {
  const initialRead = useRef<{ value: T; error: string | null } | null>(null);
  if (initialRead.current === null) {
    initialRead.current = readSafeLocalStorage(key, initialValue, deserialize);
  }

  const [storedValue, setStoredValue] = useState<T>(initialRead.current.value);
  const [storageWarning, setStorageWarning] = useState<string | null>(
    initialRead.current.error,
  );
  const hasHydratedRef = useRef(false);

  useEffect(() => {
    if (!hasHydratedRef.current) {
      hasHydratedRef.current = true;
      return;
    }
    const err = writeSafeLocalStorage(key, storedValue);
    setStorageWarning(err);
  }, [key, storedValue]);

  const setValue = useCallback((next: T | ((prev: T) => T)) => {
    setStoredValue((prev) =>
      typeof next === "function" ? (next as (p: T) => T)(prev) : next,
    );
  }, []);

  return {
    value: storedValue,
    setValue,
    storageWarning,
  };
}
