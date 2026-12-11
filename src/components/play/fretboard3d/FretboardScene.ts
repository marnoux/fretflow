/**
 * Imperative three.js scene for the Play tab's 3D "player's view" fretboard.
 *
 * The camera sits where a player's eyes are: above the neck, on the low-string
 * side, a little toward the body, looking up the neck toward the headstock. The
 * highest string is furthest away (top of the view) and the lowest string is
 * nearest (bottom), matching the 2D board and what you see looking down at your
 * own guitar. Fret spacing, string taper and inlays follow a real instrument.
 *
 * React owns state; this class only draws it. It renders on demand and stops its
 * animation loop whenever nothing is moving.
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type {
  FretboardDisplaySettings,
  TuningConfig,
} from "../../../types/scalePlayer";
import {
  HIGHLIGHT_COLORS,
  getCellHighlight,
  type FretCellModel,
  type FretCellRef,
  type FretboardModel,
  type FretboardTransientState,
} from "../../../utils/fretboardModel";
import {
  DOUBLE_INLAY_FRETS_3D,
  SINGLE_INLAY_FRETS_3D,
  boardHalfWidthAt,
  createNeckLayout,
  fretCenterX,
  hitTestNeck,
  isWoundString,
  markerCenterY,
  markerDiameter,
  neckXFromWorld,
  noteX,
  stringHeight,
  stringRadius,
  stringZ,
  worldX,
  type NeckLayout,
} from "./neckLayout";
import {
  getBadgeTexture,
  getDotTexture,
  getFretNumberTexture,
  getGlowTexture,
  getMarkerTexture,
  getSkipTexture,
  getWindingTexture,
  getWoodTexture,
  setTextureAnisotropy,
  type MarkerVisual,
} from "./textures";
import { BallRig } from "./BallRig";
import { timelineNow, type NoteTimeline } from "../../../utils/noteTimeline";

/** Highest device pixel ratio rendered (3x phones render at 2x) */
const MAX_PIXEL_RATIO = 2;
/** Pixel ratios stepped down through when animation runs slow */
const PIXEL_RATIO_STEPS = [1.5, 1.25, 1];
/** Frames per speed check, and the median frame time that counts as slow */
const ADAPTIVE_SAMPLE_FRAMES = 48;
const ADAPTIVE_SLOW_FRAME_MS = 26;
const ADAPTIVE_SAMPLE_MS = 1500;

/** Window of the note timeline the camera keeps in view while a run plays */
const FOLLOW_PAST_SEC = 1.6;
const FOLLOW_AHEAD_SEC = 2;
/** Furthest the camera zooms out to fit a run (keeps markers legible) */
const FOLLOW_MIN_ZOOM_WIDE = 0.62;
/** Narrow (phone) views shrink markers sooner, so zoom out less */
const FOLLOW_MIN_ZOOM_NARROW = 0.76;
/** Timeline sources the camera does not follow (taps are already in view) */
const FOLLOW_IGNORED_SOURCES = new Set(["tap"]);

const BG_COLOR = 0x070709;
const BOARD_THICKNESS = 5.5;
const NECK_DEPTH = 18;
const FOV_DEG = 34;
/** Camera yaw toward the body, so the neck recedes toward the headstock */
const YAW_DEG = 12;
/** How far markers turn up from the wood toward the camera (0 = flat, 1 = facing it) */
const MARKER_FACE_CAMERA = 0.45;

export interface SceneCallbacks {
  onTapCell: (cell: FretCellRef) => void;
  onHoverCell: (cell: FretCellRef | null) => void;
  onManualViewChange?: (isManual: boolean) => void;
}

export interface SceneViewOptions {
  /** Camera elevation above the fretboard plane, degrees (20 = grazing, 85 = top-down) */
  tiltDeg: number;
  neckLocked: boolean;
  reducedMotion: boolean;
}

interface MarkerRecord {
  cell: FretCellModel;
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  baseDiameter: number;
  /** key of the currently applied visual, to skip redundant updates */
  appliedKey: string;
  stringY: number;
}

interface GlowRecord {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  phase: number;
}

/** Splits "rgba(r, g, b, a)" / "#rrggbb" into a THREE colour plus alpha */
export function parseCssColor(css: string): { color: THREE.Color; alpha: number } {
  const m = css.match(/rgba?\(([^)]+)\)/i);
  if (m) {
    const parts = m[1].split(",").map((p) => parseFloat(p.trim()));
    const color = new THREE.Color(
      (parts[0] ?? 0) / 255,
      (parts[1] ?? 0) / 255,
      (parts[2] ?? 0) / 255,
    );
    color.convertSRGBToLinear();
    return { color, alpha: parts.length > 3 ? parts[3] : 1 };
  }
  return { color: new THREE.Color(css), alpha: 1 };
}

function cssRgba(css: string): [number, number, number, number] {
  const m = css.match(/rgba?\(([^)]+)\)/i);
  if (m) {
    const p = m[1].split(",").map((v) => parseFloat(v.trim()));
    return [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0, p.length > 3 ? p[3] : 1];
  }
  const c = new THREE.Color(css);
  return [c.r * 255, c.g * 255, c.b * 255, 1];
}

/**
 * Marker fills that read on dark wood: the 2D board's near-black fills become a
 * dark tint of the note colour, and translucent fills are made solid.
 */
export function solidFillOnWood(fill: string, border: string): string {
  const [r, g, b, a] = cssRgba(fill);
  const base = [16, 15, 18];
  if (a >= 0.99 && r + g + b < 60) {
    const [br, bg, bb, ba] = cssRgba(border);
    const w = ba < 0.01 ? 0 : 0.3;
    return `rgb(${Math.round(base[0] + (br - base[0]) * w)}, ${Math.round(base[1] + (bg - base[1]) * w)}, ${Math.round(base[2] + (bb - base[2]) * w)})`;
  }
  const w = Math.min(1, a * 1.5);
  return `rgb(${Math.round(base[0] + (r - base[0]) * w)}, ${Math.round(base[1] + (g - base[1]) * w)}, ${Math.round(base[2] + (b - base[2]) * w)})`;
}

