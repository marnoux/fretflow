import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import {
  DEFAULT_PREFERENCES,
  MAX_PINNED_PROJECTS,
  formatLogSummary,
  type ActiveProject,
  type ClickMode,
  type PracticeAppState,
  type PracticeBucket,
  type PracticeLogEntry,
  type RiffClipMetadata,
  type TempoMode,
  type UserPreferences,
} from "../types/practice";
import type { ScalePlayerPersistedState } from "../types/scalePlayer";
import type { EarTrainerPersistedState } from "../types/earTrainer";
import type {
  FeatureId,
  FeatureUsageBatch,
  FeatureUsageState,
} from "../types/featureUsage";
import {
  createDefaultScalePlayerState,
  sanitizeScalePlayerState,
} from "../utils/scalePlayerDefaults";
import {
  createDefaultEarTrainerState,
  sanitizeEarTrainerState,
} from "../utils/earTrainerDefaults";
import { sanitizeRiffScratchpads } from "../utils/riffScratchpad";
import {
  applyFeatureUsageBatch,
  createDefaultFeatureUsageState,
  isFeatureUsageEqual,
  mergeFeatureUsageStates,
  sanitizeFeatureUsageState,
} from "../utils/featureUsage";
import {
  readSafeLocalStorage,
  writeSafeLocalStorage,
} from "../hooks/useLocalStorage";
import {
  clearFileTokenCache,
  createPracticeLogRecord,
  createProjectRecord,
  createRiffClipRecord,
  createSeedWorkspace,
  deletePracticeLogRecord,
  deleteProjectRecord,
  deleteRiffClipRecord,
  loadUserWorkspace,
  remapStateToPbIds,
  syncImportedPracticeState,
  updateProjectRecord,
  updateRiffClipRecord,
  upsertUserStateRecord,
  type UserStatePatch,
} from "../data/fretflow";
import { isNetworkError, newRecordId } from "../data/pb";
import { useAuth } from "./AuthContext";

export type SyncStatus = "loading" | "synced" | "syncing" | "offline" | "error";

/**
 * Generates a valid PocketBase 15-char lowercase alphanumeric ID.
 */
export function createId(_prefix?: string): string {
  return newRecordId();
}

/**
 * First-time visitor seed: 1 sample project + 1 sample log entry (both easily deletable)
 * so the zero-friction resume card is immediately clear on first load.
 */
export function createInitialSeedState(): PracticeAppState {
  return createSeedWorkspace().practiceState;
}

const VALID_BUCKETS: ReadonlySet<string> = new Set<PracticeBucket>([
  "mechanics",
  "repertoire",
  "theory",
  "freeplay",
]);

const VALID_TEMPO_MODES: ReadonlySet<string> = new Set<TempoMode>([
  "click",
  "groove",
]);

const VALID_CLICK_MODES: ReadonlySet<string> = new Set<ClickMode>([
  "accented",
  "continuous",
]);

function clampNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, value));
}

/**
 * Validates and normalizes parsed JSON from localStorage or JSON import files.
 * Returns null if the payload does not match schemaVersion 1.
 */
