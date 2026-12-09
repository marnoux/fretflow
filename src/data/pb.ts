import PocketBase, {
  ClientResponseError,
  type RecordModel,
} from "pocketbase";
import { PB_URL } from "../lib/config";
import type { PracticeBucket, UserPreferences } from "../types/practice";
import type { ScalePlayerPersistedState } from "../types/scalePlayer";
import type { EarTrainerPersistedState } from "../types/earTrainer";

export const pb = new PocketBase(PB_URL);

// Disable automatic cancellation of concurrent requests to the same collection.
pb.autoCancellation(false);

export const COLLECTIONS = {
  users: "users",
  projects: "fretflow_projects",
  logs: "fretflow_practice_logs",
  riffClips: "fretflow_riff_clips",
  userState: "fretflow_user_state",
} as const;

export interface UsersRecord extends RecordModel {
  email: string;
  name?: string;
  username?: string;
  avatar?: string;
  verified?: boolean;
}

export interface FretflowProjectRecord extends RecordModel {
  user: string;
  title: string;
  subtitle: string;
  target_bpm: number;
  is_pinned: boolean;
  is_polish_focus: boolean;
  last_log_summary: string;
  client_created_at: string;
}

export interface FretflowPracticeLogRecord extends RecordModel {
  user: string;
  project: string;
  bucket: PracticeBucket;
  section: string;
  clean_bpm: number;
  duration_seconds: number;
  note: string;
  logged_at: string;
}

export interface FretflowRiffClipRecord extends RecordModel {
  user: string;
  project: string;
  label: string;
  duration_seconds: number;
  mime_type: string;
  audio: string;
  recorded_at: string;
}

export interface FretflowUserStateRecord extends RecordModel {
  user: string;
  active_project: string;
  active_bucket: PracticeBucket | "";
  preferences: UserPreferences | null;
  scale_player: ScalePlayerPersistedState | null;
  ear_trainer: EarTrainerPersistedState | null;
}

const PB_ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const PB_ID_LENGTH = 15;
const PB_ID_PATTERN = /^[a-z0-9]{15}$/;

/**
 * Generates a valid PocketBase 15-character lowercase alphanumeric record ID.
 * Using PocketBase-compatible IDs client-side lets optimistic state and remote
 * records share the exact same ID without remapping.
 */
export function newRecordId(): string {
  let id = "";
  while (id.length < PB_ID_LENGTH) {
    const bytes = new Uint8Array(PB_ID_LENGTH);
    if (
      typeof crypto !== "undefined" &&
      typeof crypto.getRandomValues === "function"
    ) {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    for (const byte of bytes) {
      // 252 = 7 * 36 keeps character distribution uniform.
      if (byte < 252 && id.length < PB_ID_LENGTH) {
        id += PB_ID_ALPHABET.charAt(byte % PB_ID_ALPHABET.length);
      }
    }
  }
  return id;
}

export function isValidPbId(id: string | null | undefined): id is string {
  return typeof id === "string" && PB_ID_PATTERN.test(id);
}

export function isClientResponseError(
  error: unknown,
): error is ClientResponseError {
  return error instanceof ClientResponseError;
}

/** HTTP status of a PocketBase error (0 for network errors), or null for other errors. */
export function errorStatus(error: unknown): number | null {
  return isClientResponseError(error) ? error.status : null;
}

export function isNetworkError(error: unknown): boolean {
  if (isClientResponseError(error)) {
    return error.status === 0;
  }
  return error instanceof TypeError;
}

/** Normalizes PocketBase date strings ("YYYY-MM-DD HH:mm:ss.SSSZ") to ISO 8601. */
export function normalizePbDate(raw: string | undefined | null): string {
  if (!raw) {
    return new Date().toISOString();
  }
  const isoCandidate = raw.includes("T") ? raw : raw.replace(" ", "T");
  const parsed = Date.parse(isoCandidate);
  return Number.isFinite(parsed)
    ? new Date(parsed).toISOString()
    : new Date().toISOString();
}
