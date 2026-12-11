/**
 * Physical neck layout for the 3D "player's view" fretboard, in millimetres.
 *
 * The goal is a neck that looks like the user's own instrument from where they sit:
 * equal-tempered fret spacing for a realistic scale length, strings that fan out
 * from the nut toward the bridge, and real inlay positions.
 *
 * Neck coordinates: x runs from the nut (0) toward the body (+x), z runs across
 * the neck with the LOWEST string nearest the player (+z) and the highest string
 * furthest away (-z), y is up off the fretboard face. Left-handed mirroring is
 * applied when converting to world x.
 */

export interface NeckLayout {
  stringCount: number;
  totalFrets: number;
  leftHanded: boolean;
  /** Nut-to-bridge scale length */
  scaleLength: number;
  /** fretX[n] = distance of fret wire n from the nut; fretX[0] = 0 (the nut) */
  fretX: number[];
  /** Centre-to-centre string spacing at the nut and at the bridge */
  nutSpacing: number;
  bridgeSpacing: number;
  /** Fretboard overhang beyond the outer strings */
  edgeMargin: number;
  /** Where the fretboard ends past the last fret */
  boardEndX: number;
  /** Length of the headstock stub drawn past the nut */
  headstockLength: number;
  /** x of open-string markers (on the headstock side of the nut) */
  openNoteX: number;
}

/** String gauges in inches, thinnest first (guitar) */
const GUITAR_GAUGES = [0.01, 0.013, 0.017, 0.026, 0.036, 0.046, 0.059, 0.074, 0.09];
/** Bass gauges in inches, thinnest first */
const BASS_GAUGES = [0.045, 0.065, 0.08, 0.1, 0.13];

export function isBassStringCount(stringCount: number): boolean {
  return stringCount <= 5;
}

function scaleLengthFor(stringCount: number): number {
  if (isBassStringCount(stringCount)) return 864; // 34" bass
  if (stringCount >= 9) return 711; // 28"
  if (stringCount === 8) return 686; // 27"
  return 648; // 25.5"
}

export function createNeckLayout(
  stringCount: number,
  totalFrets: number,
  leftHanded: boolean,
): NeckLayout {
  const scaleLength = scaleLengthFor(stringCount);
  const fretX: number[] = [];
  for (let n = 0; n <= totalFrets; n += 1) {
    fretX.push(scaleLength * (1 - Math.pow(2, -n / 12)));
  }
  const bass = isBassStringCount(stringCount);
  const nutSpacing = bass ? 9.6 : stringCount >= 8 ? 6.9 : 7.2;
  const bridgeSpacing = bass ? 19 : stringCount >= 8 ? 10 : 10.5;
  const lastFretWidth = fretX[totalFrets] - fretX[totalFrets - 1];
  return {
    stringCount,
    totalFrets,
    leftHanded,
    scaleLength,
    fretX,
    nutSpacing,
    bridgeSpacing,
    edgeMargin: bass ? 4.5 : 3.6,
    boardEndX: fretX[totalFrets] + Math.max(8, lastFretWidth * 0.9),
    headstockLength: 70,
    openNoteX: -9,
  };
}

/** Centre-to-centre string spacing at neck position x */
export function stringSpacingAt(layout: NeckLayout, x: number): number {
  const t = Math.max(0, x) / layout.scaleLength;
  return layout.nutSpacing + (layout.bridgeSpacing - layout.nutSpacing) * t;
}

/** z of a string (low-to-high stringIndex, 0 = lowest) at neck position x */
export function stringZ(layout: NeckLayout, stringIndex: number, x: number): number {
  const s = stringSpacingAt(layout, x);
  return ((layout.stringCount - 1) / 2 - stringIndex) * s;
}

/** Half-width of the fretboard surface at neck position x */
export function boardHalfWidthAt(layout: NeckLayout, x: number): number {
  return (
    ((layout.stringCount - 1) / 2) * stringSpacingAt(layout, x) +
    layout.edgeMargin
  );
}

/** Width of the fret space that holds notes for `fret` (fret >= 1) */
export function fretSpaceWidth(layout: NeckLayout, fret: number): number {
  return layout.fretX[fret] - layout.fretX[fret - 1];
}