export function sanitizePracticeState(raw: unknown): PracticeAppState | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1) {
    return null;
  }

  const rawPrefs =
    obj.preferences && typeof obj.preferences === "object"
      ? (obj.preferences as Record<string, unknown>)
      : {};

  const preferences: UserPreferences = {
    defaultSprintMinutes: clampNumber(
      rawPrefs.defaultSprintMinutes,
      2,
      60,
      DEFAULT_PREFERENCES.defaultSprintMinutes,
    ),
    hyperfocusCheckInMinutes:
      rawPrefs.hyperfocusCheckInMinutes === 0
        ? 0
        : clampNumber(
            rawPrefs.hyperfocusCheckInMinutes,
            30,
            45,
            DEFAULT_PREFERENCES.hyperfocusCheckInMinutes,
          ),
    bpmLadderStep: clampNumber(
      rawPrefs.bpmLadderStep,
      1,
      20,
      DEFAULT_PREFERENCES.bpmLadderStep,
    ),
    bpmLadderRepsRequired: clampNumber(
      rawPrefs.bpmLadderRepsRequired,
      2,
      6,
      DEFAULT_PREFERENCES.bpmLadderRepsRequired,
    ),
    preferredTempoMode: VALID_TEMPO_MODES.has(
      String(rawPrefs.preferredTempoMode),
    )
      ? (rawPrefs.preferredTempoMode as TempoMode)
      : DEFAULT_PREFERENCES.preferredTempoMode,
    preferredClickMode: VALID_CLICK_MODES.has(
      String(rawPrefs.preferredClickMode),
    )
      ? (rawPrefs.preferredClickMode as ClickMode)
      : DEFAULT_PREFERENCES.preferredClickMode,
    masterVolume: clampNumber(
      rawPrefs.masterVolume,
      0,
      1,
      DEFAULT_PREFERENCES.masterVolume,
    ),
    riffScratchpads: sanitizeRiffScratchpads(rawPrefs.riffScratchpads),
    ...(rawPrefs.featureUsage !== undefined
      ? { featureUsage: sanitizeFeatureUsageState(rawPrefs.featureUsage) }
      : {}),
  };

  let pinnedCount = 0;
  const projects: ActiveProject[] = Array.isArray(obj.projects)
    ? obj.projects
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .map((item) => {
          const wantsPin = Boolean(item.isPinned);
          const isPinned = wantsPin && pinnedCount < MAX_PINNED_PROJECTS;
          if (isPinned) {
            pinnedCount += 1;
          }
          const createdAt =
            typeof item.createdAt === "string"
              ? item.createdAt
              : new Date().toISOString();
          return {
            id:
              typeof item.id === "string" && item.id
                ? item.id
                : createId("proj"),
            title:
              typeof item.title === "string" && item.title.trim()
                ? item.title.trim()
                : "Untitled Project",
            subtitle:
              typeof item.subtitle === "string" && item.subtitle.trim()
                ? item.subtitle.trim()
                : undefined,
            targetBpm:
              typeof item.targetBpm === "number" &&
              Number.isFinite(item.targetBpm)
                ? clampNumber(item.targetBpm, 40, 240, 120)
                : undefined,
            isPinned,
            isPolishFocus: Boolean(item.isPolishFocus),
            lastLogSummary:
              typeof item.lastLogSummary === "string" &&
              item.lastLogSummary.trim()
                ? item.lastLogSummary.trim()
                : undefined,
            createdAt,
            updatedAt:
              typeof item.updatedAt === "string" ? item.updatedAt : createdAt,
          };
        })
    : [];

  const projectIds = new Set(projects.map((p) => p.id));

  const logs: PracticeLogEntry[] = Array.isArray(obj.logs)
    ? obj.logs
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .map((item) => ({
          id:
            typeof item.id === "string" && item.id ? item.id : createId("log"),
          projectId:
            typeof item.projectId === "string" && projectIds.has(item.projectId)
              ? item.projectId
              : null,
          bucket: VALID_BUCKETS.has(String(item.bucket))
            ? (item.bucket as PracticeBucket)
            : "freeplay",
          section:
            typeof item.section === "string" && item.section.trim()
              ? item.section.trim()
              : "Practice sprint",
          cleanBpm:
            typeof item.cleanBpm === "number" && Number.isFinite(item.cleanBpm)
              ? clampNumber(item.cleanBpm, 40, 240, 100)
              : null,
          durationSeconds: clampNumber(item.durationSeconds, 0, 86400, 0),
          note:
            typeof item.note === "string" && item.note.trim()
              ? item.note.trim()
              : undefined,
          createdAt:
            typeof item.createdAt === "string"
              ? item.createdAt
              : new Date().toISOString(),
        }))
    : [];

  const riffClips: RiffClipMetadata[] = Array.isArray(obj.riffClips)
    ? obj.riffClips
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .map((item) => ({
          id:
            typeof item.id === "string" && item.id ? item.id : createId("riff"),
          projectId:
            typeof item.projectId === "string" && projectIds.has(item.projectId)
              ? item.projectId
              : null,
          label:
            typeof item.label === "string" && item.label.trim()
              ? item.label.trim()
              : "Riff Clip",
          durationSeconds: clampNumber(item.durationSeconds, 0, 3600, 0),
          mimeType:
            typeof item.mimeType === "string" && item.mimeType
              ? item.mimeType
              : "audio/webm",
          createdAt:
            typeof item.createdAt === "string"
              ? item.createdAt
              : new Date().toISOString(),
          remoteAudioFile:
            typeof item.remoteAudioFile === "string" && item.remoteAudioFile
              ? item.remoteAudioFile
              : undefined,
        }))
    : [];

  const activeProjectId =
    typeof obj.activeProjectId === "string" &&
    projectIds.has(obj.activeProjectId)
      ? obj.activeProjectId
      : null;

  const activeBucket = VALID_BUCKETS.has(String(obj.activeBucket))
    ? (obj.activeBucket as PracticeBucket)
    : "repertoire";

  return {
    schemaVersion: 1,
    activeProjectId,
    activeBucket,
    projects,
    logs,
    riffClips,
    preferences,
  };
}

export type PracticeAction =
  | { type: "SET_ACTIVE_PROJECT"; projectId: string | null }
  | { type: "SET_ACTIVE_BUCKET"; bucket: PracticeBucket }
  | {
      type: "ADD_PROJECT";
      payload: {
        id?: string;
        createdAt?: string;
        title: string;
        subtitle?: string;
        targetBpm?: number;
        isPinned?: boolean;
        isPolishFocus?: boolean;
      };
    }
  | {
      type: "UPDATE_PROJECT";
      payload: {
        id: string;
        title?: string;
        subtitle?: string;
        targetBpm?: number;
        isPolishFocus?: boolean;
      };
    }
  | { type: "TOGGLE_PIN_PROJECT"; projectId: string }
  | { type: "DELETE_PROJECT"; projectId: string }
  | {
      type: "ADD_LOG";
      payload: {
        id?: string;
        createdAt?: string;
        projectId: string | null;
        bucket: PracticeBucket;
        section: string;
        cleanBpm: number | null;
        durationSeconds: number;
        note?: string;
      };
    }
  | { type: "DELETE_LOG"; logId: string }
  | { type: "ADD_RIFF_CLIP"; payload: RiffClipMetadata }
  | { type: "SET_RIFF_REMOTE_AUDIO"; id: string; remoteAudioFile: string }
  | { type: "RENAME_RIFF_CLIP"; id: string; label: string }
  | { type: "ASSIGN_RIFF_PROJECT"; id: string; projectId: string | null }
  | { type: "DELETE_RIFF_CLIP"; id: string }
  | { type: "UPDATE_PREFERENCES"; payload: Partial<UserPreferences> }
  | { type: "SET_FEATURE_USAGE"; payload: FeatureUsageState }
  | { type: "IMPORT_STATE"; payload: PracticeAppState };

function recomputeProjectLastSummary(
  projectId: string,
  logs: PracticeLogEntry[],
): string | undefined {
  const latest = logs.find((entry) => entry.projectId === projectId);
  if (!latest) {
    return undefined;
  }
  return formatLogSummary(latest.section, latest.cleanBpm);
}

