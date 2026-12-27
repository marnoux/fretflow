export type FeatureWorkspace = "play" | "train" | "practice";

export type FeatureId =
  // Play workspace
  | "play.fretboard_2d"
  | "play.fretboard_3d"
  | "play.ball_2d"
  | "play.scale_selector"
  | "play.jam_scales"
  | "play.surprise_me"
  | "play.solo_coach"
  | "play.mirror_fifth"
  | "play.focus_island"
  | "play.focus_chunks"
  | "play.focus_inlays"
  | "play.focus_octaves"
  | "play.degree_filter"
  | "play.chord_deck"
  | "play.drop_a_barres"
  | "play.custom_progression"
  | "play.beat_groove"
  | "play.mixer"
  | "play.tuning"
  // Train workspace
  | "train.ear_degrees"
  | "train.ear_melodies"
  | "train.ear_voice"
  | "train.ear_pocket"
  | "train.ear_freeplay"
  | "train.ear_metal_sandbox"
  | "train.ear_metal_pocket"
  | "train.note_drill"
  | "train.note_hunt"
  | "train.note_mastery"
  | "train.circle_of_fifths"
  | "train.circle_pocket"
  | "train.commute_hunter"
  | "train.commute_viz"
  | "train.commute_rhythm"
  | "train.commute_fingers"
  // Practice workspace
  | "practice.two_min_hero"
  | "practice.menu_buckets"
  | "practice.timer"
  | "practice.micro_sprints"
  | "practice.metronome"
  | "practice.bpm_ladder"
  | "practice.speed_burst"
  | "practice.tempo_ramp"
  | "practice.metal_warmups"
  | "practice.metal_constraints"
  | "practice.projects"
  | "practice.polish_sprint"
  | "practice.riff_recorder"
  | "practice.riff_scratchpad"
  | "practice.quick_log";

export interface FeatureDefinition {
  id: FeatureId;
  label: string;
  workspace: FeatureWorkspace;
  description: string;
}

export interface FeatureUsageEntry {
  /** Number of distinct uses / engagements */
  uses: number;
  /** Cumulative active time spent with this feature open or running (seconds) */
  totalSeconds: number;
  /** Distinct local calendar dates (YYYY-MM-DD) when used */
  activeDays: string[];
  /** ISO timestamp of first recorded use */
  firstUsedAt: string;
  /** ISO timestamp of most recent recorded use */
  lastUsedAt: string;
}

export interface DailyPracticeBucket {
  /** Deduplicated active wall-clock practice seconds for this local calendar day */
  total: number;
  /** Active seconds spent in the Play workspace */
  play: number;
  /** Active seconds spent in the Train workspace */
  train: number;
  /** Active seconds spent in the Practice workspace */
  practice: number;
}

export interface FeatureUsageState {
  schemaVersion: 1;
  /** ISO timestamp when this tracking period began */
  trackingStartedAt: string;
  /** ISO timestamp of last explicit reset (used to arbitrate cross-device merges) */
  resetAt?: string;
  /** Usage metrics keyed by FeatureId */
  features: Partial<Record<FeatureId, FeatureUsageEntry>>;
  /** Deduplicated wall-clock practice seconds keyed by local date (YYYY-MM-DD) */
  dailyPractice?: Record<string, DailyPracticeBucket>;
}

export interface FeatureUsageBatch {
  uses?: Partial<Record<FeatureId, number>>;
  seconds?: Partial<Record<FeatureId, number>>;
  /** Features that crossed dwell threshold and should get +1 use only if not explicitly tracked recently */
  implicitUses?: FeatureId[];
  /** Deduplicated wall-clock active seconds by primary workspace */
  practiceSeconds?: Partial<Record<FeatureWorkspace, number>>;
}

export type FeatureUsageStatus = "unused" | "rare" | "active";
