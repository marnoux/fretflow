import type {
  DailyPracticeBucket,
  FeatureDefinition,
  FeatureId,
  FeatureUsageBatch,
  FeatureUsageEntry,
  FeatureUsageState,
  FeatureUsageStatus,
  FeatureWorkspace,
} from "../types/featureUsage";

const MAX_ACTIVE_DAYS = 180;
const MAX_DAILY_PRACTICE_DAYS = 365;
const MAX_SECONDS_PER_DAY = 86_400;
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const WORKSPACE_LABELS: Record<FeatureWorkspace, string> = {
  play: "Play",
  train: "Train",
  practice: "Practice",
};

export const FEATURE_CATALOG: readonly FeatureDefinition[] = [
  // Play workspace
  {
    id: "play.fretboard_2d",
    label: "2D Fretboard",
    workspace: "play",
    description: "Flat 2D fretboard diagram",
  },
  {
    id: "play.fretboard_3d",
    label: "3D Fretboard",
    workspace: "play",
    description: "3D player's-view perspective neck",
  },
  {
    id: "play.ball_2d",
    label: "2D Bouncing Ball",
    workspace: "play",
    description: "Animated note ball overlay on the 2D board",
  },
  {
    id: "play.scale_selector",
    label: "Scale & Key Selector",
    workspace: "play",
    description: "Picking root keys and scale definitions",
  },
  {
    id: "play.jam_scales",
    label: "Jam Scales",
    workspace: "play",
    description: "Compatible jam scale dialog and cycling",
  },
  {
    id: "play.surprise_me",
    label: "Surprise Me",
    workspace: "play",
    description: "Random key, scale, and progression button",
  },
  {
    id: "play.solo_coach",
    label: "Solo Coach",
    workspace: "play",
    description: "Color-note targeter, phrasing prompts & breath cue",
  },
  {
    id: "play.mirror_fifth",
    label: "5th-String Mirror",
    workspace: "play",
    description: "Drop-tuning octave mirror between 7th & 5th strings",
  },
  {
    id: "play.focus_island",
    label: "Island Focus (1/2/3 str)",
    workspace: "play",
    description: "Isolating 1 full string or 2–3 strings in a 5-fret window",
  },
  {
    id: "play.focus_chunks",
    label: "3NPS Chunks",
    workspace: "play",
    description: "3-notes-per-string position shapes & chunk playback",
  },
  {
    id: "play.focus_inlays",
    label: "Inlay Dots Overlay",
    workspace: "play",
    description: "Aligning scale notes with physical neck inlay dots",
  },
  {
    id: "play.focus_octaves",
    label: "Octaves Overlay",
    workspace: "play",
    description: "Root anchors and geometric octave shortcut paths",
  },
  {
    id: "play.degree_filter",
    label: "Degree Legend & Filter",
    workspace: "play",
    description: "Interactive 7-degree legend, Chord/Pentatonic & Key/Chord ref",
  },
  {
    id: "play.chord_deck",
    label: "Chord Pads & Progressions",
    workspace: "play",
    description: "Diatonic chord pads, voicing cycle & progression playback",
  },
  {
    id: "play.drop_a_barres",
    label: "Drop A 1-Finger Barres",
    workspace: "play",
    description: "Drop A power-chord barre progression presets",
  },
  {
    id: "play.custom_progression",
    label: "Custom Progression Editor",
    workspace: "play",
    description: "Creating or editing custom chord progressions",
  },
  {
    id: "play.beat_groove",
    label: "Play Beat & Grooves",
    workspace: "play",
    description: "Play-tab click and drum groove accompaniment",
  },
  {
    id: "play.mixer",
    label: "Audio Mixer",
    workspace: "play",
    description: "Play faders, instrument sounds & reverb",
  },
  {
    id: "play.tuning",
    label: "Tuning & Play Settings",
    workspace: "play",
    description: "String count, tuning presets & fretboard display settings",
  },

  // Train workspace
  {
    id: "train.ear_degrees",
    label: "Ear Trainer · Degrees",
    workspace: "train",
    description: "Single scale degree recognition over tonic drone",
  },
  {
    id: "train.ear_melodies",
    label: "Ear Trainer · Melodies",
    workspace: "train",
    description: "Short melodic phrase identification",
  },
  {
    id: "train.ear_voice",
    label: "Ear Trainer · Voice (Mic)",
    workspace: "train",
    description: "Singing prompted degrees into the live mic tuner",
  },
  {
    id: "train.ear_pocket",
    label: "Ear Trainer · Pocket Mode",
    workspace: "train",
    description: "Hands-free spoken ear training drills",
  },
  {
    id: "train.ear_freeplay",
    label: "Ear Trainer · Free Play",
    workspace: "train",
    description: "Open sandbox over a steady tonic drone",
  },
  {
    id: "train.ear_metal_sandbox",
    label: "Open-A Metal Sandbox",
    workspace: "train",
    description: "Distorted Open-A drone, 4 emotional buckets & Riff Roulette",
  },
  {
    id: "train.ear_metal_pocket",
    label: "Open-A Metal · Pocket Mode",
    workspace: "train",
    description: "Background hands-free Open-A interval ear training with spoken reveal",
  },
  {
    id: "train.note_drill",
    label: "Note Trainer · Drill",
    workspace: "train",
    description: "Fretboard note trainer (Guided, Blind Recall & Mic)",
  },
  {
    id: "train.note_hunt",
    label: "60s Note Hunt",
    workspace: "train",
    description: "Timed 60-second fretboard note sprint",
  },
  {
    id: "train.note_mastery",
    label: "Note Trainer · Mastery",
    workspace: "train",
    description: "Fretboard note mastery heatmap & session stats",
  },
  {
    id: "train.circle_of_fifths",
    label: "Circle of 5ths",
    workspace: "train",
    description: "Interactive Circle of 5ths wheel & quiz",
  },
  {
    id: "train.circle_pocket",
    label: "Circle of 5ths · Pocket Mode",
    workspace: "train",
    description: "Hands-free spoken Circle of 5ths voice drills",
  },
  {
    id: "train.commute_hunter",
    label: "Commute · Interval Hunter",
    workspace: "train",
    description: "Spotting target intervals in music playlists",
  },
  {
    id: "train.commute_viz",
    label: "Commute · Closed-Eye Viz",
    workspace: "train",
    description: "Spoken 2-minute fretboard visualization sprints",
  },
  {
    id: "train.commute_rhythm",
    label: "Commute · Rhythm Pad",
    workspace: "train",
    description: "Gallop & triplet touch rhythm tapper",
  },
  {
    id: "train.commute_fingers",
    label: "Commute · 3NPS Tapper",
    workspace: "train",
    description: "Pinky & 3NPS finger-shape tapper",
  },

  // Practice workspace
  {
    id: "practice.two_min_hero",
    label: "Just Play 2 Minutes",
    workspace: "practice",
    description: "Zero-friction 2-minute quick-start button",
  },
  {
    id: "practice.menu_buckets",
    label: "Practice Menu Buckets",
    workspace: "practice",
    description: "Mechanics, Repertoire, Theory & Free Play selectors",
  },
  {
    id: "practice.timer",
    label: "Visual Sprint Timer",
    workspace: "practice",
    description: "Visual countdown / untimed practice ring",
  },
  {
    id: "practice.micro_sprints",
    label: "2-Min Micro-Sprint Circuits",
    workspace: "practice",
    description: "Auto-rotating spoken micro-sprint circuits",
  },
  {
    id: "practice.metronome",
    label: "Metronome & Grooves",
    workspace: "practice",
    description: "Practice click, continuous click & metal grooves",
  },
  {
    id: "practice.bpm_ladder",
    label: "BPM Ladder",
    workspace: "practice",
    description: "Clean/Miss rep counter with automatic BPM step-ups",
  },
  {
    id: "practice.speed_burst",
    label: "Speed-Burst (+25 BPM)",
    workspace: "practice",
    description: "Alternating base & fast burst tempo trainer",
  },
  {
    id: "practice.tempo_ramp",
    label: "Tempo Ramp (A → B)",
    workspace: "practice",
    description: "Gradual two-point BPM speed-up metronome",
  },
  {
    id: "practice.metal_warmups",
    label: "Metal Drill Deck · Warm-Ups",
    workspace: "practice",
    description: "Drop A real-riff warm-ups & tempo loader",
  },
  {
    id: "practice.metal_constraints",
    label: "Metal Drill Deck · Constraints",
    workspace: "practice",
    description: "Creative constraint roller & drill launcher",
  },
  {
    id: "practice.projects",
    label: "Projects Rotator",
    workspace: "practice",
    description: "Pinned & parked song/drill project cards",
  },
  {
    id: "practice.polish_sprint",
    label: "90% Wall Polish Sprint",
    workspace: "practice",
    description: "10-minute bounded finishing sprint banner",
  },
  {
    id: "practice.riff_recorder",
    label: "Audio Riff Recorder",
    workspace: "practice",
    description: "Mic audio clip recorder & playback",
  },
  {
    id: "practice.riff_scratchpad",
    label: "Quick Riff Scratchpad",
    workspace: "practice",
    description: "Fret & technique token riff scratchpad",
  },
  {
    id: "practice.quick_log",
    label: "Quick Log Drawer",
    workspace: "practice",
    description: "Logging sprints & viewing resume bookmarks",
  },
] as const;