export function practiceReducer(
  state: PracticeAppState,
  action: PracticeAction,
): PracticeAppState {
  switch (action.type) {
    case "SET_ACTIVE_PROJECT": {
      if (
        action.projectId !== null &&
        !state.projects.some((p) => p.id === action.projectId)
      ) {
        return state;
      }
      return {
        ...state,
        activeProjectId: action.projectId,
      };
    }

    case "SET_ACTIVE_BUCKET":
      return {
        ...state,
        activeBucket: action.bucket,
      };

    case "ADD_PROJECT": {
      const title = action.payload.title.trim();
      if (!title) {
        return state;
      }
      const now = action.payload.createdAt ?? new Date().toISOString();
      const pinnedCount = state.projects.filter((p) => p.isPinned).length;
      const shouldPin =
        action.payload.isPinned !== undefined
          ? action.payload.isPinned && pinnedCount < MAX_PINNED_PROJECTS
          : pinnedCount < MAX_PINNED_PROJECTS;

      const newProject: ActiveProject = {
        id: action.payload.id ?? createId("proj"),
        title,
        subtitle: action.payload.subtitle?.trim() || undefined,
        targetBpm: action.payload.targetBpm,
        isPinned: shouldPin,
        isPolishFocus: Boolean(action.payload.isPolishFocus),
        createdAt: now,
        updatedAt: now,
      };

      return {
        ...state,
        activeProjectId: newProject.id,
        projects: [newProject, ...state.projects],
      };
    }

    case "UPDATE_PROJECT": {
      const now = new Date().toISOString();
      return {
        ...state,
        projects: state.projects.map((project) => {
          if (project.id !== action.payload.id) {
            return project;
          }
          return {
            ...project,
            title:
              action.payload.title !== undefined && action.payload.title.trim()
                ? action.payload.title.trim()
                : project.title,
            subtitle:
              action.payload.subtitle !== undefined
                ? action.payload.subtitle.trim() || undefined
                : project.subtitle,
            targetBpm:
              action.payload.targetBpm !== undefined
                ? action.payload.targetBpm
                : project.targetBpm,
            isPolishFocus:
              action.payload.isPolishFocus !== undefined
                ? action.payload.isPolishFocus
                : project.isPolishFocus,
            updatedAt: now,
          };
        }),
      };
    }

    case "TOGGLE_PIN_PROJECT": {
      const target = state.projects.find((p) => p.id === action.projectId);
      if (!target) {
        return state;
      }
      if (target.isPinned) {
        return {
          ...state,
          projects: state.projects.map((p) =>
            p.id === target.id
              ? { ...p, isPinned: false, updatedAt: new Date().toISOString() }
              : p,
          ),
        };
      }
      const pinnedCount = state.projects.filter((p) => p.isPinned).length;
      if (pinnedCount >= MAX_PINNED_PROJECTS) {
        return state;
      }
      return {
        ...state,
        projects: state.projects.map((p) =>
          p.id === target.id
            ? { ...p, isPinned: true, updatedAt: new Date().toISOString() }
            : p,
        ),
      };
    }

    case "DELETE_PROJECT": {
      const remaining = state.projects.filter((p) => p.id !== action.projectId);
      const nextActive =
        state.activeProjectId === action.projectId
          ? (remaining.find((p) => p.isPinned)?.id ?? null)
          : state.activeProjectId;

      return {
        ...state,
        activeProjectId: nextActive,
        projects: remaining,
        logs: state.logs.map((log) =>
          log.projectId === action.projectId
            ? { ...log, projectId: null }
            : log,
        ),
        riffClips: state.riffClips.map((clip) =>
          clip.projectId === action.projectId
            ? { ...clip, projectId: null }
            : clip,
        ),
      };
    }

    case "ADD_LOG": {
      const now = action.payload.createdAt ?? new Date().toISOString();
      const entry: PracticeLogEntry = {
        id: action.payload.id ?? createId("log"),
        projectId: action.payload.projectId,
        bucket: action.payload.bucket,
        section: action.payload.section.trim() || "Practice sprint",
        cleanBpm: action.payload.cleanBpm,
        durationSeconds: Math.max(
          0,
          Math.round(action.payload.durationSeconds),
        ),
        note: action.payload.note?.trim() || undefined,
        createdAt: now,
      };

      const nextLogs = [entry, ...state.logs];
      const summary = formatLogSummary(entry.section, entry.cleanBpm);

      const nextProjects =
        entry.projectId === null
          ? state.projects
          : state.projects.map((project) =>
              project.id === entry.projectId
                ? {
                    ...project,
                    lastLogSummary: summary,
                    updatedAt: now,
                  }
                : project,
            );

      return {
        ...state,
        logs: nextLogs,
        projects: nextProjects,
      };
    }

    case "DELETE_LOG": {
      const removed = state.logs.find((l) => l.id === action.logId);
      if (!removed) {
        return state;
      }
      const nextLogs = state.logs.filter((l) => l.id !== action.logId);
      const nextProjects =
        removed.projectId === null
          ? state.projects
          : state.projects.map((project) =>
              project.id === removed.projectId
                ? {
                    ...project,
                    lastLogSummary: recomputeProjectLastSummary(
                      project.id,
                      nextLogs,
                    ),
                  }
                : project,
            );

      return {
        ...state,
        logs: nextLogs,
        projects: nextProjects,
      };
    }

    case "ADD_RIFF_CLIP":
      return {
        ...state,
        riffClips: [action.payload, ...state.riffClips],
      };

    case "SET_RIFF_REMOTE_AUDIO":
      return {
        ...state,
        riffClips: state.riffClips.map((clip) =>
          clip.id === action.id
            ? { ...clip, remoteAudioFile: action.remoteAudioFile }
            : clip,
        ),
      };

    case "RENAME_RIFF_CLIP": {
      const trimmed = action.label.trim();
      if (!trimmed) {
        return state;
      }
      return {
        ...state,
        riffClips: state.riffClips.map((clip) =>
          clip.id === action.id ? { ...clip, label: trimmed } : clip,
        ),
      };
    }

    case "ASSIGN_RIFF_PROJECT":
      return {
        ...state,
        riffClips: state.riffClips.map((clip) =>
          clip.id === action.id
            ? { ...clip, projectId: action.projectId }
            : clip,
        ),
      };

    case "DELETE_RIFF_CLIP":
      return {
        ...state,
        riffClips: state.riffClips.filter((clip) => clip.id !== action.id),
      };

    case "UPDATE_PREFERENCES":
      return {
        ...state,
        preferences: {
          ...state.preferences,
          ...action.payload,
        },
      };

    case "SET_FEATURE_USAGE":
      return {
        ...state,
        preferences: {
          ...state.preferences,
          featureUsage: action.payload,
        },
      };

    case "IMPORT_STATE":
      return action.payload;

    default:
      return state;
  }
}

