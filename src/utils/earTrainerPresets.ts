import type { EarTrainerPreset } from "../types/earTrainer";

/**
 * "The Path" — 12 progressive curriculum levels inspired by Sonofield's
 * step-by-step functional ear training journey from 1 & 5 all the way to full chromatic.
 * Every level is immediately accessible (no paywalls, ADHD-friendly autonomy).
 */
export const PATH_PRESETS: readonly EarTrainerPreset[] = [
  {
    id: "path-1-home-fifth",
    levelNumber: 1,
    name: "Level 1 · Home & Fifth",
    subtitle: "Anchor 1 and 5 — stability vs open resonance",
    degrees: [0, 7],
    defaultMelodyLength: 3,
  },
  {
    id: "path-2-major-triad",
    levelNumber: 2,
    name: "Level 2 · Major Core",
    subtitle: "Add glowing 3 to form the sunlit major triad",
    degrees: [0, 4, 7],
    defaultMelodyLength: 3,
  },
  {
    id: "path-3-major-pentatonic",
    levelNumber: 3,
    name: "Level 3 · Major Pentatonic",
    subtitle: "Crystalline 2 & gentle 6 complete the 5-note world",
    degrees: [0, 2, 4, 7, 9],
    defaultMelodyLength: 3,
  },
  {
    id: "path-4-major-scale",
    levelNumber: 4,
    name: "Level 4 · Major Scale",
    subtitle: "All 7 diatonic major degrees including calm 4 & yearning 7",
    degrees: [0, 2, 4, 5, 7, 9, 11],
    defaultMelodyLength: 3,
  },
  {
    id: "path-5-threes-and-sixes",
    levelNumber: 5,
    name: "Level 5 · Threes & Sixes",
    subtitle: "Compare warm 3/6 directly against dark ♭3/♭6",
    degrees: [0, 3, 4, 8, 9],
    defaultMelodyLength: 4,
  },
  {
    id: "path-6-minor-core",
    levelNumber: 6,
    name: "Level 6 · Minor & Bluesy ♭7",
    subtitle: "Solemn ♭3 and cool grounded ♭7 over the tonic",
    degrees: [0, 3, 5, 7, 10],
    defaultMelodyLength: 3,
  },
  {
    id: "path-7-natural-minor",
    levelNumber: 7,
    name: "Level 7 · Natural Minor",
    subtitle: "Full Aeolian emotional spectrum including tragic ♭6",
    degrees: [0, 2, 3, 5, 7, 8, 10],
    defaultMelodyLength: 4,
  },
  {
    id: "path-8-modal-colors",
    levelNumber: 8,
    name: "Level 8 · Dorian & Mixolydian",
    subtitle: "Mix bright 3 & 6 with dark ♭3 & ♭7 in one session",
    degrees: [0, 2, 3, 4, 5, 7, 9, 10],
    defaultMelodyLength: 4,
  },
  {
    id: "path-9-lydian",
    levelNumber: 9,
    name: "Level 9 · Lydian Shimmer",
    subtitle: "Introduce the spiky, luminous ♯4 tritone",
    degrees: [0, 2, 4, 6, 7, 9, 11],
    defaultMelodyLength: 4,
  },
  {
    id: "path-10-phrygian",
    levelNumber: 10,
    name: "Level 10 · Phrygian Edge",
    subtitle: "Feel the dark, spicy pull of ♭2 pressing into home",
    degrees: [0, 1, 3, 5, 7, 8, 10],
    defaultMelodyLength: 4,
  },
  {
    id: "path-11-whole-tone",
    levelNumber: 11,
    name: "Level 11 · Whole-Tone Scale",
    subtitle: "Weightless symmetrical colors — 1, 2, 3, ♯4, ♭6, ♭7",
    degrees: [0, 2, 4, 6, 8, 10],
    defaultMelodyLength: 4,
  },
  {
    id: "path-12-chromatic",
    levelNumber: 12,
    name: "Level 12 · All 12 Chromatic",
    subtitle: "Every feeling-state on the full Sonofield Circle",
    degrees: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    defaultMelodyLength: 4,
  },
] as const;

/**
 * Metal Emotional Bucket & Drop A Scale presets for high-gain interval recognition.
 */
export const METAL_BUCKET_PRESETS: readonly EarTrainerPreset[] = [
  {
    id: "metal-power-bucket",
    name: "Metal · Power Bucket",
    subtitle: "P4, P5 & Octave — Smoke on the Water, The Trooper, Immigrant Song",
    degrees: [0, 5, 7],
    defaultMelodyLength: 3,
  },
  {
    id: "metal-evil-tension",
    name: "Metal · Evil Tension Bucket",
    subtitle: "m2, Tritone & M7 — Master of Puppets, Black Sabbath, Powerslave",
    degrees: [0, 1, 6, 11],
    defaultMelodyLength: 3,
  },
  {
    id: "metal-melody-bucket",
    name: "Metal · Melody Bucket",
    subtitle: "m3, M3, m6 & M6 — Iron Man, Wasted Years, Fade to Black",
    degrees: [0, 3, 4, 8, 9],
    defaultMelodyLength: 4,
  },
  {
    id: "metal-harmonic-minor",
    name: "Metal · Harmonic Minor",
    subtitle: "Gothic & neoclassical — dramatic ♭6 ↔ 7 pull",
    degrees: [0, 2, 3, 5, 7, 8, 11],
    defaultMelodyLength: 4,
  },
  {
    id: "metal-phrygian-dominant",
    name: "Metal · Phrygian Dominant",
    subtitle: "Exotic tech-death — razor ♭2 + Major 3rd clash",
    degrees: [0, 1, 4, 5, 7, 8, 10],
    defaultMelodyLength: 4,
  },
  {
    id: "metal-all-buckets",
    name: "Metal · All 4 Emotional Buckets",
    subtitle: "Power, Evil Tension, Melody & Connectors over Open A",
    degrees: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    defaultMelodyLength: 4,
  },
] as const;

export function getAllPresets(
  customPresets: readonly EarTrainerPreset[],
): EarTrainerPreset[] {
  return [...METAL_BUCKET_PRESETS, ...PATH_PRESETS, ...customPresets];
}

export function findPresetById(
  presetId: string,
  customPresets: readonly EarTrainerPreset[],
): EarTrainerPreset {
  return (
    METAL_BUCKET_PRESETS.find((p) => p.id === presetId) ??
    PATH_PRESETS.find((p) => p.id === presetId) ??
    customPresets.find((p) => p.id === presetId) ??
    PATH_PRESETS[2]
  );
}
