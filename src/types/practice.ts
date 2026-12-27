import type { MetalGrooveId } from "../utils/metalGrooves";
import type { FeatureUsageState } from "./featureUsage";

export const STORAGE_KEY = "adhd_guitar_app_v1" as const;
export const MAX_PINNED_PROJECTS = 3 as const;

export type PracticeBucket = "mechanics" | "repertoire" | "theory" | "freeplay";

export type TempoMode = "click" | "groove";

export type ClickMode = "accented" | "continuous";

export type PracticeGrooveStyle = "rock-pocket" | MetalGrooveId;

export interface SpeedBurstConfig {
  enabled: boolean;
  baseBars: number; // default 2
  burstBars: number; // default 1
  burstDeltaBpm: number; // default 25
}

export interface SpeedBurstLiveStatus {
  phase: "base" | "burst";
  barInPhase: number;
  totalBarsInPhase: number;
  effectiveBpm: number;
  burstImminent: boolean;
  cyclesCompleted: number;
}

export type TempoRampPaceMode = "bars" | "time";

export type TempoRampEndBehavior = "hold" | "loop" | "stop";

export interface TempoRampConfig {
  enabled: boolean;
  startBpm: number;
  endBpm: number;
  paceMode: TempoRampPaceMode;
  stepBpm: number;
  barsPerStep: number;
  durationSeconds: number;
  endBehavior: TempoRampEndBehavior;
}

export interface TempoRampLiveStatus {
  effectiveBpm: number;
  exactBpm: number;
  progress: number;
  barInRamp: number;
  totalBarsEstimated: number;
  estimatedDurationSeconds: number;
  barsUntilNextStep: number;
  reachedTarget: boolean;
  cyclesCompleted: number;
}

export type TimeSignature = "4/4" | "3/4" | "6/8";

export type MobileTab = "play" | "train" | "practice" | "projects" | "riffs";

export interface PracticeLogEntry {
  id: string;
  projectId: string | null; // null for standalone drills or freeplay
  bucket: PracticeBucket;
  section: string; // e.g., "Solo bars 12–16"
  cleanBpm: number | null;
  durationSeconds: number;
  note?: string;
  createdAt: string; // ISO 8601 timestamp
}

export interface ActiveProject {
  id: string;
  title: string; // e.g., "Song X" or "Alternate Picking Etude"
  subtitle?: string; // e.g., tuning or artist
  targetBpm?: number;
  isPinned: boolean; // Max 3 pinned in rotator
  isPolishFocus?: boolean; // Flag for "90% Wall" songs
  lastLogSummary?: string; // Cached display string for zero-friction resume
  createdAt: string;
  updatedAt: string;
}

export interface RiffClipMetadata {
  id: string; // Matches PocketBase record ID & IndexedDB audio store key
  projectId: string | null;
  label: string; // Default: timestamp or active project name
  durationSeconds: number;
  mimeType: string;
  createdAt: string;
  /** Stored filename in PocketBase `fretflow_riff_clips.audio` when synced */
  remoteAudioFile?: string;
}

export interface RiffScratchpadNote {
  id: string;
  title: string;
  tokens: string[]; // e.g. ["0", "Chug", "6", "0", "1", "Bend"]
  bpm: number;
  projectId: string | null;
  linkedClipId?: string | null;
  createdAt: string;
}

export interface UserPreferences {
  defaultSprintMinutes: number; // Default: 10
  hyperfocusCheckInMinutes: number; // Default: 35 (0 = disabled)
  bpmLadderStep: number; // Default: 5
  bpmLadderRepsRequired: number; // Default: 3
  preferredTempoMode: TempoMode; // Default: 'groove'
  preferredClickMode: ClickMode; // Default: 'accented'
  masterVolume: number; // 0.0 to 1.0
  /** Quick Riff Scratchpad fret/technique ideas (zero-migration JSON sync) */
  riffScratchpads?: RiffScratchpadNote[];
  /** Per-feature usage counts & active dwell time for bloat auditing */
  featureUsage?: FeatureUsageState;
}

export interface PracticeAppState {
  schemaVersion: 1;
  activeProjectId: string | null;
  activeBucket: PracticeBucket;
  projects: ActiveProject[];
  logs: PracticeLogEntry[];
  riffClips: RiffClipMetadata[];
  preferences: UserPreferences;
}

export interface LadderEvent {
  type: "clean" | "level_up" | "miss";
  previousBpm: number;
  newBpm: number;
  streakAfter: number;
  timestamp: number;
}

export interface BucketMeta {
  id: PracticeBucket;
  label: string;
  shortLabel: string;
  description: string;
  durationHint: string;
  suggestedMinutes: number | null; // null = untimed stopwatch
}

export const PRACTICE_BUCKETS: readonly BucketMeta[] = [
  {
    id: "mechanics",
    label: "Mechanics",
    shortLabel: "Mechanics",
    description: "Warm-up, picking accuracy, fretting & stamina",
    durationHint: "5–10 min",
    suggestedMinutes: 5,
  },
  {
    id: "repertoire",
    label: "Repertoire",
    shortLabel: "Repertoire",
    description: "Songs, riffs, solos & finishing passes",
    durationHint: "10–15 min",
    suggestedMinutes: 10,
  },
  {
    id: "theory",
    label: "Theory / Ear Training",
    shortLabel: "Theory",
    description: "Voicings, intervals, fretboard & transcribing",
    durationHint: "5–10 min",
    suggestedMinutes: 5,
  },
  {
    id: "freeplay",
    label: "Free Play / Writing",
    shortLabel: "Free Play",
    description: "Noodle, jam, write riffs — no countdown pressure",
    durationHint: "Untimed",
    suggestedMinutes: null,
  },
] as const;

export const DEFAULT_PREFERENCES: UserPreferences = {
  defaultSprintMinutes: 10,
  hyperfocusCheckInMinutes: 35,
  bpmLadderStep: 5,
  bpmLadderRepsRequired: 3,
  preferredTempoMode: "groove",
  preferredClickMode: "accented",
  masterVolume: 0.75,
};

export function formatLogSummary(
  section: string,
  cleanBpm: number | null,
  note?: string,
): string {
  const trimmedSection = section.trim() || "Practice sprint";
  const bpmPart = cleanBpm !== null ? ` — Clean at ${cleanBpm} BPM` : "";
  const notePart = note && note.trim() ? ` · ${note.trim()}` : "";
  return `${trimmedSection}${bpmPart}${notePart}`;
}
