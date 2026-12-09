/**
 * Minimal IndexedDB wrapper for offline riff audio blob persistence.
 * Keeps large audio binaries out of localStorage while falling back cleanly
 * if IndexedDB is unavailable (e.g., restricted private browsing).
 */

const DB_NAME = "adhd_guitar_audio_v1";
const DB_VERSION = 1;
const STORE_NAME = "riffs";

export interface StoredRiffRecord {
  id: string;
  blob: Blob;
  savedAt: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

export function isIndexedDbAvailable(): boolean {
  return (
    typeof window !== "undefined" &&
    "indexedDB" in window &&
    window.indexedDB !== null
  );
}

function openAudioDb(): Promise<IDBDatabase> {
  if (!isIndexedDbAvailable()) {
    return Promise.reject(
      new Error("IndexedDB is unavailable in this browser."),
    );
  }

  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        dbPromise = null;
        reject(
          request.error ?? new Error("Failed to open IndexedDB audio store."),
        );
      };
    } catch (error) {
      dbPromise = null;
      reject(error);
    }
  });

  return dbPromise;
}

export async function saveAudioBlob(id: string, blob: Blob): Promise<boolean> {
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const record: StoredRiffRecord = {
        id,
        blob,
        savedAt: new Date().toISOString(),
      };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error("IndexedDB write failed."));
      tx.onabort = () =>
        reject(tx.error ?? new Error("IndexedDB write aborted."));
    });
    return true;
  } catch {
    return false;
  }
}

export async function getAudioBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openAudioDb();
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => {
        const result = req.result as StoredRiffRecord | undefined;
        resolve(result?.blob ?? null);
      };
      req.onerror = () =>
        reject(req.error ?? new Error("IndexedDB read failed."));
    });
  } catch {
    return null;
  }
}

export async function deleteAudioBlob(id: string): Promise<boolean> {
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error("IndexedDB delete failed."));
    });
    return true;
  } catch {
    return false;
  }
}

export async function clearAllAudioBlobs(): Promise<boolean> {
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error("IndexedDB clear failed."));
    });
    return true;
  } catch {
    return false;
  }
}