/**
 * Where a fretted note sits: just behind its fret wire, where a finger presses.
 * Fret 0 = open string, drawn on the headstock side of the nut.
 */
export function noteX(layout: NeckLayout, fret: number): number {
  if (fret <= 0) return layout.openNoteX;
  const a = layout.fretX[fret - 1];
  const b = layout.fretX[fret];
  return a + (b - a) * 0.56;
}

/** Centre of the fret space (for inlays and frames) */
export function fretCenterX(layout: NeckLayout, fret: number): number {
  if (fret <= 0) return layout.openNoteX;
  return (layout.fretX[fret - 1] + layout.fretX[fret]) / 2;
}

/** Marker diameter for a cell so neighbours never overlap */
export function markerDiameter(layout: NeckLayout, fret: number): number {
  const x = noteX(layout, fret);
  const bySpacing = stringSpacingAt(layout, Math.max(0, x)) * 0.86;
  if (fret <= 0) return bySpacing;
  return Math.min(bySpacing, fretSpaceWidth(layout, fret) * 0.78);
}

/** Convert neck x to world x (mirrors for left-handed players) */
export function worldX(layout: NeckLayout, x: number): number {
  return layout.leftHanded ? -x : x;
}

/** Convert world x back to neck x */
export function neckXFromWorld(layout: NeckLayout, wx: number): number {
  return layout.leftHanded ? -wx : wx;
}

/**
 * Maps a point on the fretboard face (neck coordinates) to the string/fret cell a
 * finger there would press. Returns null when the point is off the neck.
 */
export function hitTestNeck(
  layout: NeckLayout,
  x: number,
  z: number,
): { stringIndex: number; fret: number } | null {
  if (x < layout.openNoteX - 12 || x > layout.boardEndX + 4) return null;
  const halfW = boardHalfWidthAt(layout, x);
  if (Math.abs(z) > halfW + 3) return null;

  let fret = 0;
  if (x >= 0) {
    fret = layout.totalFrets;
    for (let n = 1; n <= layout.totalFrets; n += 1) {
      if (x < layout.fretX[n]) {
        fret = n;
        break;
      }
    }
  }

  const s = stringSpacingAt(layout, Math.max(0, x));
  const raw = (layout.stringCount - 1) / 2 - z / s;
  const stringIndex = Math.max(
    0,
    Math.min(layout.stringCount - 1, Math.round(raw)),
  );
  return { stringIndex, fret };
}

/** Visual string radius in mm (exaggerated so strings read at a distance) */
export function stringRadius(layout: NeckLayout, stringIndex: number): number {
  const fromThinnest = layout.stringCount - 1 - stringIndex;
  const gauges = isBassStringCount(layout.stringCount)
    ? BASS_GAUGES
    : GUITAR_GAUGES;
  const gaugeIn = gauges[Math.min(gauges.length - 1, fromThinnest)];
  const radiusMm = (gaugeIn * 25.4) / 2;
  return Math.max(0.2, radiusMm * 1.35);
}

/** Wound strings get a darker, textured look */
export function isWoundString(layout: NeckLayout, stringIndex: number): boolean {
  if (isBassStringCount(layout.stringCount)) return true;
  const fromThinnest = layout.stringCount - 1 - stringIndex;
  return fromThinnest >= 3;
}

/** Height of the strings above the fretboard face (action rises toward the body) */
export function stringHeight(layout: NeckLayout, x: number): number {
  const t = Math.max(0, x) / layout.scaleLength;
  return 1.75 + 1.1 * t;
}

/** Centre height of a note marker for `fret` (markers float just above the strings) */
export function markerCenterY(layout: NeckLayout, fret: number): number {
  return stringHeight(layout, noteX(layout, fret)) + 0.9 + markerDiameter(layout, fret) * 0.22;
}

/** Real-guitar inlay frets */
export const SINGLE_INLAY_FRETS_3D = [3, 5, 7, 9, 15, 17, 19, 21];
export const DOUBLE_INLAY_FRETS_3D = [12, 24];
