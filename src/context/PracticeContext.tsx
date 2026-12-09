import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_PREFERENCES,
  MAX_PINNED_PROJECTS,
  STORAGE_KEY,
  formatLogSummary,
  type ActiveProject,
  type PracticeAppState,
  type PracticeBucket,
  type PracticeLogEntry,
  type RiffClipMetadata,
  type TempoMode,
  type UserPreferences,
} from "../types/practice";
import {
  readSafeLocalStorage,
  writeSafeLocalStorage,
} from "../hooks/useLocalStorage";

export function createId(prefix: string): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * First-time visitor seed: 1 sample project + 1 sample log entry (both easily deletable)
 * so the zero-friction resume card is immediately clear on first load.
 */
export function createInitialSeedState(): PracticeAppState {
  const nowIso = new Date().toISOString();
  const sampleProjectId = "proj_sample_1";
  const sampleSection = "Verse riff bars 1–8";
  const sampleBpm = 105;
  const sampleNote = "Keep picking hand relaxed on bar 6 syncopation";

  const sampleLog: PracticeLogEntry = {
    id: "log_sample_1",
    projectId: sampleProjectId,
    bucket: "repertoire",
    section: sampleSection,
    cleanBpm: sampleBpm,
    durationSeconds: 300,
    note: sampleNote,
    createdAt: nowIso,
  };

  const sampleProject: ActiveProject = {
    id: sampleProjectId,
    title: "Autumn Riff Idea (Sample)",
    subtitle: "Drop D · Verse & Chorus",
    targetBpm: 120,
    isPinned: true,
    isPolishFocus: false,
    lastLogSummary: formatLogSummary(sampleSection, sampleBpm),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    schemaVersion: 1,
    activeProjectId: sampleProjectId,
    activeBucket: "repertoire",
    projects: [sampleProject],
    logs: [sampleLog],
    riffClips: [],
    preferences: { ...DEFAULT_PREFERENCES },
  };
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
    masterVolume: clampNumber(
      rawPrefs.masterVolume,
      0,
      1,
      DEFAULT_PREFERENCES.masterVolume,
    ),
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
  | { type: "RENAME_RIFF_CLIP"; id: string; label: string }
  | { type: "ASSIGN_RIFF_PROJECT"; id: string; projectId: string | null }
  | { type: "DELETE_RIFF_CLIP"; id: string }
  | { type: "UPDATE_PREFERENCES"; payload: Partial<UserPreferences> }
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
      const now = new Date().toISOString();
      const pinnedCount = state.projects.filter((p) => p.isPinned).length;
      const shouldPin =
        action.payload.isPinned !== undefined
          ? action.payload.isPinned && pinnedCount < MAX_PINNED_PROJECTS
          : pinnedCount < MAX_PINNED_PROJECTS;

      const newProject: ActiveProject = {
        id: createId("proj"),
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
        // Respect the 3-slot cap strictly to prevent choice overload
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
      const now = new Date().toISOString();
      const entry: PracticeLogEntry = {
        id: createId("log"),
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

    case "IMPORT_STATE":
      return action.payload;

    default:
      return state;
  }
}

interface PracticeContextValue {
  state: PracticeAppState;
  dispatch: React.Dispatch<PracticeAction>;
  activeProject: ActiveProject | null;
  pinnedProjects: ActiveProject[];
  parkedProjects: ActiveProject[];
  lastRelevantLog: PracticeLogEntry | null;
  lastResumeLine: string | null;
  storageWarning: string | null;
  exportStateJson: () => string;
  importStateJson: (jsonText: string) => { ok: boolean; message: string };
}

const PracticeContext = createContext<PracticeContextValue | null>(null);

export function PracticeProvider({ children }: { children: ReactNode }) {
  const initialRef = useRef<{
    state: PracticeAppState;
    error: string | null;
  } | null>(null);
  if (initialRef.current === null) {
    const result = readSafeLocalStorage<PracticeAppState>(
      STORAGE_KEY,
      createInitialSeedState,
      sanitizePracticeState,
    );
    initialRef.current = { state: result.value, error: result.error };
  }

  const [state, dispatch] = useReducer(
    practiceReducer,
    initialRef.current.state,
  );
  const [storageWarning, setStorageWarning] = useState<string | null>(
    initialRef.current.error,
  );
  const hasMountedRef = useRef(false);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      // Persist initial seed on first visit so returning users keep state cleanly
      const err = writeSafeLocalStorage(STORAGE_KEY, state);
      if (err) {
        setStorageWarning(err);
      }
      return;
    }
    const err = writeSafeLocalStorage(STORAGE_KEY, state);
    setStorageWarning(err);
  }, [state]);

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
          message: `Restored ${sanitized.projects.length} project(s) and ${sanitized.logs.length} practice log(s).`,
        };
      } catch {
        return {
          ok: false,
          message: "Could not read JSON file. Please pick a valid backup file.",
        };
      }
    },
    [],
  );

  const value = useMemo<PracticeContextValue>(
    () => ({
      state,
      dispatch,
      activeProject,
      pinnedProjects,
      parkedProjects,
      lastRelevantLog,
      lastResumeLine,
      storageWarning,
      exportStateJson,
      importStateJson,
    }),
    [
      state,
      activeProject,
      pinnedProjects,
      parkedProjects,
      lastRelevantLog,
      lastResumeLine,
      storageWarning,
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
