import { useCallback, useEffect, useRef, useState } from "react";
import type { RiffClipMetadata } from "../types/practice";
import { createId } from "../context/PracticeContext";
import {
  deleteAudioBlob,
  getAudioBlob,
  isIndexedDbAvailable,
  saveAudioBlob,
} from "../utils/idbAudioStore";
import { fetchRemoteRiffAudioBlob } from "../data/fretflow";
import { requestDurableStorageOnce } from "./useLocalStorage";
import { acquireMicAudioSession } from "../utils/iosAudioSession";

const PREFERRED_MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/ogg;codecs=opus",
] as const;

export function detectSupportedAudioMimeType(): string {
  if (
    typeof window === "undefined" ||
    typeof MediaRecorder === "undefined" ||
    typeof MediaRecorder.isTypeSupported !== "function"
  ) {
    return "";
  }

  for (const mime of PREFERRED_MIME_TYPES) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // Continue trying fallback MIME types
    }
  }
  return "";
}

export function getExtensionForMimeType(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes("mp4") || lower.includes("m4a") || lower.includes("aac")) {
    return "m4a";
  }
  if (lower.includes("ogg")) {
    return "ogg";
  }
  if (lower.includes("wav")) {
    return "wav";
  }
  return "webm";
}

export interface UseRiffRecorderOptions {
  userId: string;
  clips: RiffClipMetadata[];
  activeProjectId: string | null;
  activeProjectTitle: string | null;
  onAddClip: (clip: RiffClipMetadata, audioBlob: Blob) => void;
  onDeleteClip: (id: string) => void;
}