export const FEATURE_BY_ID: ReadonlyMap<FeatureId, FeatureDefinition> = new Map(
  FEATURE_CATALOG.map((def) => [def.id, def]),
);

const VALID_FEATURE_IDS = new Set<string>(FEATURE_CATALOG.map((def) => def.id));

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function normalizeIso(raw: unknown, fallback: string): string {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : fallback;
}

function clampInt(raw: unknown, min: number, max: number): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return min;
  return Math.max(min, Math.min(max, Math.round(raw)));
}

function normalizeActiveDays(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item === "string" && DATE_KEY_PATTERN.test(item)) {
      unique.add(item);
    }
  }
  return Array.from(unique).sort().slice(-MAX_ACTIVE_DAYS);
}

function sanitizeDailyPractice(
  raw: unknown,
): Record<string, DailyPracticeBucket> {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw as Record<string, unknown>;
  const entries: [string, DailyPracticeBucket][] = [];

  for (const [key, val] of Object.entries(obj)) {
    if (!DATE_KEY_PATTERN.test(key) || !val || typeof val !== "object") {
      continue;
    }
    const item = val as Record<string, unknown>;
    const play = clampInt(item.play, 0, MAX_SECONDS_PER_DAY);
    const train = clampInt(item.train, 0, MAX_SECONDS_PER_DAY);
    const practice = clampInt(item.practice, 0, MAX_SECONDS_PER_DAY);
    const total = Math.min(MAX_SECONDS_PER_DAY, play + train + practice);
    if (total === 0) continue;
    entries.push([key, { total, play, train, practice }]);
  }

  entries.sort(([a], [b]) => a.localeCompare(b));
  const trimmed = entries.slice(-MAX_DAILY_PRACTICE_DAYS);
  const out: Record<string, DailyPracticeBucket> = {};
  for (const [k, v] of trimmed) {
    out[k] = v;
  }
  return out;
}

