/**
 * Canvas-generated textures for the 3D fretboard: note markers drawn exactly like
 * the 2D board's markers (fill, ring, label), glows, fret numbers and wood grain.
 * Everything is procedural so the 3D view needs no image assets offline.
 */
import * as THREE from "three";

const MARKER_PX = 128;

let maxAnisotropy = 1;
export function setTextureAnisotropy(value: number): void {
  maxAnisotropy = Math.max(1, value);
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  return [canvas, ctx];
}

function finish(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export interface MarkerVisual {
  border: string;
  fill: string;
  text: string;
  /** Border width in 2D CSS px for a ~29px marker */
  borderWidth: number;
  shape: "round" | "square";
  label: string;
  /** Extra outer ring (2D ring-2 emphasis), or null */
  ring?: string | null;
}

const markerCache = new Map<string, THREE.CanvasTexture>();

export function getMarkerTexture(v: MarkerVisual): THREE.CanvasTexture {
  const key = `${v.shape}|${v.border}|${v.fill}|${v.text}|${v.borderWidth}|${v.label}|${v.ring ?? ""}`;
  const cached = markerCache.get(key);
  if (cached) return cached;

  const [canvas, ctx] = makeCanvas(MARKER_PX, MARKER_PX);
  const ringPx = v.ring ? 9 : 0;
  const pad = 4 + ringPx;
  const size = MARKER_PX - pad * 2;
  const bw = Math.max(5, (v.borderWidth / 29) * size * 1.15);

  const shapePath = (inset: number) => {
    const x = pad + inset;
    const w = size - inset * 2;
    if (v.shape === "square") {
      roundRectPath(ctx, x, x, w, w, Math.max(4, w * 0.24));
    } else {
      ctx.beginPath();
      ctx.arc(MARKER_PX / 2, MARKER_PX / 2, w / 2, 0, Math.PI * 2);
      ctx.closePath();
    }
  };

  if (v.ring) {
    ctx.save();
    ctx.strokeStyle = v.ring;
    ctx.lineWidth = ringPx;
    shapePath(-ringPx / 2 - 1);
    ctx.stroke();
    ctx.restore();
  }

  shapePath(bw / 2);
  ctx.fillStyle = v.fill;
  ctx.fill();
  ctx.lineWidth = bw;
  ctx.strokeStyle = v.border;
  ctx.stroke();

  if (v.label) {
    let fontPx = v.label.length <= 2 ? 54 : v.label.length === 3 ? 44 : 34;
    ctx.fillStyle = v.text;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const maxW = size - bw * 2 - 8;
    do {
      ctx.font = `700 ${fontPx}px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`;
      fontPx -= 2;
    } while (ctx.measureText(v.label).width > maxW && fontPx > 16);
    ctx.fillText(v.label, MARKER_PX / 2, MARKER_PX / 2 + 3);
  }

  const tex = finish(canvas);
  markerCache.set(key, tex);
  return tex;
}

const dotCache = new Map<string, THREE.CanvasTexture>();

/** Small solid dot (sounding out-of-scale note, mirror twin) */
export function getDotTexture(color: string): THREE.CanvasTexture {
  const cached = dotCache.get(color);
  if (cached) return cached;
  const [canvas, ctx] = makeCanvas(64, 64);
  ctx.beginPath();
  ctx.arc(32, 32, 26, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  const tex = finish(canvas);
  dotCache.set(color, tex);
  return tex;
}

let skipTexture: THREE.CanvasTexture | null = null;

/** "×" skip marker for out-of-scale inlay frets */
export function getSkipTexture(): THREE.CanvasTexture {
  if (skipTexture) return skipTexture;
  const [canvas, ctx] = makeCanvas(64, 64);
  ctx.beginPath();
  ctx.arc(32, 32, 27, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(9, 9, 11, 0.9)";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(39, 39, 42, 0.95)";
  ctx.stroke();
  ctx.fillStyle = "#71717a";
  ctx.font = "700 34px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("×", 32, 34);
  skipTexture = finish(canvas);
  return skipTexture;
}

let glowTexture: THREE.CanvasTexture | null = null;

/** Soft radial glow, tinted by material colour and blended additively */
export function getGlowTexture(): THREE.CanvasTexture {
  if (glowTexture) return glowTexture;
  const [canvas, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.55)");
  g.addColorStop(0.7, "rgba(255,255,255,0.14)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  glowTexture = finish(canvas);
  return glowTexture;
}

let shadowTexture: THREE.CanvasTexture | null = null;

/** Soft dark blob used as the ball's contact shadow */
export function getShadowTexture(): THREE.CanvasTexture {
  if (shadowTexture) return shadowTexture;
  const [canvas, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(0,0,0,0.75)");
  g.addColorStop(0.5, "rgba(0,0,0,0.35)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  shadowTexture = finish(canvas);
  return shadowTexture;
}

let ringTexture: THREE.CanvasTexture | null = null;

/** Thin bright ring for landing ripples */
export function getRippleTexture(): THREE.CanvasTexture {
  if (ringTexture) return ringTexture;
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.beginPath();
  ctx.arc(64, 64, 56, 0, Math.PI * 2);
  ctx.lineWidth = 8;
  ctx.strokeStyle = "rgba(255,255,255,1)";
  ctx.shadowColor = "rgba(255,255,255,0.9)";
  ctx.shadowBlur = 10;
  ctx.stroke();
  ringTexture = finish(canvas);
  return ringTexture;
}

const textCache = new Map<string, THREE.CanvasTexture>();

/** Fret number label (wide canvas, centred text) */
export function getFretNumberTexture(
  text: string,
  emphasised: boolean,
): THREE.CanvasTexture {
  const key = `${text}|${emphasised ? 1 : 0}`;
  const cached = textCache.get(key);
  if (cached) return cached;
  const [canvas, ctx] = makeCanvas(64, 64);
  ctx.fillStyle = emphasised ? "#e4e4e7" : "#71717a";
  ctx.font = `${emphasised ? 700 : 500} 40px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 32, 34);
  const tex = finish(canvas);
  textCache.set(key, tex);
  return tex;
}

/** Small text badge (e.g. barre label, B-string bump) */
export function getBadgeTexture(
  text: string,
  color: string,
  border: string,
): { texture: THREE.CanvasTexture; aspect: number } {
  const key = `badge|${text}|${color}|${border}`;
  const cachedTex = textCache.get(key);
  const font = "700 30px ui-sans-serif, system-ui, sans-serif";
  if (cachedTex) {
    const img = cachedTex.image as HTMLCanvasElement;
    return { texture: cachedTex, aspect: img.width / img.height };
  }
  const [measureCanvas, measureCtx] = makeCanvas(8, 8);
  void measureCanvas;
  measureCtx.font = font;
  const textW = Math.ceil(measureCtx.measureText(text).width);
  const w = textW + 36;
  const h = 48;
  const [canvas, ctx] = makeCanvas(w, h);
  roundRectPath(ctx, 2, 2, w - 4, h - 4, (h - 4) / 2);
  ctx.fillStyle = "rgba(9, 9, 11, 0.92)";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = border;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2 + 2);
  const tex = finish(canvas);
  textCache.set(key, tex);
  return { texture: tex, aspect: w / h };
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
}

let woodTexture: THREE.CanvasTexture | null = null;

/** Dark rosewood-style grain running along the neck (u = along neck) */
export function getWoodTexture(): THREE.CanvasTexture {
  if (woodTexture) return woodTexture;
  const W = 1024;
  const H = 256;
  const [canvas, ctx] = makeCanvas(W, H);
  ctx.fillStyle = "#2a1a12";
  ctx.fillRect(0, 0, W, H);
  // Long grain streaks
  for (let i = 0; i < 260; i += 1) {
    const y = hash(i + 1) * H;
    const thickness = 0.6 + hash(i + 7) * 2.4;
    const light = hash(i + 13);
    const alpha = 0.05 + hash(i + 19) * 0.16;
    ctx.strokeStyle =
      light > 0.55
        ? `rgba(120, 78, 50, ${alpha})`
        : `rgba(10, 5, 3, ${alpha + 0.08})`;
    ctx.lineWidth = thickness;
    ctx.beginPath();
    const wobble = 2 + hash(i + 23) * 6;
    const freq = 0.004 + hash(i + 29) * 0.01;
    for (let x = 0; x <= W; x += 16) {
      const yy = y + Math.sin(x * freq + i) * wobble;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  // Pores
  for (let i = 0; i < 2400; i += 1) {
    const x = hash(i * 3.1) * W;
    const y = hash(i * 7.7) * H;
    ctx.fillStyle = `rgba(0,0,0,${0.12 + hash(i * 1.3) * 0.2})`;
    ctx.fillRect(x, y, 1 + hash(i) * 3, 1);
  }
  const tex = finish(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  woodTexture = tex;
  return tex;
}

let windingTexture: THREE.CanvasTexture | null = null;

/** Fine diagonal ridges for wound strings */
export function getWindingTexture(): THREE.CanvasTexture {
  if (windingTexture) return windingTexture;
  const [canvas, ctx] = makeCanvas(64, 64);
  ctx.fillStyle = "#b8b4ac";
  ctx.fillRect(0, 0, 64, 64);
  for (let y = -64; y < 128; y += 6) {
    ctx.strokeStyle = "rgba(40, 36, 30, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(64, y + 10);
    ctx.stroke();
  }
  const tex = finish(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  windingTexture = tex;
  return tex;
}