/** Tapered slab (trapezoid prism) along x, top face at yTop */
function taperedSlab(
  x0: number,
  x1: number,
  halfW0: number,
  halfW1: number,
  yTop: number,
  yBottom: number,
  uvScale: number,
): THREE.BufferGeometry {
  const v = [
    [x0, yTop, -halfW0],
    [x1, yTop, -halfW1],
    [x1, yTop, halfW1],
    [x0, yTop, halfW0],
    [x0, yBottom, -halfW0],
    [x1, yBottom, -halfW1],
    [x1, yBottom, halfW1],
    [x0, yBottom, halfW0],
  ];
  // faces: [a,b,c,d] quads, counter-clockwise seen from outside
  const quads = [
    [3, 2, 1, 0], // top
    [4, 5, 6, 7], // bottom
    [7, 6, 2, 3], // near (+z)
    [0, 1, 5, 4], // far (-z)
    [4, 7, 3, 0], // nut end
    [1, 2, 6, 5], // body end
  ];
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  quads.forEach((q, fi) => {
    const base = positions.length / 3;
    q.forEach((vi) => {
      const [x, y, z] = v[vi];
      positions.push(x, y, z);
      if (fi === 0 || fi === 1) {
        uvs.push(x / uvScale, z / 60 + 0.5);
      } else {
        uvs.push(x / uvScale, y / 30);
      }
    });
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function disposeObject(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else if (mat) mat.dispose();
  });
}

export class FretboardScene {
  private readonly container: HTMLElement;
  private readonly callbacks: SceneCallbacks;
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV_DEG, 1, 1, 4000);
  private readonly neckGroup = new THREE.Group();
  private readonly markerGroup = new THREE.Group();
  private readonly fxGroup = new THREE.Group();
  private readonly resizeObserver: ResizeObserver;
  private readonly envTarget: THREE.WebGLRenderTarget;
  private readonly ball: BallRig;
  private readonly timeline: NoteTimeline;

  private layout: NeckLayout | null = null;
  private layoutKey = "";
  private model: FretboardModel | null = null;
  private tuning: TuningConfig | null = null;
  private transient: FretboardTransientState | null = null;
  private markers: MarkerRecord[] = [];
  private glows: GlowRecord[] = [];
  private hoverKey = "";
  private markerRotX = -Math.PI / 2;

  private view: SceneViewOptions = {
    tiltDeg: 48,
    neckLocked: false,
    reducedMotion: false,
  };
  private width = 1;
  private height = 1;

  // Camera state (current values ease toward desired values)
  private camTargetX = 0;
  private camDist = 300;
  private camTilt = 48;
  private desiredTargetX = 0;
  private desiredZoom = 1;
  private zoom = 1;
  private focusFret = 5;
  private manualView = false;
  private hasPlacedCamera = false;
  /** True while the camera is framing a playing run (see updateFollow) */
  private following = false;
  /** Keyboard focus ring (the note buttons behind the canvas are invisible) */
  private readonly focusRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private focusCell: FretCellRef | null = null;

  // Pointer interaction
  private pointers = new Map<number, { x: number; y: number }>();
  private dragStart: { x: number; y: number; t: number; targetX: number } | null = null;
  private dragMoved = false;
  private pinchStartDist = 0;
  private pinchStartZoom = 1;

  private raf = 0;
  private lastFrameMs = 0;
  private needsRender = true;
  private disposed = false;
  /** False while the board is scrolled out of view: nothing renders */
  private inView = true;
  private readonly intersectionObserver: IntersectionObserver | null;
  private shadersWarmed = false;

  // Adaptive resolution: drop the pixel ratio a step when animation runs slow
  private pixelRatio = 1;
  private readonly frameSamples: number[] = [];
  private frameSampleMs = 0;
  private animatingLastFrame = false;

  constructor(
    container: HTMLElement,
    callbacks: SceneCallbacks,
    timeline: NoteTimeline,
  ) {
    this.container = container;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "default",
    });
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setClearColor(BG_COLOR, 1);
    setTextureAnisotropy(this.renderer.capabilities.getMaxAnisotropy());

    const canvas = this.renderer.domElement;
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.touchAction = "pan-y";
    canvas.setAttribute("aria-hidden", "true");
    container.appendChild(canvas);

    this.scene.background = new THREE.Color(BG_COLOR);
    this.scene.fog = new THREE.Fog(BG_COLOR, 400, 1400);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xfff4e6, 0x1a1410, 0.9);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(120, 420, 260);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9db4ff, 0.35);
    rim.position.set(-300, 120, -200);
    this.scene.add(rim);

    this.scene.add(this.neckGroup, this.markerGroup, this.fxGroup);

    this.timeline = timeline;
    this.ball = new BallRig(timeline, () => this.invalidate());
    this.scene.add(this.ball.group);

    this.focusRing = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 0.74, 48),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.focusRing.renderOrder = 3;
    this.focusRing.visible = false;
    this.scene.add(this.focusRing);

    this.intersectionObserver =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver((entries) => {
            const entry = entries[entries.length - 1];
            if (!entry) return;
            this.inView = entry.isIntersecting;
            if (this.inView) this.invalidate();
          })
        : null;
    this.intersectionObserver?.observe(container);
    canvas.addEventListener("webglcontextlost", this.onContextLost);
    canvas.addEventListener("webglcontextrestored", this.onContextRestored);

    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerCancel);
    canvas.addEventListener("pointerleave", this.onPointerLeave);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    document.addEventListener("visibilitychange", this.onVisibility);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  // ---------------------------------------------------------------- Public API

  setBoard(
    model: FretboardModel,
    tuning: TuningConfig,
    display: FretboardDisplaySettings,
  ): void {
    const prevFocus = this.focusFret;
    this.model = model;
    this.tuning = tuning;

    const key = [
      tuning.stringCount,
      model.totalFrets,
      display.leftHanded ? "L" : "R",
      display.showNeckInlays ? 1 : 0,
      display.showFretPositionDots ? 1 : 0,
      model.focusOverlay,
      model.strings.map((s) => `${s.isLinkedString ? 1 : 0}${s.isDimmedByIsland ? 1 : 0}`).join(""),
    ].join("|");

    if (key !== this.layoutKey || !this.layout) {
      const layoutChanged =
        !this.layout ||
        this.layout.stringCount !== tuning.stringCount ||
        this.layout.totalFrets !== model.totalFrets ||
        this.layout.leftHanded !== display.leftHanded;
      this.layout = createNeckLayout(
        tuning.stringCount,
        model.totalFrets,
        display.leftHanded,
      );
      this.layoutKey = key;
      this.buildNeck(display);
      if (layoutChanged) {
        this.hasPlacedCamera = false;
      }
    }

    this.buildMarkers();
    this.buildOverlays();
    this.ball.setLayout(this.layout);
    this.placeFocusRing();
    this.warmShaders();

    this.focusFret = model.focusFret;
    if (!this.hasPlacedCamera) {
      this.recenter(true);
      this.hasPlacedCamera = true;
    } else if (prevFocus !== this.focusFret && !this.view.neckLocked) {
      this.recenter(false);
    }
    this.applyTransient();
    this.invalidate();
  }

  setTransient(transient: FretboardTransientState): void {
    this.transient = transient;
    this.applyTransient();
    this.invalidate();
  }

  setView(view: SceneViewOptions): void {
    const wasLocked = this.view.neckLocked;
    this.view = view;
    this.ball.setReducedMotion(view.reducedMotion);
    if (wasLocked && !view.neckLocked && !this.manualView) {
      this.recenter(false);
    }
    this.invalidate();
  }

  /** Snap or ease the camera back to the active position */
  recenter(immediate: boolean): void {
    if (!this.layout) return;
    this.desiredTargetX = worldX(this.layout, fretCenterX(this.layout, this.focusFret));
    this.desiredZoom = 1;
    this.setManual(false);
    if (immediate || this.view.reducedMotion) {
      this.camTargetX = this.desiredTargetX;
      this.zoom = 1;
      this.camTilt = this.view.tiltDeg;
    }
    this.invalidate();
  }

  /**
   * Show keyboard focus on a note (null hides it) and bring it into view if
   * it is off screen.
   */
  setFocusCell(cell: FretCellRef | null): void {
    this.focusCell = cell;
    this.placeFocusRing();
    const layout = this.layout;
    if (cell && layout) {
      const x = noteX(layout, cell.fret);
      const half = this.visibleHalfSpan(this.desiredZoom) * 0.85;
      const current = neckXFromWorld(layout, this.desiredTargetX);
      if (x < current - half || x > current + half) {
        const centre = THREE.MathUtils.clamp(current, x - half, x + half);
        this.desiredTargetX = worldX(layout, centre);
      }
    }
    this.invalidate();
  }

  private placeFocusRing(): void {
    const layout = this.layout;
    const cell = this.focusCell;
    const rec =
      cell &&
      this.markers.find(
        (m) => m.cell.stringIndex === cell.stringIndex && m.cell.fret === cell.fret,
      );
    if (!layout || !cell || !rec) {
      this.focusRing.visible = false;
      return;
    }
    const d = rec.baseDiameter * 1.18;
    this.focusRing.position.copy(rec.mesh.position);
    this.focusRing.position.y += 0.05;
    this.focusRing.rotation.x = this.markerRotX;
    this.focusRing.scale.set(d, d, 1);
    this.focusRing.visible = true;
  }

  /** Half the neck length (mm) visible around the camera target */
  private visibleHalfSpan(zoom: number): number {
    const aspect = this.width / Math.max(1, this.height);
    const vfov = THREE.MathUtils.degToRad(FOV_DEG);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    // 0.8: margin for perspective and the overlay buttons
    return (this.baseDistance() * Math.tan(hfov / 2) * 0.8) / zoom;
  }

  zoomBy(factor: number): void {
    this.desiredZoom = THREE.MathUtils.clamp(this.desiredZoom * factor, 0.45, 2.6);
    this.setManual(true);
    this.invalidate();
  }

  dispose(): void {
    this.disposed = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointerdown", this.onPointerDown);
    canvas.removeEventListener("pointermove", this.onPointerMove);
    canvas.removeEventListener("pointerup", this.onPointerUp);
    canvas.removeEventListener("pointercancel", this.onPointerCancel);
    canvas.removeEventListener("pointerleave", this.onPointerLeave);
    canvas.removeEventListener("wheel", this.onWheel);
    canvas.removeEventListener("webglcontextlost", this.onContextLost);
    canvas.removeEventListener("webglcontextrestored", this.onContextRestored);
    this.intersectionObserver?.disconnect();
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.ball.dispose();
    this.focusRing.geometry.dispose();
    this.focusRing.material.dispose();
    disposeObject(this.neckGroup);
    disposeObject(this.markerGroup);
    disposeObject(this.fxGroup);
    this.envTarget.dispose();
    this.renderer.dispose();
    canvas.remove();
  }

  /** Request a frame; starts the loop if it was idle */
  invalidate(): void {
    this.needsRender = true;
    if (!this.raf && !this.disposed && !document.hidden && this.inView) {
      this.lastFrameMs = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    }
  }

  // ---------------------------------------------------------------- Build

  private buildNeck(display: FretboardDisplaySettings): void {
    const layout = this.layout;
    const model = this.model;
    if (!layout || !model) return;
    disposeObject(this.neckGroup);
    this.neckGroup.clear();
    const lh = layout.leftHanded;
    const sx = (x: number) => worldX(layout, x);

    // Fretboard (wood) + neck below + headstock stub
    const endX = layout.boardEndX;
    const hw0 = boardHalfWidthAt(layout, 0);
    const hw1 = boardHalfWidthAt(layout, endX);
    const wood = getWoodTexture();
    const boardMat = new THREE.MeshStandardMaterial({
      map: wood,
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.0,
    });
    const board = new THREE.Mesh(
      taperedSlab(0, endX, hw0, hw1, 0, -BOARD_THICKNESS, 260),
      boardMat,
    );
    const neck = new THREE.Mesh(
      taperedSlab(-2, endX + 40, hw0 + 0.4, hw1 + 0.6, -BOARD_THICKNESS, -BOARD_THICKNESS - NECK_DEPTH, 300),
      new THREE.MeshStandardMaterial({ color: 0x2b1d14, roughness: 0.6, metalness: 0 }),
    );
    const headstock = new THREE.Mesh(
      taperedSlab(
        -layout.headstockLength,
        -3,
        hw0 + 9,
        hw0 + 1,
        -0.8,
        -BOARD_THICKNESS - 8,
        200,
      ),
      new THREE.MeshStandardMaterial({ color: 0x0d0a08, roughness: 0.8, metalness: 0, envMapIntensity: 0.2 }),
    );
    for (const m of [board, neck, headstock]) {
      if (lh) m.scale.x = -1;
      this.neckGroup.add(m);
    }

    // Nut (bone)
    const nutGeom = new THREE.BoxGeometry(3.2, 3.2, hw0 * 2 + 0.6);
    const nut = new THREE.Mesh(
      nutGeom,
      new THREE.MeshStandardMaterial({ color: 0xeae3cf, roughness: 0.45 }),
    );
    nut.position.set(sx(-1.6), 0.0, 0);
    this.neckGroup.add(nut);

    // Fret wires (nickel crowns)
    const fretMat = new THREE.MeshStandardMaterial({
      color: 0xd8d8dc,
      metalness: 1,
      roughness: 0.22,
    });
    for (let n = 1; n <= layout.totalFrets; n += 1) {
      const x = layout.fretX[n];
      const hw = boardHalfWidthAt(layout, x);
      const geom = new THREE.CylinderGeometry(1.05, 1.05, hw * 2, 12, 1);
      const fret = new THREE.Mesh(geom, fretMat);
      fret.rotation.x = Math.PI / 2;
      fret.position.set(sx(x), 0.15, 0);
      this.neckGroup.add(fret);
    }

    // Inlays (pearl) + Inlay Dots overlay tint
    const inlayHighlight = model.focusOverlay === "inlays";
    if (display.showNeckInlays) {
      const pearl = new THREE.MeshStandardMaterial({
        color: inlayHighlight ? 0x6ee7b7 : 0x9c978d,
        emissive: inlayHighlight ? 0x10b981 : 0x000000,
        emissiveIntensity: inlayHighlight ? 0.6 : 0,
        roughness: 0.3,
        metalness: 0.15,
      });
      const dotGeom = new THREE.CircleGeometry(2.7, 28);
      const addDot = (fret: number, z: number) => {
        if (fret > layout.totalFrets) return;
        const dot = new THREE.Mesh(dotGeom, pearl);
        dot.rotation.x = -Math.PI / 2;
        dot.position.set(sx(fretCenterX(layout, fret)), 0.03, z);
        this.neckGroup.add(dot);
      };
      SINGLE_INLAY_FRETS_3D.forEach((f) => addDot(f, 0));
      DOUBLE_INLAY_FRETS_3D.forEach((f) => {
        if (f > layout.totalFrets) return;
        const hw = boardHalfWidthAt(layout, fretCenterX(layout, f));
        addDot(f, hw * 0.42);
        addDot(f, -hw * 0.42);
      });
    }
    if (inlayHighlight) {
      const tintMat = new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
      });
      [...SINGLE_INLAY_FRETS_3D, ...DOUBLE_INLAY_FRETS_3D].forEach((f) => {
        if (f > layout.totalFrets) return;
        const x0 = layout.fretX[f - 1];
        const x1 = layout.fretX[f];
        const hw = boardHalfWidthAt(layout, (x0 + x1) / 2);
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 - 2, hw * 2), tintMat);
        plane.rotation.x = -Math.PI / 2;
        plane.position.set(sx((x0 + x1) / 2), 0.05, 0);
        this.neckGroup.add(plane);
      });
    }

    // Side dots on the near (low-string) edge — the ones you actually see while playing
    if (display.showFretPositionDots) {
      const sideMat = new THREE.MeshStandardMaterial({
        color: 0xf4f1ea,
        emissive: 0x3a3833,
        roughness: 0.35,
      });
      const sideGeom = new THREE.CircleGeometry(1.25, 18);
      const addSide = (fret: number, offset: number) => {
        if (fret > layout.totalFrets) return;
        const x = fretCenterX(layout, fret) + offset;
        const d = new THREE.Mesh(sideGeom, sideMat);
        d.position.set(sx(x), -BOARD_THICKNESS / 2, boardHalfWidthAt(layout, x) + 0.05);
        this.neckGroup.add(d);
      };
      SINGLE_INLAY_FRETS_3D.forEach((f) => addSide(f, 0));
      DOUBLE_INLAY_FRETS_3D.forEach((f) => {
        const w = layout.fretX[f] - layout.fretX[f - 1];
        addSide(f, -w * 0.18);
        addSide(f, w * 0.18);
      });
    }

    // Fret numbers floating just past the near edge
    const numberGeom = new THREE.PlaneGeometry(1, 1);
    for (let n = 1; n <= layout.totalFrets; n += 1) {
      const emph =
        SINGLE_INLAY_FRETS_3D.includes(n) || DOUBLE_INLAY_FRETS_3D.includes(n);
      const mat = new THREE.MeshBasicMaterial({
        map: getFretNumberTexture(String(n), emph),
        transparent: true,
        depthWrite: false,
        fog: false,
      });
      const label = new THREE.Mesh(numberGeom, mat);
      const x = fretCenterX(layout, n);
      const size = Math.min(9, Math.max(6, (layout.fretX[n] - layout.fretX[n - 1]) * 0.55));
      label.scale.set(size, size, 1);
      label.rotation.x = -Math.PI / 2;
      label.position.set(sx(x), -1, boardHalfWidthAt(layout, x) + 7.5);
      this.neckGroup.add(label);
    }

    // Strings (tapered fan from nut to bridge)
    const plainMat = new THREE.MeshStandardMaterial({
      color: 0xc8c8ce,
      metalness: 1,
      roughness: 0.3,
    });
    const wound = getWindingTexture();
    const stringStartX = -layout.headstockLength + 14;
    const stringEndX = endX + 60;
    model.strings.forEach((str) => {
      const r = stringRadius(layout, str.stringIndex);
      const woundStr = isWoundString(layout, str.stringIndex);
      let mat: THREE.MeshStandardMaterial;
      if (str.isLinkedString) {
        mat = new THREE.MeshStandardMaterial({
          color: 0xfbbf24,
          emissive: 0x92400e,
          emissiveIntensity: 0.5,
          metalness: 0.8,
          roughness: 0.3,
        });
      } else if (woundStr) {
        const tex = wound.clone();
        tex.needsUpdate = true;
        tex.repeat.set(1, 140);
        mat = new THREE.MeshStandardMaterial({
          color: 0xc9c4bb,
          map: tex,
          metalness: 0.85,
          roughness: 0.38,
        });
      } else {
        mat = plainMat;
      }
      if (str.isDimmedByIsland) {
        mat = mat.clone();
        mat.transparent = true;
        mat.opacity = 0.25;
      }
      const seg = (xa: number, xb: number) => {
        const a = new THREE.Vector3(sx(xa), stringHeight(layout, xa), stringZ(layout, str.stringIndex, xa));
        const b = new THREE.Vector3(sx(xb), stringHeight(layout, xb), stringZ(layout, str.stringIndex, xb));
        const len = a.distanceTo(b);
        const geom = new THREE.CylinderGeometry(r, r, len, 10, 1, true);
        const mesh = new THREE.Mesh(geom, mat);
        mesh.position.copy(a).add(b).multiplyScalar(0.5);
        mesh.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          b.clone().sub(a).normalize(),
        );
        this.neckGroup.add(mesh);
      };
      seg(stringStartX, 0);
      seg(0, stringEndX);
    });
  }

  private buildMarkers(): void {
    const layout = this.layout;
    const model = this.model;
    if (!layout || !model) return;
    disposeObject(this.markerGroup);
    this.markerGroup.clear();
    this.markers = [];
    this.hoverKey = "";

    const plane = new THREE.PlaneGeometry(1, 1);
    for (const row of model.cells) {
      for (const cell of row) {
        const d = markerDiameter(layout, cell.fret);
        const x = noteX(layout, cell.fret);
        const stringY = stringHeight(layout, x);
        const mat = new THREE.MeshBasicMaterial({
          transparent: true,
          depthWrite: false,
          toneMapped: false,
        });
        const mesh = new THREE.Mesh(plane, mat);
        mesh.rotation.x = this.markerRotX;
        mesh.position.set(
          worldX(layout, x),
          markerCenterY(layout, cell.fret),
          stringZ(layout, cell.stringIndex, Math.max(0, x)),
        );
        mesh.scale.set(d, d, 1);
        mesh.renderOrder = 2;
        mesh.visible = false;
        this.markerGroup.add(mesh);
        this.markers.push({ cell, mesh, baseDiameter: d, appliedKey: "", stringY });
      }
    }
  }

  /** Static overlay geometry: barre frame, island frame, B-string bump, octave paths */
  private buildOverlays(): void {
    const layout = this.layout;
    const model = this.model;
    if (!layout || !model) return;
    disposeObject(this.fxGroup);
    this.fxGroup.clear();
    this.glows = [];
    const sx = (x: number) => worldX(layout, x);
    const lineY = stringHeight(layout, 0) + 0.6;

    const frame = (
      fromFret: number,
      toFret: number,
      lowString: number,
      highString: number,
      color: string,
      fillAlpha: number,
    ) => {
      const x0 = fromFret <= 0 ? layout.openNoteX - 6 : layout.fretX[fromFret - 1] + 1;
      const x1 = layout.fretX[Math.min(layout.totalFrets, toFret)] - 1;
      const xm = (x0 + x1) / 2;
      const s = stringZ(layout, 0, xm) - stringZ(layout, 1, xm);
      const zLow = stringZ(layout, lowString, xm) + s * 0.48;
      const zHigh = stringZ(layout, highString, xm) - s * 0.48;
      const { color: c } = parseCssColor(color);
      const fill = new THREE.Mesh(
        new THREE.PlaneGeometry(Math.abs(x1 - x0), Math.abs(zLow - zHigh)),
        new THREE.MeshBasicMaterial({
          color: c,
          transparent: true,
          opacity: fillAlpha,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      fill.rotation.x = -Math.PI / 2;
      fill.position.set(sx(xm), 0.12, (zLow + zHigh) / 2);
      this.fxGroup.add(fill);
      const pts = [
        new THREE.Vector3(sx(x0), lineY, zLow),
        new THREE.Vector3(sx(x1), lineY, zLow),
        new THREE.Vector3(sx(x1), lineY, zHigh),
        new THREE.Vector3(sx(x0), lineY, zHigh),
        new THREE.Vector3(sx(x0), lineY, zLow),
      ];
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.9, toneMapped: false }),
      );
      this.fxGroup.add(line);
      return { xm, zHigh };
    };

    const badge = (
      text: string,
      color: string,
      border: string,
      x: number,
      z: number,
      h = 5.2,
    ) => {
      const { texture, aspect } = getBadgeTexture(text, color, border);
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(h * aspect, h),
        new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(sx(x), lineY + 1.2, z);
      mesh.renderOrder = 4;
      this.fxGroup.add(mesh);
    };

    // 1-finger Drop A barre frame (strings 7-6-5 = indices 0..2)
    if (model.dropBarreFret !== null && model.dropBarreFret >= 1) {
      const f = model.dropBarreFret;
      const { xm, zHigh } = frame(f, f, 0, 2, "#f59e0b", 0.16);
      badge(
        `1-Finger Barre · ${model.chordSymbol} (Fr ${f})`,
        "#fde68a",
        "rgba(251,191,36,0.7)",
        xm,
        zHigh - 4,
      );
    }

    // 1-, 2-, or 3-String Island frame
    if (model.island) {
      const { startFret, endFret, lowerStringIdx, stringSpan } = model.island;
      frame(
        Math.max(1, startFret),
        Math.min(layout.totalFrets, endFret),
        lowerStringIdx,
        lowerStringIdx + stringSpan - 1,
        "#2dd4bf",
        0.08,
      );
    }

    // 3NPS B-string bump divider
    if (model.chunkedPosition) {
      for (const lowerIdx of model.chunkedPosition.bBumpLowerStringIndices) {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 24; i += 1) {
          const x = layout.openNoteX + ((layout.boardEndX - layout.openNoteX) * i) / 24;
          const xc = Math.max(0, x);
          const z = (stringZ(layout, lowerIdx, xc) + stringZ(layout, lowerIdx + 1, xc)) / 2;
          pts.push(new THREE.Vector3(sx(x), lineY, z));
        }
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineDashedMaterial({ color: 0xfb7185, dashSize: 3, gapSize: 2, toneMapped: false }),
        );
        line.computeLineDistances();
        this.fxGroup.add(line);
        const anchor = Math.max(1, Math.min(layout.totalFrets - 2, model.chunkAnchorFret + 1));
        const ax = fretCenterX(layout, anchor);
        const az = (stringZ(layout, lowerIdx, ax) + stringZ(layout, lowerIdx + 1, ax)) / 2;
        badge("B-String Bump (+1 fret)", "#fecdd3", "rgba(251,113,133,0.6)", ax, az);
      }
    }

    // Root & octave pathfinder connectors
    if (model.octaveSegments) {
      for (const seg of model.octaveSegments) {
        if (seg.fromFret === 0 && seg.toFret === 0) continue;
        const xa = noteX(layout, seg.fromFret);
        const xb = noteX(layout, seg.toFret);
        const a = new THREE.Vector3(sx(xa), lineY + 0.2, stringZ(layout, seg.fromStringIdx, Math.max(0, xa)));
        const b = new THREE.Vector3(sx(xb), lineY + 0.2, stringZ(layout, seg.toStringIdx, Math.max(0, xb)));
        const color =
          seg.kind === "drop-mirror" ? 0xfbbf24 : seg.kind === "b-bump" ? 0x38bdf8 : 0x34d399;
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([a, b]),
          new THREE.LineDashedMaterial({ color, dashSize: 2.4, gapSize: 1.6, toneMapped: false }),
        );
        line.computeLineDistances();
        this.fxGroup.add(line);
        // Interval label at the middle of the connector (as on the 2D board)
        if (seg.shortLabel) {
          const css = `#${color.toString(16).padStart(6, "0")}`;
          badge(seg.shortLabel, css, `${css}99`, (xa + xb) / 2, (a.z + b.z) / 2, 4.4);
        }
      }
    }

    // Glow pool for transient highlights
    const glowGeom = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 6; i += 1) {
      const mesh = new THREE.Mesh(
        glowGeom,
        new THREE.MeshBasicMaterial({
          map: getGlowTexture(),
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 1;
      this.fxGroup.add(mesh);
      this.glows.push({ mesh, phase: 0 });
    }
  }

  // ---------------------------------------------------------------- Highlights

  private applyTransient(): void {
    const model = this.model;
    const tuning = this.tuning;
    if (!model || !tuning || this.markers.length === 0) return;
    const transient: FretboardTransientState = this.transient ?? {
      hearingMidi: null,
      hearingCell: null,
      flashedMidi: null,
      activeRiffHighlight: null,
      hoveredCell: null,
    };

    let glowIdx = 0;
    const hovered = transient.hoveredCell;

    for (const rec of this.markers) {
      const { cell, mesh } = rec;
      const hl = getCellHighlight(model, tuning, cell, transient);
      const isHovered =
        hovered !== null &&
        hovered.stringIndex === cell.stringIndex &&
        hovered.fret === cell.fret;

      let visual: MarkerVisual | null = null;
      let dot: string | null = null;
      let skip = false;
      let opacity = 1;
      let scale = 1;
      let glowColor: string | null = null;

      const label = cell.fret === 0 ? cell.label : String(cell.fret);
      if (hl.isRiffLead || hl.isRiffHarmony) {
        const c = hl.isRiffLead ? HIGHLIGHT_COLORS.riffLead : HIGHLIGHT_COLORS.riffHarmony;
        visual = {
          border: c.border,
          fill: solidFillOnWood(c.fill, c.border),
          text: "#ffffff",
          borderWidth: 2.5,
          shape: cell.shape,
          label,
          ring: hl.isRiffLead ? "#67e8f9" : "#f0abfc",
        };
        scale = 1.14;
        glowColor = c.border;
      } else if (cell.style) {
        if (hl.isGlowing) {
          visual = {
            border: HIGHLIGHT_COLORS.glow.border,
            fill: solidFillOnWood("rgba(255, 255, 255, 0.3)", "#ffffff"),
            text: "#ffffff",
            borderWidth: 2.5,
            shape: cell.shape,
            label: cell.label,
            ring: "rgba(255,255,255,0.85)",
          };
          scale = 1.14;
          glowColor = "#ffffff";
        } else if (hl.mirrorGlow && cell.fret > 0) {
          visual = {
            border: HIGHLIGHT_COLORS.mirror.border,
            fill: solidFillOnWood(HIGHLIGHT_COLORS.mirror.fill, HIGHLIGHT_COLORS.mirror.border),
            text: HIGHLIGHT_COLORS.mirror.text,
            borderWidth: 2.5,
            shape: cell.shape,
            label: cell.label,
            ring: "rgba(251,191,36,0.8)",
          };
          scale = 1.1;
          glowColor = "#fbbf24";
        } else {
          const st = cell.style;
          visual = {
            border: st.borderColor,
            fill: solidFillOnWood(st.backgroundColor, st.borderColor),
            text: st.textColor,
            borderWidth: st.borderWidth,
            shape: cell.shape,
            label: cell.label,
            ring: cell.isDropBarreCell
              ? "rgba(251,191,36,0.8)"
              : cell.colorTarget
                ? "rgba(251,113,133,0.7)"
                : hl.mirrorGlow
                  ? "#fbbf24"
                  : null,
          };
          opacity = st.opacity;
        }
      } else if (cell.isDropBarreCell) {
        visual = {
          border: HIGHLIGHT_COLORS.barre.border,
          fill: solidFillOnWood(HIGHLIGHT_COLORS.barre.fill, HIGHLIGHT_COLORS.barre.border),
          text: "#ffffff",
          borderWidth: 2.5,
          shape: "square",
          label: String(cell.fret),
          ring: "rgba(251,191,36,0.7)",
        };
      } else if (hl.isExactGlowing) {
        dot = "#ffffff";
        glowColor = "#ffffff";
      } else if (hl.mirrorGlow) {
        dot = "#fbbf24";
      } else if (cell.showInlaySkip) {
        skip = true;
      } else if (cell.fret === 0) {
        // Out-of-scale open string: faint note name like the 2D nut column
        visual = {
          border: "rgba(0,0,0,0)",
          fill: "rgba(9,9,11,0.55)",
          text: "#71717a",
          borderWidth: 0,
          shape: "round",
          label: cell.label,
        };
      }

      if (isHovered && (visual || dot)) scale *= 1.1;

      const key = visual
        ? `v|${visual.shape}|${visual.border}|${visual.fill}|${visual.text}|${visual.borderWidth}|${visual.label}|${visual.ring ?? ""}|${opacity}|${scale}`
        : dot
          ? `d|${dot}|${scale}`
          : skip
            ? "s"
            : "none";

      if (key !== rec.appliedKey) {
        rec.appliedKey = key;
        const mat = mesh.material;
        if (visual) {
          mat.map = getMarkerTexture(visual);
          mat.opacity = opacity;
          mesh.visible = true;
          const d = rec.baseDiameter * scale * (visual.ring ? 1.16 : 1);
          mesh.scale.set(d, d, 1);
        } else if (dot) {
          mat.map = getDotTexture(dot);
          mat.opacity = 1;
          mesh.visible = true;
          const d = rec.baseDiameter * 0.42 * scale;
          mesh.scale.set(d, d, 1);
        } else if (skip) {
          mat.map = getSkipTexture();
          mat.opacity = 1;
          mesh.visible = true;
          const d = rec.baseDiameter * 0.62;
          mesh.scale.set(d, d, 1);
        } else {
          mesh.visible = false;
        }
        mat.needsUpdate = true;
      }

      if (glowColor && glowIdx < this.glows.length) {
        const g = this.glows[glowIdx];
        glowIdx += 1;
        g.mesh.visible = true;
        g.mesh.position.set(mesh.position.x, rec.stringY + 0.5, mesh.position.z);
        const gd = rec.baseDiameter * 2.6;
        g.mesh.scale.set(gd, gd, 1);
        const { color } = parseCssColor(glowColor);
        g.mesh.material.color.copy(color);
        g.mesh.material.opacity = 0.75;
      }
    }
    for (let i = glowIdx; i < this.glows.length; i += 1) {
      this.glows[i].mesh.visible = false;
    }
  }

  // ---------------------------------------------------------------- Camera

  private setManual(manual: boolean): void {
    if (this.manualView !== manual) {
      this.manualView = manual;
      this.callbacks.onManualViewChange?.(manual);
    }
  }

  private baseDistance(): number {
    const layout = this.layout;
    const aspect = this.width / Math.max(1, this.height);
    const vfov = THREE.MathUtils.degToRad(FOV_DEG);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    // How much neck to show across the view, scaled to screen shape
    const span = THREE.MathUtils.clamp(aspect * 105, 120, 420);
    const distForSpan = span / 2 / Math.tan(hfov / 2);
    // Keep the neck's width comfortably filling the height
    const hw = layout ? boardHalfWidthAt(layout, fretCenterX(layout, this.focusFret)) : 30;
    const tilt = THREE.MathUtils.degToRad(this.camTilt);
    const projectedWidth = (hw * 2 + 16) * Math.sin(tilt) + 14 * Math.cos(tilt);
    const fill = aspect < 1.8 ? 0.86 : 0.8;
    const distForWidth = projectedWidth / fill / 2 / Math.tan(vfov / 2);
    return Math.max(distForWidth, Math.min(distForSpan, distForWidth * 1.6));
  }

  /**
   * While a run plays (riff, scale, position run), keep its notes on screen:
   * frame the notes due in the next couple of seconds, zooming out a little if
   * needed, then hand back to the active position. Never overrides a manual
   * pan/zoom or a locked neck.
   */
  private updateFollow(): void {
    const layout = this.layout;
    if (!layout || this.manualView || this.view.neckLocked) {
      this.following = false;
      return;
    }
    const t = timelineNow();
    const notes = this.timeline
      .notesBetween(t - FOLLOW_PAST_SEC, t + FOLLOW_AHEAD_SEC)
      .filter(
        (n) =>
          !FOLLOW_IGNORED_SOURCES.has(n.source) &&
          n.fret >= 0 &&
          n.fret <= layout.totalFrets,
      );

    if (notes.length === 0) {
      if (this.following) {
        this.following = false;
        this.recenter(false);
      }
      return;
    }

    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    for (const n of notes) {
      const x = noteX(layout, n.fret);
      const r = markerDiameter(layout, n.fret) * 0.75;
      lo = Math.min(lo, x - r);
      hi = Math.max(hi, x + r);
    }

    const aspect = this.width / Math.max(1, this.height);
    const halfView1 = this.visibleHalfSpan(1);

    const zoom = THREE.MathUtils.clamp(
      (2 * halfView1) / Math.max(1, hi - lo),
      aspect < 1.8 ? FOLLOW_MIN_ZOOM_NARROW : FOLLOW_MIN_ZOOM_WIDE,
      1,
    );
    const halfView = halfView1 / zoom;
    const base = fretCenterX(layout, this.focusFret);
    const centre =
      hi - lo > 2 * halfView
        ? (lo + hi) / 2
        : THREE.MathUtils.clamp(base, hi - halfView, lo + halfView);

    this.following = true;
    this.desiredTargetX = worldX(layout, centre);
    this.desiredZoom = zoom;
  }

  /**
   * Compile every shader the board can need (ball, focus ring) up front, so the
   * first played note doesn't stall while a phone compiles them.
   */
  private warmShaders(): void {
    if (this.shadersWarmed) return;
    this.shadersWarmed = true;
    const ringWasVisible = this.focusRing.visible;
    this.ball.setCompileVisible(true);
    this.focusRing.visible = true;
    try {
      this.updateCamera(0);
      this.renderer.compile(this.scene, this.camera);
    } finally {
      this.ball.setCompileVisible(false);
      this.focusRing.visible = ringWasVisible;
    }
  }

  /** Called per animation frame: step the resolution down if frames run slow */
  private trackFrameTime(dtMs: number): void {
    if (this.pixelRatio <= 1) return;
    this.frameSamples.push(dtMs);
    this.frameSampleMs += dtMs;
    // Decide after a full window, or sooner when frames are slow
    const enough =
      this.frameSamples.length >= ADAPTIVE_SAMPLE_FRAMES ||
      (this.frameSampleMs >= ADAPTIVE_SAMPLE_MS && this.frameSamples.length >= 12);
    if (!enough) return;
    this.frameSampleMs = 0;
    const sorted = [...this.frameSamples].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    this.frameSamples.length = 0;
    if (median > ADAPTIVE_SLOW_FRAME_MS) {
      const next = PIXEL_RATIO_STEPS.find((r) => r < this.pixelRatio - 0.01) ?? 1;
      this.pixelRatio = next;
      this.renderer.setPixelRatio(next);
      this.renderer.setSize(this.width, this.height, false);
    }
  }

  private updateCamera(dt: number): boolean {
    const layout = this.layout;
    if (!layout) return false;
    const k = this.view.reducedMotion ? 1 : 1 - Math.exp(-dt * 7.5);
    const prev = [this.camTargetX, this.zoom, this.camTilt];
    this.camTargetX += (this.desiredTargetX - this.camTargetX) * k;
    this.zoom += (this.desiredZoom - this.zoom) * k;
    this.camTilt += (this.view.tiltDeg - this.camTilt) * k;

    const settled =
      Math.abs(this.desiredTargetX - this.camTargetX) < 0.05 &&
      Math.abs(this.desiredZoom - this.zoom) < 0.001 &&
      Math.abs(this.view.tiltDeg - this.camTilt) < 0.02;
    if (settled) {
      this.camTargetX = this.desiredTargetX;
      this.zoom = this.desiredZoom;
      this.camTilt = this.view.tiltDeg;
    }

    this.camDist = this.baseDistance() / this.zoom;
    const elev = THREE.MathUtils.degToRad(this.camTilt);
    const yaw = THREE.MathUtils.degToRad(YAW_DEG) * (layout.leftHanded ? -1 : 1);
    // Aim slightly toward the near edge so the neck (plus fret numbers) sits centred
    const target = new THREE.Vector3(this.camTargetX, 0, 7);
    this.camera.position.set(
      target.x + this.camDist * Math.cos(elev) * Math.sin(yaw),
      this.camDist * Math.sin(elev),
      this.camDist * Math.cos(elev) * Math.cos(yaw),
    );
    this.camera.lookAt(target);
    // Level the neck on screen: roll the camera so the neck axis reads horizontal
    this.camera.updateMatrixWorld();
    const a = target.clone().project(this.camera);
    const b = target.clone().add(new THREE.Vector3(40, 0, 0)).project(this.camera);
    let ang = Math.atan2((b.y - a.y) * this.height, (b.x - a.x) * this.width);
    if (ang > Math.PI / 2) ang -= Math.PI;
    if (ang < -Math.PI / 2) ang += Math.PI;
    this.camera.rotateZ(ang);
    this.orientMarkers(elev);
    const fog = this.scene.fog as THREE.Fog;
    fog.near = this.camDist * 1.25;
    fog.far = this.camDist * 4.2;

    return (
      !settled ||
      prev[0] !== this.camTargetX ||
      prev[1] !== this.zoom ||
      prev[2] !== this.camTilt
    );
  }

  /** Turn markers part-way up toward the camera so labels stay legible */
  private orientMarkers(elev: number): void {
    const rx = -(Math.PI / 2 - (Math.PI / 2 - elev) * MARKER_FACE_CAMERA);
    if (Math.abs(rx - this.markerRotX) < 1e-4) return;
    this.markerRotX = rx;
    for (const rec of this.markers) rec.mesh.rotation.x = rx;
    this.focusRing.rotation.x = rx;
  }

  private resize(): void {
    const rect = this.container.getBoundingClientRect();
    this.width = Math.max(1, Math.round(rect.width));
    this.height = Math.max(1, Math.round(rect.height));
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.invalidate();
  }

  // ---------------------------------------------------------------- Loop

  private frame = (nowMs: number) => {
    this.raf = 0;
    if (this.disposed || !this.inView || this.renderer.getContext().isContextLost()) {
      this.animatingLastFrame = false;
      return;
    }
    const dtMs = nowMs - this.lastFrameMs;
    const dt = Math.min(0.1, Math.max(0, dtMs / 1000));
    this.lastFrameMs = nowMs;
    // Only back-to-back animation frames say anything about device speed
    if (this.animatingLastFrame) this.trackFrameTime(dtMs);

    this.updateFollow();
    const cameraMoving = this.updateCamera(dt);
    const ballActive = this.ball.update();
    const glowing = this.animateGlows(nowMs);

    this.renderer.render(this.scene, this.camera);
    this.needsRender = false;

    this.animatingLastFrame = false;
    if (cameraMoving || ballActive || glowing || this.following || this.needsRender) {
      this.animatingLastFrame = true;
      this.raf = requestAnimationFrame(this.frame);
    }
  };

  private animateGlows(nowMs: number): boolean {
    let any = false;
    for (const g of this.glows) {
      if (!g.mesh.visible) continue;
      any = true;
      const pulse = this.view.reducedMotion ? 0.75 : 0.62 + 0.18 * Math.sin(nowMs / 140);
      g.mesh.material.opacity = pulse;
    }
    return any && !this.view.reducedMotion;
  }

  private onContextLost = () => {
    // three.js prevents the default so the context can be restored
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  };

  private onContextRestored = () => {
    // three.js re-creates its GL state; everything re-uploads on the next frame
    this.invalidate();
  };

  private onVisibility = () => {
    if (!document.hidden) this.invalidate();
  };

  // ---------------------------------------------------------------- Pointer

  private pickCell(clientX: number, clientY: number): FretCellRef | null {
    const layout = this.layout;
    if (!layout) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const planeY = stringHeight(layout, 0) + 0.9;
    const hit = new THREE.Vector3();
    const ok = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY), hit);
    if (!ok) return null;
    return hitTestNeck(layout, neckXFromWorld(layout, hit.x), hit.z);
  }

  private onPointerDown = (e: PointerEvent) => {
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 1) {
      this.dragStart = { x: e.clientX, y: e.clientY, t: performance.now(), targetX: this.desiredTargetX };
      this.dragMoved = false;
    } else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinchStartDist = Math.hypot(a.x - b.x, a.y - b.y);
      this.pinchStartZoom = this.desiredZoom;
      this.dragMoved = true;
    }
  };

  private worldPerPixel(): number {
    const vfov = THREE.MathUtils.degToRad(FOV_DEG);
    return (2 * this.camDist * Math.tan(vfov / 2)) / Math.max(1, this.height);
  }

  private onPointerMove = (e: PointerEvent) => {
    if (this.pointers.has(e.pointerId)) {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinchStartDist > 0) {
        this.desiredZoom = THREE.MathUtils.clamp(
          this.pinchStartZoom * (dist / this.pinchStartDist),
          0.45,
          2.6,
        );
        this.setManual(true);
        this.invalidate();
      }
      return;
    }
    if (this.dragStart && this.pointers.size === 1) {
      const dx = e.clientX - this.dragStart.x;
      const dy = e.clientY - this.dragStart.y;
      if (!this.dragMoved && Math.hypot(dx, dy) > 7) {
        this.dragMoved = true;
        try {
          this.renderer.domElement.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
      if (this.dragMoved && this.layout) {
        const minX = Math.min(worldX(this.layout, -40), worldX(this.layout, this.layout.boardEndX));
        const maxX = Math.max(worldX(this.layout, -40), worldX(this.layout, this.layout.boardEndX));
        this.desiredTargetX = THREE.MathUtils.clamp(
          this.dragStart.targetX - dx * this.worldPerPixel() * 1.1,
          minX,
          maxX,
        );
        this.camTargetX = this.desiredTargetX;
        this.setManual(true);
        this.invalidate();
      }
      return;
    }
    if (e.pointerType === "mouse") {
      const cell = this.pickCell(e.clientX, e.clientY);
      const key = cell ? `${cell.stringIndex}:${cell.fret}` : "";
      if (key !== this.hoverKey) {
        this.hoverKey = key;
        this.renderer.domElement.style.cursor = cell ? "pointer" : "default";
        this.callbacks.onHoverCell(cell);
      }
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    const start = this.dragStart;
    const wasSingle = this.pointers.size === 1;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size === 0) {
      this.dragStart = null;
      this.pinchStartDist = 0;
    }
    if (wasSingle && start && !this.dragMoved && performance.now() - start.t < 600) {
      const cell = this.pickCell(e.clientX, e.clientY);
      if (cell) this.callbacks.onTapCell(cell);
    }
  };

  private onPointerCancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size === 0) {
      this.dragStart = null;
      this.pinchStartDist = 0;
    }
  };

  private onPointerLeave = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && this.hoverKey) {
      this.hoverKey = "";
      this.callbacks.onHoverCell(null);
    }
  };

  private onWheel = (e: WheelEvent) => {
    // Pinch on trackpads arrives as ctrl+wheel; horizontal wheel pans the neck.
    if (e.ctrlKey) {
      e.preventDefault();
      this.zoomBy(Math.exp(-e.deltaY * 0.01));
      return;
    }
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && this.layout) {
      e.preventDefault();
      const minX = Math.min(worldX(this.layout, -40), worldX(this.layout, this.layout.boardEndX));
      const maxX = Math.max(worldX(this.layout, -40), worldX(this.layout, this.layout.boardEndX));
      this.desiredTargetX = THREE.MathUtils.clamp(
        this.desiredTargetX + e.deltaX * this.worldPerPixel(),
        minX,
        maxX,
      );
      this.setManual(true);
      this.invalidate();
    }
  };
}