export function createDefaultFeatureUsageState(
  nowIso: string = new Date().toISOString(),
): FeatureUsageState {
  return {
    schemaVersion: 1,
    trackingStartedAt: nowIso,
    features: {},
    dailyPractice: {},
  };
}

export function sanitizeFeatureUsageState(raw: unknown): FeatureUsageState {
  const nowIso = new Date().toISOString();
  if (!raw || typeof raw !== "object") {
    return createDefaultFeatureUsageState(nowIso);
  }
  const obj = raw as Record<string, unknown>;
  const trackingStartedAt = normalizeIso(obj.trackingStartedAt, nowIso);
  const resetAt =
    typeof obj.resetAt === "string" && Number.isFinite(Date.parse(obj.resetAt))
      ? new Date(Date.parse(obj.resetAt)).toISOString()
      : undefined;

  const features: Partial<Record<FeatureId, FeatureUsageEntry>> = {};
  if (obj.features && typeof obj.features === "object") {
    const rawFeatures = obj.features as Record<string, unknown>;
    for (const [key, value] of Object.entries(rawFeatures)) {
      if (!VALID_FEATURE_IDS.has(key) || !value || typeof value !== "object") {
        continue;
      }
      const item = value as Record<string, unknown>;
      const uses = clampInt(item.uses, 0, 1_000_000);
      const totalSeconds = clampInt(item.totalSeconds, 0, 100_000_000);
      const activeDays = normalizeActiveDays(item.activeDays);
      if (uses === 0 && totalSeconds === 0 && activeDays.length === 0) {
        continue;
      }
      const firstUsedAt = normalizeIso(item.firstUsedAt, trackingStartedAt);
      const lastUsedAt = normalizeIso(item.lastUsedAt, firstUsedAt);
      features[key as FeatureId] = {
        uses,
        totalSeconds,
        activeDays,
        firstUsedAt:
          Date.parse(firstUsedAt) <= Date.parse(lastUsedAt)
            ? firstUsedAt
            : lastUsedAt,
        lastUsedAt:
          Date.parse(lastUsedAt) >= Date.parse(firstUsedAt)
            ? lastUsedAt
            : firstUsedAt,
      };
    }
  }

  const dailyPractice = sanitizeDailyPractice(obj.dailyPractice);

  return {
    schemaVersion: 1,
    trackingStartedAt,
    ...(resetAt ? { resetAt } : {}),
    features,
    dailyPractice,
  };
}

