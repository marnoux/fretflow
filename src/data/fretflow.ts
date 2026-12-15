import {
  COLLECTIONS,
  errorStatus,
  isValidPbId,
  newRecordId,
  normalizePbDate,
  pb,
  type FretflowPracticeLogRecord,
  type FretflowProjectRecord,
  type FretflowRiffClipRecord,
  type FretflowUserStateRecord,
} from "./pb";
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
  type UserPreferences,
} from "../types/practice";
import {
  SCALE_PLAYER_STORAGE_KEY,
  createDefaultScalePlayerState,
  sanitizeScalePlayerState,
} from "../utils/scalePlayerDefaults";
import {
  createDefaultEarTrainerState,
  sanitizeEarTrainerState,
} from "../utils/earTrainerDefaults";
import { sanitizeRiffScratchpads } from "../utils/riffScratchpad";
import { sanitizeFeatureUsageState } from "../utils/featureUsage";
import {
  EAR_TRAINER_STORAGE_KEY,
  type EarTrainerPersistedState,
} from "../types/earTrainer";
import type { ScalePlayerPersistedState } from "../types/scalePlayer";
import {
  deleteAudioBlob,
  getAudioBlob,
  saveAudioBlob,
} from "../utils/idbAudioStore";

function extensionForMimeType(mimeType: string): string {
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

export interface LoadedWorkspace {
  practiceState: PracticeAppState;
  scalePlayerState: ScalePlayerPersistedState;
  earTrainerState: EarTrainerPersistedState;
  userStateRecordId: string | null;
  migratedFromLocal: boolean;
  migratedScalePlayer: boolean;
}

export interface UserStatePatch {
  active_project?: string;
  active_bucket?: PracticeBucket;
  preferences?: UserPreferences;
  scale_player?: ScalePlayerPersistedState;
  ear_trainer?: EarTrainerPersistedState;
}

const VALID_BUCKETS: ReadonlySet<string> = new Set<PracticeBucket>([
  "mechanics",
  "repertoire",
  "theory",
  "freeplay",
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

function sanitizePreferences(raw: unknown): UserPreferences {
  const obj =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    defaultSprintMinutes: clampNumber(
      obj.defaultSprintMinutes,
      2,
      60,
      DEFAULT_PREFERENCES.defaultSprintMinutes,
    ),
    hyperfocusCheckInMinutes:
      obj.hyperfocusCheckInMinutes === 0
        ? 0
        : clampNumber(
            obj.hyperfocusCheckInMinutes,
            30,
            45,
            DEFAULT_PREFERENCES.hyperfocusCheckInMinutes,
          ),
    bpmLadderStep: clampNumber(
      obj.bpmLadderStep,
      1,
      20,
      DEFAULT_PREFERENCES.bpmLadderStep,
    ),
    bpmLadderRepsRequired: clampNumber(
      obj.bpmLadderRepsRequired,
      2,
      6,
      DEFAULT_PREFERENCES.bpmLadderRepsRequired,
    ),
    preferredTempoMode:
      obj.preferredTempoMode === "click" || obj.preferredTempoMode === "groove"
        ? obj.preferredTempoMode
        : DEFAULT_PREFERENCES.preferredTempoMode,
    preferredClickMode:
      obj.preferredClickMode === "accented" ||
      obj.preferredClickMode === "continuous"
        ? obj.preferredClickMode
        : DEFAULT_PREFERENCES.preferredClickMode,
    masterVolume: clampNumber(
      obj.masterVolume,
      0,
      1,
      DEFAULT_PREFERENCES.masterVolume,
    ),
    riffScratchpads: sanitizeRiffScratchpads(obj.riffScratchpads),
    ...(obj.featureUsage !== undefined
      ? { featureUsage: sanitizeFeatureUsageState(obj.featureUsage) }
      : {}),
  };
}

function recordToProject(record: FretflowProjectRecord): ActiveProject {
  const targetBpm =
    typeof record.target_bpm === "number" &&
    record.target_bpm >= 40 &&
    record.target_bpm <= 240
      ? record.target_bpm
      : undefined;

  return {
    id: record.id,
    title: record.title || "Untitled Project",
    subtitle: record.subtitle?.trim() || undefined,
    targetBpm,
    isPinned: Boolean(record.is_pinned),
    isPolishFocus: Boolean(record.is_polish_focus),
    lastLogSummary: record.last_log_summary?.trim() || undefined,
    createdAt: normalizePbDate(record.client_created_at || record.created),
    updatedAt: normalizePbDate(record.updated || record.created),
  };
}

function recordToLog(record: FretflowPracticeLogRecord): PracticeLogEntry {
  const cleanBpm =
    typeof record.clean_bpm === "number" &&
    record.clean_bpm >= 40 &&
    record.clean_bpm <= 240
      ? record.clean_bpm
      : null;

  return {
    id: record.id,
    projectId: record.project || null,
    bucket: VALID_BUCKETS.has(record.bucket) ? record.bucket : "freeplay",
    section: record.section || "Practice sprint",
    cleanBpm,
    durationSeconds: Math.max(0, Math.round(record.duration_seconds || 0)),
    note: record.note?.trim() || undefined,
    createdAt: normalizePbDate(record.logged_at || record.created),
  };
}

function recordToRiffClip(record: FretflowRiffClipRecord): RiffClipMetadata {
  return {
    id: record.id,
    projectId: record.project || null,
    label: record.label || "Riff Clip",
    durationSeconds: Math.max(0, Math.round(record.duration_seconds || 0)),
    mimeType: record.mime_type || "audio/webm",
    createdAt: normalizePbDate(record.recorded_at || record.created),
    remoteAudioFile: record.audio || undefined,
  };
}

export function createSeedWorkspace(): {
  practiceState: PracticeAppState;
  scalePlayerState: ScalePlayerPersistedState;
  earTrainerState: EarTrainerPersistedState;
} {
  const nowIso = new Date().toISOString();
  const sampleProjectId = newRecordId();
  const sampleLogId = newRecordId();
  const sampleSection = "Verse riff bars 1–8";
  const sampleBpm = 105;
  const sampleNote = "Keep picking hand relaxed on bar 6 syncopation";

  const sampleLog: PracticeLogEntry = {
    id: sampleLogId,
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
    practiceState: {
      schemaVersion: 1,
      activeProjectId: sampleProjectId,
      activeBucket: "repertoire",
      projects: [sampleProject],
      logs: [sampleLog],
      riffClips: [],
      preferences: { ...DEFAULT_PREFERENCES },
    },
    scalePlayerState: createDefaultScalePlayerState(),
    earTrainerState: createDefaultEarTrainerState(),
  };
}

/**
 * Ensures every project, log, and riff clip in a PracticeAppState uses a valid
 * 15-character PocketBase record ID, preserving all projectId relationships.
 */
export function remapStateToPbIds(state: PracticeAppState): {
  state: PracticeAppState;
  riffIdMap: Map<string, string>;
} {
  const projectIdMap = new Map<string, string>();
  let pinnedCount = 0;

  const projects: ActiveProject[] = state.projects.map((p) => {
    const nextId = isValidPbId(p.id) ? p.id : newRecordId();
    projectIdMap.set(p.id, nextId);
    const isPinned = p.isPinned && pinnedCount < MAX_PINNED_PROJECTS;
    if (isPinned) pinnedCount += 1;
    return {
      ...p,
      id: nextId,
      isPinned,
    };
  });

  const validProjectIds = new Set(projects.map((p) => p.id));
  const remapProjectRef = (oldId: string | null): string | null => {
    if (!oldId) return null;
    const mapped = projectIdMap.get(oldId) ?? oldId;
    return validProjectIds.has(mapped) ? mapped : null;
  };

  const logs: PracticeLogEntry[] = state.logs.map((l) => ({
    ...l,
    id: isValidPbId(l.id) ? l.id : newRecordId(),
    projectId: remapProjectRef(l.projectId),
  }));

  const riffIdMap = new Map<string, string>();
  const riffClips: RiffClipMetadata[] = state.riffClips.map((c) => {
    const nextId = isValidPbId(c.id) ? c.id : newRecordId();
    if (nextId !== c.id) {
      riffIdMap.set(c.id, nextId);
    }
    return {
      ...c,
      id: nextId,
      projectId: remapProjectRef(c.projectId),
    };
  });

  return {
    state: {
      schemaVersion: 1,
      activeProjectId: remapProjectRef(state.activeProjectId),
      activeBucket: state.activeBucket,
      projects,
      logs,
      riffClips,
      preferences: sanitizePreferences(state.preferences),
    },
    riffIdMap,
  };
}

function readLegacyLocalJson(key: string): unknown | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ CRUD calls

export async function createProjectRecord(
  userId: string,
  project: ActiveProject,
): Promise<FretflowProjectRecord> {
  return pb.collection(COLLECTIONS.projects).create<FretflowProjectRecord>({
    id: project.id,
    user: userId,
    title: project.title,
    subtitle: project.subtitle ?? "",
    target_bpm: project.targetBpm ?? 0,
    is_pinned: project.isPinned,
    is_polish_focus: Boolean(project.isPolishFocus),
    last_log_summary: project.lastLogSummary ?? "",
    client_created_at: project.createdAt,
  });
}

export async function updateProjectRecord(
  projectId: string,
  patch: Partial<{
    title: string;
    subtitle: string;
    target_bpm: number;
    is_pinned: boolean;
    is_polish_focus: boolean;
    last_log_summary: string;
  }>,
): Promise<FretflowProjectRecord> {
  return pb
    .collection(COLLECTIONS.projects)
    .update<FretflowProjectRecord>(projectId, patch);
}

export async function deleteProjectRecord(projectId: string): Promise<void> {
  try {
    await pb.collection(COLLECTIONS.projects).delete(projectId);
  } catch (err) {
    if (errorStatus(err) !== 404) throw err;
  }
}

export async function createPracticeLogRecord(
  userId: string,
  log: PracticeLogEntry,
): Promise<FretflowPracticeLogRecord> {
  return pb.collection(COLLECTIONS.logs).create<FretflowPracticeLogRecord>({
    id: log.id,
    user: userId,
    project: log.projectId ?? "",
    bucket: log.bucket,
    section: log.section,
    clean_bpm: log.cleanBpm ?? 0,
    duration_seconds: Math.max(0, Math.round(log.durationSeconds)),
    note: log.note ?? "",
    logged_at: log.createdAt,
  });
}

export async function deletePracticeLogRecord(logId: string): Promise<void> {
  try {
    await pb.collection(COLLECTIONS.logs).delete(logId);
  } catch (err) {
    if (errorStatus(err) !== 404) throw err;
  }
}

export async function createRiffClipRecord(
  userId: string,
  clip: RiffClipMetadata,
  audioBlob?: Blob | null,
): Promise<FretflowRiffClipRecord> {
  const formData = new FormData();
  formData.append("id", clip.id);
  formData.append("user", userId);
  formData.append("project", clip.projectId ?? "");
  formData.append("label", clip.label);
  formData.append("duration_seconds", String(Math.max(0, Math.round(clip.durationSeconds))));
  formData.append("mime_type", clip.mimeType || "audio/webm");
  formData.append("recorded_at", clip.createdAt);

  if (audioBlob && audioBlob.size > 0) {
    const ext = extensionForMimeType(
      clip.mimeType || audioBlob.type || "audio/webm",
    );
    const filename = `${clip.id}.${ext}`;
    const file = new File([audioBlob], filename, {
      type: clip.mimeType || audioBlob.type || "audio/webm",
    });
    formData.append("audio", file);
  }

  return pb
    .collection(COLLECTIONS.riffClips)
    .create<FretflowRiffClipRecord>(formData);
}

export async function updateRiffClipRecord(
  clipId: string,
  patch: Partial<{ label: string; project: string }>,
): Promise<FretflowRiffClipRecord> {
  return pb
    .collection(COLLECTIONS.riffClips)
    .update<FretflowRiffClipRecord>(clipId, patch);
}

export async function deleteRiffClipRecord(clipId: string): Promise<void> {
  try {
    await pb.collection(COLLECTIONS.riffClips).delete(clipId);
  } catch (err) {
    if (errorStatus(err) !== 404) throw err;
  }
}

// Short-lived PocketBase protected-file token cache (valid ~2 min; refresh after 60s).
let cachedFileToken: { token: string; fetchedAt: number; userId: string } | null =
  null;

async function getProtectedFileToken(userId: string): Promise<string> {
  const now = Date.now();
  if (
    cachedFileToken &&
    cachedFileToken.userId === userId &&
    now - cachedFileToken.fetchedAt < 60_000
  ) {
    return cachedFileToken.token;
  }
  const token = await pb.files.getToken();
  cachedFileToken = { token, fetchedAt: now, userId };
  return token;
}

export function clearFileTokenCache(): void {
  cachedFileToken = null;
}

/**
 * Downloads a protected riff audio file from PocketBase as a Blob so it can be
 * cached in IndexedDB and played offline without token expiration.
 */
export async function fetchRemoteRiffAudioBlob(
  userId: string,
  clip: RiffClipMetadata,
): Promise<Blob | null> {
  if (!clip.remoteAudioFile) {
    return null;
  }
  const token = await getProtectedFileToken(userId);
  const url = pb.files.getURL(
    { id: clip.id, collectionName: COLLECTIONS.riffClips },
    clip.remoteAudioFile,
    { token },
  );
  const res = await fetch(url);
  if (!res.ok) {
    return null;
  }
  return res.blob();
}

export async function upsertUserStateRecord(
  userId: string,
  existingRecordId: string | null,
  patch: UserStatePatch,
): Promise<string> {
  if (existingRecordId) {
    try {
      const updated = await pb
        .collection(COLLECTIONS.userState)
        .update<FretflowUserStateRecord>(existingRecordId, patch);
      return updated.id;
    } catch (err) {
      if (errorStatus(err) !== 404) throw err;
    }
  }

  try {
    const created = await pb
      .collection(COLLECTIONS.userState)
      .create<FretflowUserStateRecord>({
        user: userId,
        ...patch,
      });
    return created.id;
  } catch (err) {
    // Handle race where another tab created the unique user_state record first.
    if (errorStatus(err) === 400) {
      const list = await pb
        .collection(COLLECTIONS.userState)
        .getList<FretflowUserStateRecord>(1, 1);
      if (list.items[0]) {
        const updated = await pb
          .collection(COLLECTIONS.userState)
          .update<FretflowUserStateRecord>(list.items[0].id, patch);
        return updated.id;
      }
    }
    throw err;
  }
}

// ------------------------------------------------------------------ Full load & migration

async function seedRemoteWorkspace(
  userId: string,
  practiceState: PracticeAppState,
  scalePlayerState: ScalePlayerPersistedState,
  earTrainerState: EarTrainerPersistedState,
  riffIdMap?: Map<string, string>,
): Promise<{
  practiceState: PracticeAppState;
  userStateRecordId: string;
}> {
  // 1. Create projects first so relation references resolve.
  for (const project of practiceState.projects) {
    await createProjectRecord(userId, project);
  }

  // 2. Create practice logs.
  for (const log of practiceState.logs) {
    await createPracticeLogRecord(userId, log);
  }

  // 3. Create riff clips (attaching IndexedDB audio blobs if present locally).
  const reverseRiffMap = new Map<string, string>();
  if (riffIdMap) {
    for (const [oldId, newId] of riffIdMap) {
      reverseRiffMap.set(newId, oldId);
    }
  }

  const syncedClips: RiffClipMetadata[] = [];
  for (const clip of practiceState.riffClips) {
    const oldId = reverseRiffMap.get(clip.id);
    const localBlob =
      (await getAudioBlob(clip.id)) ??
      (oldId ? await getAudioBlob(oldId) : null);

    if (localBlob && oldId && oldId !== clip.id) {
      await saveAudioBlob(clip.id, localBlob);
      await deleteAudioBlob(oldId);
    }

    const record = await createRiffClipRecord(userId, clip, localBlob);
    syncedClips.push({
      ...clip,
      remoteAudioFile: record.audio || undefined,
    });
  }

  // 4. Create the single user_state document.
  const userStateRecordId = await upsertUserStateRecord(userId, null, {
    active_project: practiceState.activeProjectId ?? "",
    active_bucket: practiceState.activeBucket,
    preferences: practiceState.preferences,
    scale_player: scalePlayerState,
    ear_trainer: earTrainerState,
  });

  return {
    practiceState: {
      ...practiceState,
      riffClips: syncedClips,
    },
    userStateRecordId,
  };
}

/**
 * Loads the signed-in user's full FretFlow workspace from PocketBase.
 * On first sign-in (when PocketBase has no FretFlow records for this user yet),
 * seamlessly migrates any existing pre-auth localStorage/IndexedDB data up to
 * PocketBase, or seeds a starter sample project if starting fresh.
 */
export async function loadUserWorkspace(
  userId: string,
  sanitizePractice: (raw: unknown) => PracticeAppState | null,
): Promise<LoadedWorkspace> {
  const [projectRecords, logRecords, riffRecords, userStateList] =
    await Promise.all([
      pb
        .collection(COLLECTIONS.projects)
        .getFullList<FretflowProjectRecord>({
          sort: "-client_created_at,-created",
        }),
      pb
        .collection(COLLECTIONS.logs)
        .getFullList<FretflowPracticeLogRecord>({
          sort: "-logged_at,-created",
        }),
      pb
        .collection(COLLECTIONS.riffClips)
        .getFullList<FretflowRiffClipRecord>({
          sort: "-recorded_at,-created",
        }),
      pb
        .collection(COLLECTIONS.userState)
        .getList<FretflowUserStateRecord>(1, 1),
    ]);

  const userStateRecord = userStateList.items[0] ?? null;
  const hasRemoteData =
    Boolean(userStateRecord) ||
    projectRecords.length > 0 ||
    logRecords.length > 0 ||
    riffRecords.length > 0;

  if (hasRemoteData) {
    const projects = projectRecords.map(recordToProject);
    const projectIds = new Set(projects.map((p) => p.id));
    const logs = logRecords.map(recordToLog);
    const riffClips = riffRecords.map(recordToRiffClip);

    const activeProjectCandidate = userStateRecord?.active_project || null;
    const activeProjectId =
      activeProjectCandidate && projectIds.has(activeProjectCandidate)
        ? activeProjectCandidate
        : (projects.find((p) => p.isPinned)?.id ?? projects[0]?.id ?? null);

    const activeBucket: PracticeBucket =
      userStateRecord?.active_bucket &&
      VALID_BUCKETS.has(userStateRecord.active_bucket)
        ? userStateRecord.active_bucket
        : "repertoire";

    const preferences = sanitizePreferences(userStateRecord?.preferences);
    const rawScalePlayer = userStateRecord?.scale_player;
    const scalePlayerState =
      sanitizeScalePlayerState(rawScalePlayer) ??
      createDefaultScalePlayerState();
    const rawVersionCandidate =
      rawScalePlayer && typeof rawScalePlayer === "object"
        ? (rawScalePlayer as { schemaVersion?: unknown }).schemaVersion
        : undefined;
    const rawScaleSchemaVersion =
      typeof rawVersionCandidate === "number" &&
      Number.isFinite(rawVersionCandidate)
        ? Math.floor(rawVersionCandidate)
        : 1;
    const migratedScalePlayer = Boolean(
      userStateRecord &&
        rawScalePlayer &&
        rawScaleSchemaVersion < scalePlayerState.schemaVersion,
    );
    const earTrainerState =
      sanitizeEarTrainerState(userStateRecord?.ear_trainer) ??
      createDefaultEarTrainerState();

    let userStateRecordId = userStateRecord?.id ?? null;
    if (!userStateRecordId) {
      userStateRecordId = await upsertUserStateRecord(userId, null, {
        active_project: activeProjectId ?? "",
        active_bucket: activeBucket,
        preferences,
        scale_player: scalePlayerState,
        ear_trainer: earTrainerState,
      });
    }

    return {
      practiceState: {
        schemaVersion: 1,
        activeProjectId,
        activeBucket,
        projects,
        logs,
        riffClips,
        preferences,
      },
      scalePlayerState,
      earTrainerState,
      userStateRecordId,
      migratedFromLocal: false,
      migratedScalePlayer,
    };
  }

  // No remote records yet: check for pre-PocketBase localStorage data to migrate.
  const legacyPracticeRaw = readLegacyLocalJson(STORAGE_KEY);
  const legacyPractice = legacyPracticeRaw
    ? sanitizePractice(legacyPracticeRaw)
    : null;
  const legacyScaleRaw = readLegacyLocalJson(SCALE_PLAYER_STORAGE_KEY);
  const legacyScale = legacyScaleRaw
    ? sanitizeScalePlayerState(legacyScaleRaw)
    : null;
  const legacyEarRaw = readLegacyLocalJson(EAR_TRAINER_STORAGE_KEY);
  const legacyEar = legacyEarRaw ? sanitizeEarTrainerState(legacyEarRaw) : null;

  const hasLegacyLocal = Boolean(legacyPractice || legacyScale || legacyEar);

  if (hasLegacyLocal) {
    const seedFallback = createSeedWorkspace();
    const remapped = remapStateToPbIds(
      legacyPractice ?? seedFallback.practiceState,
    );
    const scalePlayerState = legacyScale ?? seedFallback.scalePlayerState;
    const earTrainerState = legacyEar ?? seedFallback.earTrainerState;

    const seeded = await seedRemoteWorkspace(
      userId,
      remapped.state,
      scalePlayerState,
      earTrainerState,
      remapped.riffIdMap,
    );

    return {
      practiceState: seeded.practiceState,
      scalePlayerState,
      earTrainerState,
      userStateRecordId: seeded.userStateRecordId,
      migratedFromLocal: true,
      migratedScalePlayer: false,
    };
  }

  // Brand-new account with no local or remote data: seed the starter project.
  const freshSeed = createSeedWorkspace();
  const seeded = await seedRemoteWorkspace(
    userId,
    freshSeed.practiceState,
    freshSeed.scalePlayerState,
    freshSeed.earTrainerState,
  );

  return {
    practiceState: seeded.practiceState,
    scalePlayerState: freshSeed.scalePlayerState,
    earTrainerState: freshSeed.earTrainerState,
    userStateRecordId: seeded.userStateRecordId,
    migratedFromLocal: false,
    migratedScalePlayer: false,
  };
}

/**
 * Replaces the user's remote practice projects, logs, active selection, and
 * preferences with an imported JSON backup (preserving existing uploaded riff
 * audio files where possible).
 */
export async function syncImportedPracticeState(
  userId: string,
  userStateRecordId: string | null,
  imported: PracticeAppState,
): Promise<{
  practiceState: PracticeAppState;
  userStateRecordId: string;
}> {
  const { state: remapped } = remapStateToPbIds(imported);

  const [existingLogs, existingProjects, existingRiffs] = await Promise.all([
    pb
      .collection(COLLECTIONS.logs)
      .getFullList<FretflowPracticeLogRecord>({ fields: "id" }),
    pb
      .collection(COLLECTIONS.projects)
      .getFullList<FretflowProjectRecord>({ fields: "id" }),
    pb
      .collection(COLLECTIONS.riffClips)
      .getFullList<FretflowRiffClipRecord>({ fields: "id,audio" }),
  ]);

  // Clear active_project reference before deleting old projects.
  const nextUserStateId = await upsertUserStateRecord(
    userId,
    userStateRecordId,
    {
      active_project: "",
      active_bucket: remapped.activeBucket,
      preferences: remapped.preferences,
    },
  );

  for (const log of existingLogs) {
    await deletePracticeLogRecord(log.id);
  }
  for (const proj of existingProjects) {
    await deleteProjectRecord(proj.id);
  }

  for (const project of remapped.projects) {
    await createProjectRecord(userId, project);
  }
  for (const log of remapped.logs) {
    await createPracticeLogRecord(userId, log);
  }

  const existingRiffMap = new Map(existingRiffs.map((r) => [r.id, r.audio]));
  const finalClips: RiffClipMetadata[] = [];
  for (const clip of remapped.riffClips) {
    if (existingRiffMap.has(clip.id)) {
      await updateRiffClipRecord(clip.id, {
        label: clip.label,
        project: clip.projectId ?? "",
      });
      finalClips.push({
        ...clip,
        remoteAudioFile: existingRiffMap.get(clip.id) || clip.remoteAudioFile,
      });
    } else {
      const localBlob = await getAudioBlob(clip.id);
      const created = await createRiffClipRecord(userId, clip, localBlob);
      finalClips.push({
        ...clip,
        remoteAudioFile: created.audio || undefined,
      });
    }
  }

  const updatedStateId = await upsertUserStateRecord(userId, nextUserStateId, {
    active_project: remapped.activeProjectId ?? "",
    active_bucket: remapped.activeBucket,
    preferences: remapped.preferences,
  });

  return {
    practiceState: {
      ...remapped,
      riffClips: finalClips,
    },
    userStateRecordId: updatedStateId,
  };
}