export function useRiffRecorder(options: UseRiffRecorderOptions) {
  const {
    userId,
    clips,
    activeProjectId,
    activeProjectTitle,
    onAddClip,
    onDeleteClip,
  } = options;

  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [storageMode, setStorageMode] = useState<"indexeddb" | "session">(() =>
    isIndexedDbAvailable() ? "indexeddb" : "session",
  );
  const [clipUrls, setClipUrls] = useState<Record<string, string>>({});
  const [sessionOnlyIds, setSessionOnlyIds] = useState<Record<string, boolean>>(
    {},
  );

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordStartMsRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const urlsRef = useRef<Record<string, string>>({});
  const memoryBlobsRef = useRef<Map<string, Blob>>(new Map());
  const releaseMicSessionRef = useRef<(() => void) | null>(null);
  const recordRequestIdRef = useRef<number>(0);

  const releaseMicSession = useCallback(() => {
    if (releaseMicSessionRef.current) {
      releaseMicSessionRef.current();
      releaseMicSessionRef.current = null;
    }
  }, []);

  const activeProjectIdRef = useRef<string | null>(activeProjectId);
  const activeProjectTitleRef = useRef<string | null>(activeProjectTitle);
  const onAddClipRef = useRef(onAddClip);

  useEffect(() => {
    activeProjectIdRef.current = activeProjectId;
    activeProjectTitleRef.current = activeProjectTitle;
  }, [activeProjectId, activeProjectTitle]);

  useEffect(() => {
    onAddClipRef.current = onAddClip;
  }, [onAddClip]);

  // Hydrate ObjectURLs for clips stored in IndexedDB and clean up removed clips
  useEffect(() => {
    let cancelled = false;
    const validIds = new Set(clips.map((c) => c.id));

    // Revoke URLs for clips no longer in metadata
    Object.keys(urlsRef.current).forEach((id) => {
      if (!validIds.has(id)) {
        URL.revokeObjectURL(urlsRef.current[id]);
        delete urlsRef.current[id];
        memoryBlobsRef.current.delete(id);
      }
    });

    async function hydrateMissingClips() {
      const updates: Record<string, string> = {};
      for (const clip of clips) {
        if (urlsRef.current[clip.id]) {
          continue;
        }
        const inMemory = memoryBlobsRef.current.get(clip.id);
        let blob = inMemory ?? (await getAudioBlob(clip.id));
        if (!blob && clip.remoteAudioFile) {
          try {
            blob = await fetchRemoteRiffAudioBlob(userId, clip);
            if (blob) {
              memoryBlobsRef.current.set(clip.id, blob);
              void saveAudioBlob(clip.id, blob);
            }
          } catch {
            // Offline or unreachable — clip will retry on next load/sync
          }
        }
        if (blob && !cancelled) {
          const url = URL.createObjectURL(blob);
          urlsRef.current[clip.id] = url;
          updates[clip.id] = url;
        }
      }
      if (!cancelled && Object.keys(updates).length > 0) {
        setClipUrls({ ...urlsRef.current });
      }
    }

    void hydrateMissingClips();

    return () => {
      cancelled = true;
    };
  }, [clips, userId]);

  // Cleanup active recording and ObjectURLs on unmount
  useEffect(() => {
    return () => {
      recordRequestIdRef.current += 1;
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      releaseMicSession();
      Object.values(urlsRef.current).forEach((url) => URL.revokeObjectURL(url));
      urlsRef.current = {};
    };
  }, [releaseMicSession]);

  const isSupported =
    typeof window !== "undefined" &&
    typeof MediaRecorder !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia);

  const stopRecording = useCallback(() => {
    recordRequestIdRef.current += 1;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    } else {
      releaseMicSession();
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
  }, [releaseMicSession]);

  const startRecording = useCallback(async () => {
    setError(null);

    if (!isSupported) {
      setError(
        "Audio recording is not supported in this browser context. Try HTTPS or a modern mobile browser.",
      );
      return;
    }

    recordRequestIdRef.current += 1;
    const requestId = recordRequestIdRef.current;
    releaseMicSession();
    const releaseMic = acquireMicAudioSession();
    releaseMicSessionRef.current = releaseMic;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });

      if (recordRequestIdRef.current !== requestId) {
        stream.getTracks().forEach((track) => track.stop());
        releaseMic();
        return;
      }

      mediaStreamRef.current = stream;
      chunksRef.current = [];

      const mimeType = detectSupportedAudioMimeType();
      const recorderOptions: MediaRecorderOptions = mimeType
        ? { mimeType }
        : {};
      const recorder = new MediaRecorder(stream, recorderOptions);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const finalStream = mediaStreamRef.current;
        if (finalStream) {
          finalStream.getTracks().forEach((track) => track.stop());
          mediaStreamRef.current = null;
        }
        releaseMic();
        if (releaseMicSessionRef.current === releaseMic) {
          releaseMicSessionRef.current = null;
        }

        const resolvedMime = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: resolvedMime });
        chunksRef.current = [];

        if (blob.size === 0) {
          return;
        }

        const durationSeconds = Math.max(
          1,
          Math.round((Date.now() - recordStartMsRef.current) / 1000),
        );
        const clipId = createId("riff");
        const now = new Date();
        const timeTag = now.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
        const label = activeProjectTitleRef.current
          ? `${activeProjectTitleRef.current} · ${timeTag}`
          : `Riff Idea · ${timeTag}`;

        const objectUrl = URL.createObjectURL(blob);
        urlsRef.current[clipId] = objectUrl;
        memoryBlobsRef.current.set(clipId, blob);
        setClipUrls({ ...urlsRef.current });

        void saveAudioBlob(clipId, blob).then((savedToIdb) => {
          if (savedToIdb) {
            requestDurableStorageOnce();
            setStorageMode("indexeddb");
          } else {
            setStorageMode("session");
            setSessionOnlyIds((prev) => ({ ...prev, [clipId]: true }));
          }
        });

        onAddClipRef.current(
          {
            id: clipId,
            projectId: activeProjectIdRef.current,
            label,
            durationSeconds,
            mimeType: resolvedMime,
            createdAt: now.toISOString(),
          },
          blob,
        );
      };

      recorder.onerror = () => {
        setError("Recording stopped unexpectedly. Please try again.");
        stopRecording();
      };

      recordStartMsRef.current = Date.now();
      setRecordingSeconds(0);
      recorder.start(250);
      setIsRecording(true);

      timerRef.current = window.setInterval(() => {
        setRecordingSeconds(
          Math.floor((Date.now() - recordStartMsRef.current) / 1000),
        );
      }, 250);
    } catch (err) {
      releaseMic();
      if (releaseMicSessionRef.current === releaseMic) {
        releaseMicSessionRef.current = null;
      }
      if (recordRequestIdRef.current !== requestId) {
        return;
      }
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        setError(
          "Microphone permission was declined. Enable mic access in browser settings to capture riffs.",
        );
      } else {
        setError(
          "Could not access microphone. Check that no other app is locking audio input.",
        );
      }
      setIsRecording(false);
    }
  }, [isSupported, releaseMicSession, stopRecording]);

  const toggleRecording = useCallback(() => {
    if (isRecording) {
      stopRecording();
    } else {
      void startRecording();
    }
  }, [isRecording, startRecording, stopRecording]);

  const removeClip = useCallback(
    async (clipId: string) => {
      if (urlsRef.current[clipId]) {
        URL.revokeObjectURL(urlsRef.current[clipId]);
        delete urlsRef.current[clipId];
        setClipUrls({ ...urlsRef.current });
      }
      memoryBlobsRef.current.delete(clipId);
      setSessionOnlyIds((prev) => {
        if (!prev[clipId]) return prev;
        const copy = { ...prev };
        delete copy[clipId];
        return copy;
      });
      await deleteAudioBlob(clipId);
      onDeleteClip(clipId);
    },
    [onDeleteClip],
  );

  const downloadClip = useCallback(
    async (clip: RiffClipMetadata) => {
      let url = urlsRef.current[clip.id];
      let ephemeral = false;

      if (!url) {
        let blob =
          memoryBlobsRef.current.get(clip.id) ?? (await getAudioBlob(clip.id));
        if (!blob && clip.remoteAudioFile) {
          try {
            blob = await fetchRemoteRiffAudioBlob(userId, clip);
          } catch {
            blob = null;
          }
        }
        if (!blob) {
          setError(
            "Audio data for this clip is not available offline or on the server.",
          );
          return;
        }
        url = URL.createObjectURL(blob);
        ephemeral = true;
      }

      const ext = getExtensionForMimeType(clip.mimeType);
      const safeName = clip.label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "");

      const link = document.createElement("a");
      link.href = url;
      link.download = `${safeName || "riff-clip"}.${ext}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      if (ephemeral) {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    },
    [userId],
  );

  return {
    isSupported,
    isRecording,
    recordingSeconds,
    error,
    clearError: () => setError(null),
    storageMode,
    clipUrls,
    sessionOnlyIds,
    startRecording,
    stopRecording,
    toggleRecording,
    removeClip,
    downloadClip,
  };
}