export function applyFeatureUsageBatch(
  state: FeatureUsageState | undefined,
  batch: FeatureUsageBatch,
  now: Date = new Date(),
): FeatureUsageState {
  const base = state ?? createDefaultFeatureUsageState(now.toISOString());
  const useEntries = batch.uses ? Object.entries(batch.uses) : [];
  const secEntries = batch.seconds ? Object.entries(batch.seconds) : [];

  const touchedIds = new Set<FeatureId>();
  for (const [id, count] of useEntries) {
    if (VALID_FEATURE_IDS.has(id) && typeof count === "number" && count > 0) {
      touchedIds.add(id as FeatureId);
    }
  }
  for (const [id, secs] of secEntries) {
    if (VALID_FEATURE_IDS.has(id) && typeof secs === "number" && secs > 0) {
      touchedIds.add(id as FeatureId);
    }
  }

  const addPlay = Math.max(0, Math.round(batch.practiceSeconds?.play ?? 0));
  const addTrain = Math.max(0, Math.round(batch.practiceSeconds?.train ?? 0));
  const addPractice = Math.max(
    0,
    Math.round(batch.practiceSeconds?.practice ?? 0),
  );
  const hasPracticeSeconds = addPlay > 0 || addTrain > 0 || addPractice > 0;

  if (touchedIds.size === 0 && !hasPracticeSeconds) {
    return base;
  }

  const nowIso = now.toISOString();
  const todayKey = getLocalDateKey(now);
  const nextFeatures: Partial<Record<FeatureId, FeatureUsageEntry>> =
    touchedIds.size > 0 ? { ...base.features } : base.features;

  for (const id of touchedIds) {
    const addUses = Math.max(0, Math.round(batch.uses?.[id] ?? 0));
    const addSeconds = Math.max(0, Math.round(batch.seconds?.[id] ?? 0));
    if (addUses === 0 && addSeconds === 0) continue;

    const prev = nextFeatures[id];
    const nextActiveDays = prev ? [...prev.activeDays] : [];
    if (
      nextActiveDays[nextActiveDays.length - 1] !== todayKey &&
      !nextActiveDays.includes(todayKey)
    ) {
      nextActiveDays.push(todayKey);
      nextActiveDays.sort();
      if (nextActiveDays.length > MAX_ACTIVE_DAYS) {
        nextActiveDays.splice(0, nextActiveDays.length - MAX_ACTIVE_DAYS);
      }
    }

    nextFeatures[id] = {
      uses: (prev?.uses ?? 0) + addUses,
      totalSeconds: (prev?.totalSeconds ?? 0) + addSeconds,
      activeDays: nextActiveDays,
      firstUsedAt: prev?.firstUsedAt ?? nowIso,
      lastUsedAt: nowIso,
    };
  }

  let nextDailyPractice = base.dailyPractice ?? {};
  if (hasPracticeSeconds) {
    const prevDay = nextDailyPractice[todayKey] ?? {
      total: 0,
      play: 0,
      train: 0,
      practice: 0,
    };
    const play = Math.min(MAX_SECONDS_PER_DAY, prevDay.play + addPlay);
    const train = Math.min(MAX_SECONDS_PER_DAY, prevDay.train + addTrain);
    const practice = Math.min(
      MAX_SECONDS_PER_DAY,
      prevDay.practice + addPractice,
    );
    const total = Math.min(MAX_SECONDS_PER_DAY, play + train + practice);

    const updatedMap: Record<string, DailyPracticeBucket> = {
      ...nextDailyPractice,
      [todayKey]: { total, play, train, practice },
    };
    const keys = Object.keys(updatedMap);
    if (keys.length > MAX_DAILY_PRACTICE_DAYS) {
      keys.sort();
      const dropCount = keys.length - MAX_DAILY_PRACTICE_DAYS;
      for (let i = 0; i < dropCount; i += 1) {
        delete updatedMap[keys[i]];
      }
    }
    nextDailyPractice = updatedMap;
  }

  return {
    ...base,
    features: nextFeatures,
    dailyPractice: nextDailyPractice,
  };
}