function userCacheKey(userId: string, scope: "practice" | "scale" | "ear") {
  return `fretflow_pb_cache_${userId}_${scope}_v1`;
}

function hasCachedKey(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

interface PracticeContextValue {
  state: PracticeAppState;
  dispatch: React.Dispatch<PracticeAction>;
  addRiffClipWithBlob: (clip: RiffClipMetadata, audioBlob?: Blob | null) => void;
  scalePlayerState: ScalePlayerPersistedState;
  setScalePlayerState: Dispatch<SetStateAction<ScalePlayerPersistedState>>;
  earTrainerState: EarTrainerPersistedState;
  setEarTrainerState: Dispatch<SetStateAction<EarTrainerPersistedState>>;
  featureUsage: FeatureUsageState;
  trackFeatureUse: (featureId: FeatureId, opts?: { cooldownMs?: number }) => void;
  recordFeatureUsageBatch: (batch: FeatureUsageBatch) => void;
  resetFeatureUsage: () => void;
  activeProject: ActiveProject | null;
  pinnedProjects: ActiveProject[];
  parkedProjects: ActiveProject[];
  lastRelevantLog: PracticeLogEntry | null;
  lastResumeLine: string | null;
  storageWarning: string | null;
  isHydrating: boolean;
  syncStatus: SyncStatus;
  syncMessage: string | null;
  refreshFromServer: () => Promise<void>;
  exportStateJson: () => string;
  importStateJson: (jsonText: string) => { ok: boolean; message: string };
}

const PracticeContext = createContext<PracticeContextValue | null>(null);

export function PracticeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (!user) {
    throw new Error("PracticeProvider must be rendered for an authenticated user.");
  }
  const userId = user.id;

  const practiceCacheKey = userCacheKey(userId, "practice");
  const scaleCacheKey = userCacheKey(userId, "scale");
  const earCacheKey = userCacheKey(userId, "ear");

  const initialCacheRef = useRef<{
    hasCache: boolean;
    practice: PracticeAppState;
    scale: ScalePlayerPersistedState;
    ear: EarTrainerPersistedState;
  } | null>(null);

  if (initialCacheRef.current === null) {
    const hasCache = hasCachedKey(practiceCacheKey);
    const practice = hasCache
      ? readSafeLocalStorage<PracticeAppState>(
          practiceCacheKey,
          createInitialSeedState,
          sanitizePracticeState,
        ).value
      : {
          schemaVersion: 1 as const,
          activeProjectId: null,
          activeBucket: "repertoire" as const,
          projects: [],
          logs: [],
          riffClips: [],
          preferences: { ...DEFAULT_PREFERENCES },
        };

    const scale = hasCachedKey(scaleCacheKey)
      ? readSafeLocalStorage<ScalePlayerPersistedState>(
          scaleCacheKey,
          createDefaultScalePlayerState,
          sanitizeScalePlayerState,
        ).value
      : createDefaultScalePlayerState();

    const ear = hasCachedKey(earCacheKey)
      ? readSafeLocalStorage<EarTrainerPersistedState>(
          earCacheKey,
          createDefaultEarTrainerState,
          sanitizeEarTrainerState,
        ).value
      : createDefaultEarTrainerState();

    initialCacheRef.current = { hasCache, practice, scale, ear };
  }

  const [state, rawDispatch] = useReducer(
    practiceReducer,
    initialCacheRef.current.practice,
  );
  const [scalePlayerState, rawSetScalePlayerState] =
    useState<ScalePlayerPersistedState>(initialCacheRef.current.scale);
  const [earTrainerState, rawSetEarTrainerState] =
    useState<EarTrainerPersistedState>(initialCacheRef.current.ear);

  const [isHydrating, setIsHydrating] = useState<boolean>(
    !initialCacheRef.current.hasCache,
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("loading");
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  // Refs for synchronous access during mutations and coalesced PocketBase writes.
  const stateRef = useRef(state);
  stateRef.current = state;
  const latestPreferencesRef = useRef<UserPreferences>(state.preferences);
  const lastExplicitTrackMsRef = useRef<Partial<Record<FeatureId, number>>>({});

  const userStateRecordIdRef = useRef<string | null>(null);
  const inFlightWritesRef = useRef(0);
  const pendingUserStatePatchRef = useRef<UserStatePatch>({});
  const flushTimerRef = useRef<number | null>(null);
  const flushingUserStateRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearFileTokenCache();
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
      }
    };
  }, []);

  // Mirror hydrated state into user-scoped offline cache.
  const hasHydratedOnceRef = useRef(initialCacheRef.current.hasCache);

  useEffect(() => {
    if (!hasHydratedOnceRef.current) return;
    writeSafeLocalStorage(practiceCacheKey, state);
  }, [practiceCacheKey, state]);

  useEffect(() => {
    if (!hasHydratedOnceRef.current) return;
    writeSafeLocalStorage(scaleCacheKey, scalePlayerState);
  }, [scaleCacheKey, scalePlayerState]);

  useEffect(() => {
    if (!hasHydratedOnceRef.current) return;
    writeSafeLocalStorage(earCacheKey, earTrainerState);
  }, [earCacheKey, earTrainerState]);

  const trackWrite = useCallback(
    async <T,>(operation: () => Promise<T>): Promise<T | null> => {
      inFlightWritesRef.current += 1;
      if (mountedRef.current) {
        setSyncStatus("syncing");
      }
      try {
        const result = await operation();
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
        if (mountedRef.current && inFlightWritesRef.current === 0) {
          setSyncStatus("synced");
          setStorageWarning(null);
        }
        return result;
      } catch (err) {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
        if (mountedRef.current) {
          if (isNetworkError(err)) {
            setSyncStatus("offline");
            setStorageWarning(
              "Offline — changes are cached locally on this device until connection returns.",
            );
          } else {
            setSyncStatus("error");
            const msg =
              err instanceof Error ? err.message : "Could not sync to PocketBase.";
            setStorageWarning(`Sync failed: ${msg}`);
          }
        }
        return null;
      }
    },
    [],
  );

  const flushUserStatePatch = useCallback(async () => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    if (flushingUserStateRef.current) {
      return;
    }

    const keys = Object.keys(pendingUserStatePatchRef.current);
    if (keys.length === 0) {
      return;
    }

    const snapshot: UserStatePatch = { ...pendingUserStatePatchRef.current };
    pendingUserStatePatchRef.current = {};
    flushingUserStateRef.current = true;

    await trackWrite(async () => {
      const nextId = await upsertUserStateRecord(
        userId,
        userStateRecordIdRef.current,
        snapshot,
      );
      userStateRecordIdRef.current = nextId;
    });

    flushingUserStateRef.current = false;

    // If new changes arrived while the request was in flight, flush them too.
    if (Object.keys(pendingUserStatePatchRef.current).length > 0 && mountedRef.current) {
      flushTimerRef.current = window.setTimeout(() => {
        void flushUserStatePatch();
      }, 250);
    }
  }, [trackWrite, userId]);

  const queueUserStatePatch = useCallback(
    (patch: UserStatePatch, delayMs = 500) => {
      pendingUserStatePatchRef.current = {
        ...pendingUserStatePatchRef.current,
        ...patch,
      };
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
      }
      flushTimerRef.current = window.setTimeout(() => {
        void flushUserStatePatch();
      }, delayMs);
    },
    [flushUserStatePatch],
  );

  // Flush pending debounced state updates when tab is hidden / backgrounded.
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        void flushUserStatePatch();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [flushUserStatePatch]);

  const refreshFromServer = useCallback(async () => {
    setSyncStatus((prev) => (prev === "loading" ? "loading" : "syncing"));
    setSyncMessage(null);
    try {
      const loaded = await loadUserWorkspace(userId, sanitizePracticeState);
      if (!mountedRef.current) return;

      userStateRecordIdRef.current = loaded.userStateRecordId;

      const localUsage = hasHydratedOnceRef.current
        ? latestPreferencesRef.current.featureUsage
        : undefined;
      const remoteUsage = loaded.practiceState.preferences.featureUsage;
      const mergedUsage =
        localUsage || remoteUsage
          ? mergeFeatureUsageStates(localUsage, remoteUsage)
          : createDefaultFeatureUsageState();

      const mergedPracticeState: PracticeAppState = {
        ...loaded.practiceState,
        preferences: {
          ...loaded.practiceState.preferences,
          featureUsage: mergedUsage,
        },
      };

      hasHydratedOnceRef.current = true;
      latestPreferencesRef.current = mergedPracticeState.preferences;

      rawDispatch({ type: "IMPORT_STATE", payload: mergedPracticeState });
      rawSetScalePlayerState(loaded.scalePlayerState);
      rawSetEarTrainerState(loaded.earTrainerState);

      writeSafeLocalStorage(practiceCacheKey, mergedPracticeState);
      writeSafeLocalStorage(scaleCacheKey, loaded.scalePlayerState);
      writeSafeLocalStorage(earCacheKey, loaded.earTrainerState);

      if (loaded.migratedScalePlayer) {
        queueUserStatePatch({ scale_player: loaded.scalePlayerState }, 200);
      }
      if (!isFeatureUsageEqual(remoteUsage, mergedUsage)) {
        queueUserStatePatch({ preferences: mergedPracticeState.preferences }, 600);
      }

      setIsHydrating(false);
      setSyncStatus("synced");
      setStorageWarning(null);
      if (loaded.migratedFromLocal) {
        setSyncMessage("Migrated your existing local data to PocketBase.");
      }
    } catch (err) {
      if (!mountedRef.current) return;
      hasHydratedOnceRef.current = true;
      setIsHydrating(false);

      if (isNetworkError(err)) {
        setSyncStatus("offline");
        setStorageWarning(
          "Offline — showing locally cached data. Reconnect to sync with PocketBase.",
        );
      } else {
        setSyncStatus("error");
        const msg =
          err instanceof Error
            ? err.message
            : "Could not load your FretFlow data from PocketBase.";
        setStorageWarning(`Sync error: ${msg}`);
      }
    }
  }, [
    earCacheKey,
    practiceCacheKey,
    queueUserStatePatch,
    scaleCacheKey,
    userId,
  ]);

  useEffect(() => {
    void refreshFromServer();
  }, [refreshFromServer]);

  // Wrap dispatch so every mutation applies optimistically AND syncs to PocketBase.
  const dispatch = useCallback<Dispatch<PracticeAction>>(
    (action) => {
      const current = stateRef.current;

      switch (action.type) {
        case "SET_ACTIVE_PROJECT": {
          if (
            action.projectId !== null &&
            !current.projects.some((p) => p.id === action.projectId)
          ) {
            return;
          }
          rawDispatch(action);
          queueUserStatePatch(
            { active_project: action.projectId ?? "" },
            150,
          );
          return;
        }

        case "SET_ACTIVE_BUCKET": {
          rawDispatch(action);
          queueUserStatePatch({ active_bucket: action.bucket }, 150);
          return;
        }

        case "ADD_PROJECT": {
          const title = action.payload.title.trim();
          if (!title) return;
          const id = action.payload.id ?? newRecordId();
          const now = action.payload.createdAt ?? new Date().toISOString();
          const pinnedCount = current.projects.filter((p) => p.isPinned).length;
          const shouldPin =
            action.payload.isPinned !== undefined
              ? action.payload.isPinned && pinnedCount < MAX_PINNED_PROJECTS
              : pinnedCount < MAX_PINNED_PROJECTS;

          const newProject: ActiveProject = {
            id,
            title,
            subtitle: action.payload.subtitle?.trim() || undefined,
            targetBpm: action.payload.targetBpm,
            isPinned: shouldPin,
            isPolishFocus: Boolean(action.payload.isPolishFocus),
            createdAt: now,
            updatedAt: now,
          };

          rawDispatch({
            type: "ADD_PROJECT",
            payload: {
              ...action.payload,
              id,
              createdAt: now,
              isPinned: shouldPin,
            },
          });

          void trackWrite(async () => {
            await createProjectRecord(userId, newProject);
            const nextId = await upsertUserStateRecord(
              userId,
              userStateRecordIdRef.current,
              { active_project: newProject.id },
            );
            userStateRecordIdRef.current = nextId;
          });
          return;
        }

        case "UPDATE_PROJECT": {
          const existing = current.projects.find(
            (p) => p.id === action.payload.id,
          );
          if (!existing) return;
          rawDispatch(action);

          const patch: Partial<{
            title: string;
            subtitle: string;
            target_bpm: number;
            is_polish_focus: boolean;
          }> = {};
          if (
            action.payload.title !== undefined &&
            action.payload.title.trim()
          ) {
            patch.title = action.payload.title.trim();
          }
          if (action.payload.subtitle !== undefined) {
            patch.subtitle = action.payload.subtitle.trim();
          }
          if (action.payload.targetBpm !== undefined) {
            patch.target_bpm = action.payload.targetBpm;
          }
          if (action.payload.isPolishFocus !== undefined) {
            patch.is_polish_focus = action.payload.isPolishFocus;
          }
          if (Object.keys(patch).length > 0) {
            void trackWrite(() => updateProjectRecord(action.payload.id, patch));
          }
          return;
        }

        case "TOGGLE_PIN_PROJECT": {
          const target = current.projects.find((p) => p.id === action.projectId);
          if (!target) return;
          if (!target.isPinned) {
            const pinnedCount = current.projects.filter(
              (p) => p.isPinned,
            ).length;
            if (pinnedCount >= MAX_PINNED_PROJECTS) {
              return;
            }
          }
          const nextPinned = !target.isPinned;
          rawDispatch(action);
          void trackWrite(() =>
            updateProjectRecord(target.id, { is_pinned: nextPinned }),
          );
          return;
        }

        case "DELETE_PROJECT": {
          const remaining = current.projects.filter(
            (p) => p.id !== action.projectId,
          );
          const nextActive =
            current.activeProjectId === action.projectId
              ? (remaining.find((p) => p.isPinned)?.id ?? null)
              : current.activeProjectId;

          rawDispatch(action);

          void trackWrite(async () => {
            await deleteProjectRecord(action.projectId);
            if (current.activeProjectId === action.projectId) {
              const nextId = await upsertUserStateRecord(
                userId,
                userStateRecordIdRef.current,
                { active_project: nextActive ?? "" },
              );
              userStateRecordIdRef.current = nextId;
            }
          });
          return;
        }

        case "ADD_LOG": {
          const id = action.payload.id ?? newRecordId();
          const now = action.payload.createdAt ?? new Date().toISOString();
          const entry: PracticeLogEntry = {
            id,
            projectId: action.payload.projectId,
            bucket: action.payload.bucket,
            section: action.payload.section.trim() || "Practice sprint",
            cleanBpm: action.payload.cleanBpm,
            durationSeconds: Math.max(
              0,
              Math.round(action.payload.durationSeconds),
            ),
            note: action.payload.note?.trim() || undefined,
            createdAt: now,
          };

          rawDispatch({
            type: "ADD_LOG",
            payload: { ...action.payload, id, createdAt: now },
          });

          const summary = formatLogSummary(entry.section, entry.cleanBpm);
          void trackWrite(async () => {
            await createPracticeLogRecord(userId, entry);
            if (entry.projectId) {
              await updateProjectRecord(entry.projectId, {
                last_log_summary: summary,
              });
            }
          });
          return;
        }

        case "DELETE_LOG": {
          const removed = current.logs.find((l) => l.id === action.logId);
          if (!removed) return;
          const nextLogs = current.logs.filter((l) => l.id !== action.logId);
          const nextSummary = removed.projectId
            ? recomputeProjectLastSummary(removed.projectId, nextLogs)
            : undefined;

          rawDispatch(action);

          void trackWrite(async () => {
            await deletePracticeLogRecord(action.logId);
            if (removed.projectId) {
              await updateProjectRecord(removed.projectId, {
                last_log_summary: nextSummary ?? "",
              });
            }
          });
          return;
        }

        case "ADD_RIFF_CLIP": {
          rawDispatch(action);
          void trackWrite(async () => {
            const created = await createRiffClipRecord(
              userId,
              action.payload,
              null,
            );
            if (created.audio && mountedRef.current) {
              rawDispatch({
                type: "SET_RIFF_REMOTE_AUDIO",
                id: action.payload.id,
                remoteAudioFile: created.audio,
              });
            }
          });
          return;
        }

        case "SET_RIFF_REMOTE_AUDIO": {
          rawDispatch(action);
          return;
        }

        case "RENAME_RIFF_CLIP": {
          const trimmed = action.label.trim();
          if (!trimmed) return;
          rawDispatch(action);
          void trackWrite(() =>
            updateRiffClipRecord(action.id, { label: trimmed }),
          );
          return;
        }

        case "ASSIGN_RIFF_PROJECT": {
          rawDispatch(action);
          void trackWrite(() =>
            updateRiffClipRecord(action.id, {
              project: action.projectId ?? "",
            }),
          );
          return;
        }

        case "DELETE_RIFF_CLIP": {
          rawDispatch(action);
          void trackWrite(() => deleteRiffClipRecord(action.id));
          return;
        }

        case "UPDATE_PREFERENCES": {
          const nextPreferences: UserPreferences = {
            ...latestPreferencesRef.current,
            ...action.payload,
          };
          latestPreferencesRef.current = nextPreferences;
          rawDispatch(action);
          queueUserStatePatch({ preferences: nextPreferences }, 400);
          return;
        }

        case "SET_FEATURE_USAGE": {
          const nextPreferences: UserPreferences = {
            ...latestPreferencesRef.current,
            featureUsage: action.payload,
          };
          latestPreferencesRef.current = nextPreferences;
          rawDispatch(action);
          queueUserStatePatch({ preferences: nextPreferences }, 5000);
          return;
        }

        case "IMPORT_STATE": {
          const { state: remapped } = remapStateToPbIds(action.payload);
          latestPreferencesRef.current = remapped.preferences;
          rawDispatch({ type: "IMPORT_STATE", payload: remapped });
          void trackWrite(async () => {
            const synced = await syncImportedPracticeState(
              userId,
              userStateRecordIdRef.current,
              remapped,
            );
            userStateRecordIdRef.current = synced.userStateRecordId;
            if (mountedRef.current) {
              latestPreferencesRef.current = synced.practiceState.preferences;
              rawDispatch({
                type: "IMPORT_STATE",
                payload: synced.practiceState,
              });
            }
          });
          return;
        }
      }
    },
    [queueUserStatePatch, trackWrite, userId],
  );

  const recordFeatureUsageBatch = useCallback(
    (batch: FeatureUsageBatch) => {
      const now = new Date();
      const nowMs = now.getTime();
      const resolvedUses: Partial<Record<FeatureId, number>> = {
        ...(batch.uses ?? {}),
      };

      if (batch.implicitUses && batch.implicitUses.length > 0) {
        for (const id of batch.implicitUses) {
          const lastExplicit = lastExplicitTrackMsRef.current[id] ?? 0;
          if (nowMs - lastExplicit >= 60_000) {
            resolvedUses[id] = (resolvedUses[id] ?? 0) + 1;
            lastExplicitTrackMsRef.current[id] = nowMs;
          }
        }
      }

      const nextUsage = applyFeatureUsageBatch(
        latestPreferencesRef.current.featureUsage,
        {
          uses: resolvedUses,
          seconds: batch.seconds,
          practiceSeconds: batch.practiceSeconds,
        },
        now,
      );
      if (nextUsage === latestPreferencesRef.current.featureUsage) {
        return;
      }

      const nextPreferences: UserPreferences = {
        ...latestPreferencesRef.current,
        featureUsage: nextUsage,
      };
      latestPreferencesRef.current = nextPreferences;
      rawDispatch({ type: "SET_FEATURE_USAGE", payload: nextUsage });
      queueUserStatePatch({ preferences: nextPreferences }, 5000);

      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        void flushUserStatePatch();
      }
    },
    [flushUserStatePatch, queueUserStatePatch],
  );

  const trackFeatureUse = useCallback(
    (featureId: FeatureId, opts?: { cooldownMs?: number }) => {
      const cooldownMs = opts?.cooldownMs ?? 5000;
      const nowMs = Date.now();
      const prevMs = lastExplicitTrackMsRef.current[featureId] ?? 0;
      if (cooldownMs > 0 && nowMs - prevMs < cooldownMs) {
        return;
      }
      lastExplicitTrackMsRef.current[featureId] = nowMs;
      recordFeatureUsageBatch({ uses: { [featureId]: 1 } });
    },
    [recordFeatureUsageBatch],
  );

  const resetFeatureUsage = useCallback(() => {
    const nowIso = new Date().toISOString();
    const fresh: FeatureUsageState = {
      schemaVersion: 1,
      trackingStartedAt: nowIso,
      resetAt: nowIso,
      features: {},
      dailyPractice: {},
    };
    lastExplicitTrackMsRef.current = {};
    const nextPreferences: UserPreferences = {
      ...latestPreferencesRef.current,
      featureUsage: fresh,
    };
    latestPreferencesRef.current = nextPreferences;
    rawDispatch({ type: "SET_FEATURE_USAGE", payload: fresh });
    queueUserStatePatch({ preferences: nextPreferences }, 400);
  }, [queueUserStatePatch]);

  const featureUsage = useMemo<FeatureUsageState>(
    () =>
      state.preferences.featureUsage ?? createDefaultFeatureUsageState(),
    [state.preferences.featureUsage],
  );

  const addRiffClipWithBlob = useCallback(
    (clip: RiffClipMetadata, audioBlob?: Blob | null) => {
      rawDispatch({ type: "ADD_RIFF_CLIP", payload: clip });
      void trackWrite(async () => {
        const created = await createRiffClipRecord(userId, clip, audioBlob);
        if (created.audio && mountedRef.current) {
          rawDispatch({
            type: "SET_RIFF_REMOTE_AUDIO",
            id: clip.id,
            remoteAudioFile: created.audio,
          });
        }
      });
    },
    [trackWrite, userId],
  );

  const scaleDirtyRef = useRef(false);
  const earDirtyRef = useRef(false);

  const setScalePlayerState = useCallback<
    Dispatch<SetStateAction<ScalePlayerPersistedState>>
  >((updater) => {
    scaleDirtyRef.current = true;
    rawSetScalePlayerState(updater);
  }, []);

  const setEarTrainerState = useCallback<
    Dispatch<SetStateAction<EarTrainerPersistedState>>
  >((updater) => {
    earDirtyRef.current = true;
    rawSetEarTrainerState(updater);
  }, []);

  useEffect(() => {
    if (!scaleDirtyRef.current) return;
    scaleDirtyRef.current = false;
    queueUserStatePatch({ scale_player: scalePlayerState }, 600);
  }, [queueUserStatePatch, scalePlayerState]);

  useEffect(() => {
    if (!earDirtyRef.current) return;
    earDirtyRef.current = false;
    queueUserStatePatch({ ear_trainer: earTrainerState }, 600);
  }, [earTrainerState, queueUserStatePatch]);

  const activeProject = useMemo(
    () => state.projects.find((p) => p.id === state.activeProjectId) ?? null,
    [state.projects, state.activeProjectId],
  );

  const pinnedProjects = useMemo(
    () =>
      state.projects.filter((p) => p.isPinned).slice(0, MAX_PINNED_PROJECTS),
    [state.projects],
  );

  const parkedProjects = useMemo(
    () => state.projects.filter((p) => !p.isPinned),
    [state.projects],
  );

  const lastRelevantLog = useMemo(() => {
    if (state.activeProjectId) {
      const projectLog = state.logs.find(
        (l) => l.projectId === state.activeProjectId,
      );
      if (projectLog) {
        return projectLog;
      }
    }
    return state.logs[0] ?? null;
  }, [state.activeProjectId, state.logs]);

  const lastResumeLine = useMemo(() => {
    if (activeProject?.lastLogSummary) {
      return activeProject.lastLogSummary;
    }
    if (lastRelevantLog) {
      return formatLogSummary(
        lastRelevantLog.section,
        lastRelevantLog.cleanBpm,
      );
    }
    return null;
  }, [activeProject, lastRelevantLog]);

  const exportStateJson = useCallback(
    () => JSON.stringify(state, null, 2),
    [state],
  );

  const importStateJson = useCallback(
    (jsonText: string): { ok: boolean; message: string } => {
      try {
        const parsed: unknown = JSON.parse(jsonText);
        const sanitized = sanitizePracticeState(parsed);
        if (!sanitized) {
          return {
            ok: false,
            message:
              "That file does not look like a valid FretFlow backup (schema v1).",
          };
        }
        dispatch({ type: "IMPORT_STATE", payload: sanitized });
        return {
          ok: true,
          message: `Restored ${sanitized.projects.length} project(s) and ${sanitized.logs.length} practice log(s) and syncing to PocketBase.`,
        };
      } catch {
        return {
          ok: false,
          message: "Could not read JSON file. Please pick a valid backup file.",
        };
      }
    },
    [dispatch],
  );

  const value = useMemo<PracticeContextValue>(
    () => ({
      state,
      dispatch,
      addRiffClipWithBlob,
      scalePlayerState,
      setScalePlayerState,
      earTrainerState,
      setEarTrainerState,
      featureUsage,
      trackFeatureUse,
      recordFeatureUsageBatch,
      resetFeatureUsage,
      activeProject,
      pinnedProjects,
      parkedProjects,
      lastRelevantLog,
      lastResumeLine,
      storageWarning,
      isHydrating,
      syncStatus,
      syncMessage,
      refreshFromServer,
      exportStateJson,
      importStateJson,
    }),
    [
      state,
      dispatch,
      addRiffClipWithBlob,
      scalePlayerState,
      setScalePlayerState,
      earTrainerState,
      setEarTrainerState,
      featureUsage,
      trackFeatureUse,
      recordFeatureUsageBatch,
      resetFeatureUsage,
      activeProject,
      pinnedProjects,
      parkedProjects,
      lastRelevantLog,
      lastResumeLine,
      storageWarning,
      isHydrating,
      syncStatus,
      syncMessage,
      refreshFromServer,
      exportStateJson,
      importStateJson,
    ],
  );

  return (
    <PracticeContext.Provider value={value}>
      {children}
    </PracticeContext.Provider>
  );
}

export function usePractice(): PracticeContextValue {
  const ctx = useContext(PracticeContext);
  if (!ctx) {
    throw new Error("usePractice must be used within a PracticeProvider.");
  }
  return ctx;
}