function mergeDailyPracticeMaps(
  a: Record<string, DailyPracticeBucket> | undefined,
  b: Record<string, DailyPracticeBucket> | undefined,
): Record<string, DailyPracticeBucket> {
  const keys = Array.from(
    new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})]),
  )
    .filter((k) => DATE_KEY_PATTERN.test(k))
    .sort()
    .slice(-MAX_DAILY_PRACTICE_DAYS);

  const merged: Record<string, DailyPracticeBucket> = {};
  for (const key of keys) {
    const ba = a?.[key];
    const bb = b?.[key];
    const play = Math.max(ba?.play ?? 0, bb?.play ?? 0);
    const train = Math.max(ba?.train ?? 0, bb?.train ?? 0);
    const practice = Math.max(ba?.practice ?? 0, bb?.practice ?? 0);
    const total = Math.min(MAX_SECONDS_PER_DAY, play + train + practice);
    if (total > 0) {
      merged[key] = { total, play, train, practice };
    }
  }
  return merged;
}

/**
 * Idempotent cross-device merge for FeatureUsageState.
 * Honors whichever side has a newer explicit `resetAt`; otherwise keeps the
 * earliest tracking start and joins each feature and daily practice bucket by
 * max values + union of active days.
 */
export function mergeFeatureUsageStates(
  a: FeatureUsageState | undefined,
  b: FeatureUsageState | undefined,
): FeatureUsageState {
  if (!a && !b) return createDefaultFeatureUsageState();
  if (!a) return sanitizeFeatureUsageState(b);
  if (!b) return sanitizeFeatureUsageState(a);

  const resetA = a.resetAt ? Date.parse(a.resetAt) : 0;
  const resetB = b.resetAt ? Date.parse(b.resetAt) : 0;

  if (resetA > 0 && resetA > resetB) {
    const filteredB: Partial<Record<FeatureId, FeatureUsageEntry>> = {};
    for (const [k, entry] of Object.entries(b.features)) {
      if (entry && Date.parse(entry.lastUsedAt) > resetA) {
        filteredB[k as FeatureId] = entry;
      }
    }
    const resetDayA = getLocalDateKey(new Date(resetA));
    const filteredDailyB: Record<string, DailyPracticeBucket> = {};
    for (const [dayKey, bucket] of Object.entries(b.dailyPractice ?? {})) {
      if (dayKey > resetDayA) {
        filteredDailyB[dayKey] = bucket;
      }
    }
    if (
      Object.keys(filteredB).length === 0 &&
      Object.keys(filteredDailyB).length === 0
    ) {
      return a;
    }
    return mergeFeatureUsageStates(a, {
      schemaVersion: 1,
      trackingStartedAt: a.trackingStartedAt,
      resetAt: a.resetAt,
      features: filteredB,
      dailyPractice: filteredDailyB,
    });
  }

  if (resetB > 0 && resetB > resetA) {
    const filteredA: Partial<Record<FeatureId, FeatureUsageEntry>> = {};
    for (const [k, entry] of Object.entries(a.features)) {
      if (entry && Date.parse(entry.lastUsedAt) > resetB) {
        filteredA[k as FeatureId] = entry;
      }
    }
    const resetDayB = getLocalDateKey(new Date(resetB));
    const filteredDailyA: Record<string, DailyPracticeBucket> = {};
    for (const [dayKey, bucket] of Object.entries(a.dailyPractice ?? {})) {
      if (dayKey > resetDayB) {
        filteredDailyA[dayKey] = bucket;
      }
    }
    if (
      Object.keys(filteredA).length === 0 &&
      Object.keys(filteredDailyA).length === 0
    ) {
      return b;
    }
    return mergeFeatureUsageStates(
      {
        schemaVersion: 1,
        trackingStartedAt: b.trackingStartedAt,
        resetAt: b.resetAt,
        features: filteredA,
        dailyPractice: filteredDailyA,
      },
      b,
    );
  }

  const startMs = Math.min(
    Date.parse(a.trackingStartedAt),
    Date.parse(b.trackingStartedAt),
  );
  const trackingStartedAt = Number.isFinite(startMs)
    ? new Date(startMs).toISOString()
    : a.trackingStartedAt;
  const resetAt =
    resetA > 0 && resetA === resetB ? a.resetAt : undefined;

  const keys = new Set<FeatureId>([
    ...(Object.keys(a.features) as FeatureId[]),
    ...(Object.keys(b.features) as FeatureId[]),
  ]);

  const mergedFeatures: Partial<Record<FeatureId, FeatureUsageEntry>> = {};
  for (const key of keys) {
    if (!VALID_FEATURE_IDS.has(key)) continue;
    const ea = a.features[key];
    const eb = b.features[key];
    if (ea && !eb) {
      mergedFeatures[key] = ea;
    } else if (!ea && eb) {
      mergedFeatures[key] = eb;
    } else if (ea && eb) {
      const days = Array.from(
        new Set([...ea.activeDays, ...eb.activeDays]),
      )
        .sort()
        .slice(-MAX_ACTIVE_DAYS);
      const firstMs = Math.min(
        Date.parse(ea.firstUsedAt),
        Date.parse(eb.firstUsedAt),
      );
      const lastMs = Math.max(
        Date.parse(ea.lastUsedAt),
        Date.parse(eb.lastUsedAt),
      );
      mergedFeatures[key] = {
        uses: Math.max(ea.uses, eb.uses),
        totalSeconds: Math.max(ea.totalSeconds, eb.totalSeconds),
        activeDays: days,
        firstUsedAt: Number.isFinite(firstMs)
          ? new Date(firstMs).toISOString()
          : ea.firstUsedAt,
        lastUsedAt: Number.isFinite(lastMs)
          ? new Date(lastMs).toISOString()
          : ea.lastUsedAt,
      };
    }
  }

  const mergedDaily = mergeDailyPracticeMaps(a.dailyPractice, b.dailyPractice);

  return {
    schemaVersion: 1,
    trackingStartedAt,
    ...(resetAt ? { resetAt } : {}),
    features: mergedFeatures,
    dailyPractice: mergedDaily,
  };
}

export function isFeatureUsageEqual(
  a: FeatureUsageState | undefined,
  b: FeatureUsageState | undefined,
): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

export function classifyFeatureUsage(
  entry: FeatureUsageEntry | undefined,
): FeatureUsageStatus {
  if (!entry || (entry.uses === 0 && entry.totalSeconds === 0)) {
    return "unused";
  }
  if (
    entry.uses <= 2 &&
    entry.totalSeconds < 120 &&
    entry.activeDays.length <= 1
  ) {
    return "rare";
  }
  return "active";
}

export function getTrackingDaysCount(
  state: FeatureUsageState,
  nowMs: number = Date.now(),
): number {
  const startMs = Date.parse(state.trackingStartedAt);
  if (!Number.isFinite(startMs)) return 1;
  const diffDays = Math.floor((nowMs - startMs) / 86_400_000);
  return Math.max(1, diffDays + 1);
}

export interface DailyPracticePoint {
  dateKey: string;
  weekdayShort: string;
  dayLetter: string;
  dateLabel: string;
  isToday: boolean;
  total: number;
  play: number;
  train: number;
  practice: number;
}

export interface PracticeTimeSummary {
  todaySeconds: number;
  last7DaysSeconds: number;
  last30DaysSeconds: number;
  allTimeSeconds: number;
  byWorkspaceAllTime: Record<FeatureWorkspace, number>;
  byWorkspaceLast7Days: Record<FeatureWorkspace, number>;
  activeDaysCount: number;
  currentStreakDays: number;
  bestStreakDays: number;
  last14Days: DailyPracticePoint[];
  maxDailySecondsIn14Days: number;
}

const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function parseLocalDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function addLocalDays(base: Date, deltaDays: number): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  d.setDate(d.getDate() + deltaDays);
  return d;
}

/**
 * Computes deduplicated practice time totals, workspace split, streaks, and
 * 14-day daily history from `state.dailyPractice`.
 */
export function computePracticeTimeSummary(
  state: FeatureUsageState,
  now: Date = new Date(),
): PracticeTimeSummary {
  const daily = state.dailyPractice ?? {};
  const todayKey = getLocalDateKey(now);
  const cutoff7Key = getLocalDateKey(addLocalDays(now, -6));
  const cutoff30Key = getLocalDateKey(addLocalDays(now, -29));

  let todaySeconds = 0;
  let last7DaysSeconds = 0;
  let last30DaysSeconds = 0;
  let allTimeSeconds = 0;
  const byWorkspaceAllTime: Record<FeatureWorkspace, number> = {
    play: 0,
    train: 0,
    practice: 0,
  };
  const byWorkspaceLast7Days: Record<FeatureWorkspace, number> = {
    play: 0,
    train: 0,
    practice: 0,
  };

  const activeDayKeys: string[] = [];

  for (const [dateKey, bucket] of Object.entries(daily)) {
    if (!DATE_KEY_PATTERN.test(dateKey) || !bucket || bucket.total <= 0) {
      continue;
    }
    activeDayKeys.push(dateKey);
    allTimeSeconds += bucket.total;
    byWorkspaceAllTime.play += bucket.play;
    byWorkspaceAllTime.train += bucket.train;
    byWorkspaceAllTime.practice += bucket.practice;

    if (dateKey === todayKey) {
      todaySeconds += bucket.total;
    }
    if (dateKey >= cutoff7Key && dateKey <= todayKey) {
      last7DaysSeconds += bucket.total;
      byWorkspaceLast7Days.play += bucket.play;
      byWorkspaceLast7Days.train += bucket.train;
      byWorkspaceLast7Days.practice += bucket.practice;
    }
    if (dateKey >= cutoff30Key && dateKey <= todayKey) {
      last30DaysSeconds += bucket.total;
    }
  }

  activeDayKeys.sort();
  const activeSet = new Set(activeDayKeys);

  // Current streak: start from today if practiced today, otherwise yesterday so
  // an ongoing streak isn't shown as broken before the day's session.
  let currentStreakDays = 0;
  let cursor = activeSet.has(todayKey) ? now : addLocalDays(now, -1);
  while (activeSet.has(getLocalDateKey(cursor))) {
    currentStreakDays += 1;
    cursor = addLocalDays(cursor, -1);
  }

  // Best streak across recorded history
  let bestStreakDays = 0;
  let run = 0;
  let prevDate: Date | null = null;
  for (const key of activeDayKeys) {
    const dt = parseLocalDateKey(key);
    if (prevDate) {
      const expectedNext = getLocalDateKey(addLocalDays(prevDate, 1));
      run = key === expectedNext ? run + 1 : 1;
    } else {
      run = 1;
    }
    if (run > bestStreakDays) bestStreakDays = run;
    prevDate = dt;
  }

  // Last 14 calendar days (oldest -> today)
  const last14Days: DailyPracticePoint[] = [];
  let maxDailySecondsIn14Days = 0;
  for (let offset = -13; offset <= 0; offset += 1) {
    const dayDate = addLocalDays(now, offset);
    const key = getLocalDateKey(dayDate);
    const bucket = daily[key];
    const total = bucket?.total ?? 0;
    if (total > maxDailySecondsIn14Days) maxDailySecondsIn14Days = total;
    const weekdayShort = WEEKDAYS_SHORT[dayDate.getDay()] ?? "";
    last14Days.push({
      dateKey: key,
      weekdayShort,
      dayLetter: weekdayShort.slice(0, 1),
      dateLabel: `${MONTHS_SHORT[dayDate.getMonth()]} ${dayDate.getDate()}`,
      isToday: offset === 0,
      total,
      play: bucket?.play ?? 0,
      train: bucket?.train ?? 0,
      practice: bucket?.practice ?? 0,
    });
  }

  return {
    todaySeconds,
    last7DaysSeconds,
    last30DaysSeconds,
    allTimeSeconds,
    byWorkspaceAllTime,
    byWorkspaceLast7Days,
    activeDaysCount: activeDayKeys.length,
    currentStreakDays,
    bestStreakDays,
    last14Days,
    maxDailySecondsIn14Days,
  };
}

export function formatUsageDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  if (s === 0) return "0s";
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const remSec = s % 60;
  if (mins < 60) {
    return remSec > 0 ? `${mins}m ${remSec}s` : `${mins}m`;
  }
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`;
}

/** Compact duration for the header pill (e.g. "0m", "45s", "18m", "1h 12m") */
export function formatCompactHeaderTime(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  if (s === 0) return "0m";
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`;
}

export function formatRelativeLastUsed(
  iso: string | undefined,
  now: Date = new Date(),
): string {
  if (!iso) return "Never";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "Never";
  const diffMs = now.getTime() - ts;
  if (diffMs < 60_000) return "Just now";
  const todayKey = getLocalDateKey(now);
  const targetKey = getLocalDateKey(new Date(ts));
  if (targetKey === todayKey) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (targetKey === getLocalDateKey(yesterday)) return "Yesterday";
  const days = Math.max(1, Math.floor(diffMs / 86_400_000));
  return `${days}d ago`;
}

export function formatFeatureUsageReportMarkdown(
  state: FeatureUsageState,
  now: Date = new Date(),
): string {
  const daysTracked = getTrackingDaysCount(state, now.getTime());
  const startedDate = state.trackingStartedAt.slice(0, 10);
  const practiceSummary = computePracticeTimeSummary(state, now);

  const rows = FEATURE_CATALOG.map((def) => {
    const entry = state.features[def.id];
    const status = classifyFeatureUsage(entry);
    return {
      def,
      entry,
      status,
      uses: entry?.uses ?? 0,
      seconds: entry?.totalSeconds ?? 0,
      days: entry?.activeDays.length ?? 0,
      lastUsed: formatRelativeLastUsed(entry?.lastUsedAt, now),
    };
  });

  const unused = rows.filter((r) => r.status === "unused");
  const rare = rows
    .filter((r) => r.status === "rare")
    .sort((a, b) => a.seconds - b.seconds || a.uses - b.uses);
  const active = rows
    .filter((r) => r.status === "active")
    .sort((a, b) => b.seconds - a.seconds || b.uses - a.uses);

  const lines: string[] = [
    `# FretFlow Practice & Feature Usage Report`,
    `Tracking since ${startedDate} (${daysTracked} day${daysTracked === 1 ? "" : "s"}) · ${rows.length - unused.length}/${rows.length} features used · ${unused.length} unused`,
    "",
    `## Practice Time (Deduplicated)`,
    `- **Today:** ${formatUsageDuration(practiceSummary.todaySeconds)}`,
    `- **Last 7 days:** ${formatUsageDuration(practiceSummary.last7DaysSeconds)}`,
    `- **Last 30 days:** ${formatUsageDuration(practiceSummary.last30DaysSeconds)}`,
    `- **All time:** ${formatUsageDuration(practiceSummary.allTimeSeconds)} (Play ${formatUsageDuration(practiceSummary.byWorkspaceAllTime.play)} · Train ${formatUsageDuration(practiceSummary.byWorkspaceAllTime.train)} · Practice ${formatUsageDuration(practiceSummary.byWorkspaceAllTime.practice)})`,
    `- **Active days:** ${practiceSummary.activeDaysCount} · **Streak:** ${practiceSummary.currentStreakDays}d (best ${practiceSummary.bestStreakDays}d)`,
    "",
  ];

  const renderSection = (title: string, items: typeof rows) => {
    lines.push(`## ${title} (${items.length})`);
    if (items.length === 0) {
      lines.push("_None_", "");
      return;
    }
    lines.push("| Feature | Tab | Uses | Time | Days | Last Used |");
    lines.push("| --- | --- | ---: | ---: | ---: | --- |");
    for (const item of items) {
      lines.push(
        `| ${item.def.label} | ${WORKSPACE_LABELS[item.def.workspace]} | ${item.uses} | ${formatUsageDuration(item.seconds)} | ${item.days} | ${item.lastUsed} |`,
      );
    }
    lines.push("");
  };

  renderSection("Unused (Bloat Candidates)", unused);
  renderSection("Rarely Used", rare);
  renderSection("Active Features", active);

  return lines.join("\n").trim();
}
