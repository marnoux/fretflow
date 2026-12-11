/**
 * The bouncing ball that travels through the notes being played on the 3D board.
 *
 * It reads the shared note timeline every frame and is positioned purely from the
 * clock: it lands on each note exactly when that note sounds, arcing higher for
 * longer jumps and flatter for quick ones. One ball per voice (lead + harmony for
 * the twin-guitar riff harmonizer).
 */
import * as THREE from "three";
import {
  timelineNow,
  type NoteTimeline,
  type TimelineNote,
  type TimelineVoice,
} from "../../../utils/noteTimeline";
import {
  markerCenterY,
  markerDiameter,
  noteX,
  stringHeight,
  stringZ,
  worldX,
  type NeckLayout,
} from "./neckLayout";
import { getGlowTexture, getRippleTexture, getShadowTexture } from "./textures";

/** Longest a single hop lasts; longer gaps rest on the note first */
const MAX_HOP_SEC = 1.1;
/** Gaps longer than this split a run: the ball fades rather than flying across */
const LINK_GAP_SEC = 2.2;
/** How long before a fresh run's first note the ball drops in */
const DROP_IN_SEC = 0.3;
/** How long the ball stays on the last note before fading */
const LINGER_SEC = 1.3;
const FADE_SEC = 0.35;
const TRAIL_COUNT = 9;

const VOICE_COLORS: Record<TimelineVoice, { ball: number; light: number }> = {
  lead: { ball: 0xfbbf24, light: 0xffc94d },
  harmony: { ball: 0xe879f9, light: 0xf0abfc },
};
const RIFF_LEAD_COLOR = { ball: 0x22d3ee, light: 0x67e8f9 };

interface Ripple {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  start: number;
  size: number;
}

class VoiceBall {
  readonly group = new THREE.Group();
  private readonly ball: THREE.Mesh<THREE.SphereGeometry, THREE.MeshPhysicalMaterial>;
  private readonly halo: THREE.Sprite;
  private readonly light: THREE.PointLight;
  private readonly shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly trail: THREE.Sprite[] = [];
  private readonly trailHistory: { pos: THREE.Vector3; t: number }[] = [];
  private readonly ripples: Ripple[] = [];
  private lastLandedKey = "";
  private colorKey = "";

  constructor(private readonly voice: TimelineVoice) {
    const c = VOICE_COLORS[voice];
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      new THREE.MeshPhysicalMaterial({
        color: c.ball,
        emissive: c.ball,
        emissiveIntensity: 0.55,
        roughness: 0.16,
        metalness: 0.1,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        transparent: true,
      }),
    );
    this.ball.renderOrder = 6;
    this.halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getGlowTexture(),
        color: c.light,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.55,
      }),
    );
    this.halo.renderOrder = 5;
    this.light = new THREE.PointLight(c.light, 0, 55, 1.6);
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: getShadowTexture(),
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.renderOrder = 1;

    for (let i = 0; i < TRAIL_COUNT; i += 1) {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: getGlowTexture(),
          color: c.light,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          opacity: 0,
        }),
      );
      s.renderOrder = 4;
      this.trail.push(s);
      this.group.add(s);
    }
    this.group.add(this.shadow, this.ball, this.halo, this.light);
    this.group.visible = false;
  }

  private setColors(source: string | null): void {
    const key = this.voice === "lead" && source === "riff" ? "riff" : this.voice;
    if (key === this.colorKey) return;
    this.colorKey = key;
    const c = key === "riff" ? RIFF_LEAD_COLOR : VOICE_COLORS[this.voice];
    this.ball.material.color.setHex(c.ball);
    this.ball.material.emissive.setHex(c.ball);
    this.halo.material.color.setHex(c.light);
    this.light.color.setHex(c.light);
    this.trail.forEach((s) => s.material.color.setHex(c.light));
    this.ripples.forEach((r) => r.mesh.material.color.setHex(c.light));
  }

  private contactPoint(layout: NeckLayout, n: TimelineNote): THREE.Vector3 | null {
    if (n.fret < 0 || n.fret > layout.totalFrets) return null;
    if (n.stringIndex < 0 || n.stringIndex >= layout.stringCount) return null;
    const x = noteX(layout, n.fret);
    return new THREE.Vector3(
      worldX(layout, x),
      markerCenterY(layout, n.fret),
      stringZ(layout, n.stringIndex, Math.max(0, x)),
    );
  }

  private spawnRipple(layout: NeckLayout, n: TimelineNote, now: number): void {
    const p = this.contactPoint(layout, n);
    if (!p) return;
    let r = this.ripples.find((x) => now - x.start > 0.6);
    if (!r) {
      if (this.ripples.length >= 4) return;
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
          map: getRippleTexture(),
          color: this.light.color.clone(),
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 3;
      this.group.add(mesh);
      r = { mesh, start: now, size: 1 };
      this.ripples.push(r);
    }
    r.start = now;
    r.size = markerDiameter(layout, n.fret);
    r.mesh.position.set(p.x, stringHeight(layout, Math.max(0, noteX(layout, n.fret))) + 0.4, p.z);
    r.mesh.material.color.copy(this.light.color);
  }

  /** Returns true while the ball (or its effects) is on screen */
  update(
    layout: NeckLayout,
    timeline: NoteTimeline,
    t: number,
    reducedMotion: boolean,
  ): boolean {
    const { prev, next } = timeline.segment(this.voice, t);
    const linked = Boolean(prev && next && next.time - prev.time <= LINK_GAP_SEC);

    let pos: THREE.Vector3 | null = null;
    let alpha = 1;
    let squash = 0; // 0..1, landing squash amount
    let radius = 2.3;
    let source: string | null = null;

    if (prev && next && linked) {
      const a = this.contactPoint(layout, prev);
      const b = this.contactPoint(layout, next);
      source = next.source;
      radius = Math.min(markerDiameter(layout, prev.fret), markerDiameter(layout, next.fret)) * 0.36;
      if (a && b) {
        const hopStart = Math.max(prev.time, next.time - MAX_HOP_SEC);
        const dur = next.time - hopStart;
        const u = THREE.MathUtils.clamp((t - hopStart) / Math.max(1e-3, dur), 0, 1);
        if (reducedMotion) {
          pos = (u < 1 ? a : b).clone();
        } else {
          const dist = a.distanceTo(b);
          // Low arcs keep the ball visually over the strings it travels
          // between (seen from above, height reads as moving up the neck)
          const height =
            THREE.MathUtils.clamp(3 + dist * 0.16, 3, 14) *
            THREE.MathUtils.clamp(dur / 0.28, 0.45, 1);
          pos = a.clone().lerp(b, u);
          pos.y += height * 4 * u * (1 - u);
          const sinceLand = t - prev.time;
          squash = Math.max(0, 1 - sinceLand / 0.09) + Math.max(0, 1 - (next.time - t) / 0.05) * 0.5;
        }
      }
    } else if (next && next.time - t <= DROP_IN_SEC) {
      // A fresh run: drop in from above onto the first note
      const b = this.contactPoint(layout, next);
      source = next.source;
      radius = markerDiameter(layout, next.fret) * 0.36;
      if (b) {
        const u = 1 - (next.time - t) / DROP_IN_SEC;
        pos = b.clone();
        if (!reducedMotion) pos.y += 30 * (1 - u * u);
        alpha = THREE.MathUtils.clamp(u * 2.5, 0, 1);
      }
    } else if (prev && t - prev.time <= LINGER_SEC + FADE_SEC) {
      // Run finished: settle with a couple of shrinking bounces, then fade
      const a = this.contactPoint(layout, prev);
      source = prev.source;
      radius = markerDiameter(layout, prev.fret) * 0.36;
      if (a) {
        const since = t - prev.time;
        pos = a.clone();
        if (!reducedMotion) {
          pos.y += 7 * Math.abs(Math.sin((since * Math.PI) / 0.26)) * Math.exp(-since * 6);
          squash = Math.max(0, 1 - since / 0.09);
        }
        alpha = THREE.MathUtils.clamp(1 - (since - LINGER_SEC) / FADE_SEC, 0, 1);
      }
    }

    // Landing ripple, once per note
    if (prev && t - prev.time < 0.25) {
      const key = `${prev.source}|${prev.time.toFixed(4)}|${prev.stringIndex}|${prev.fret}`;
      if (key !== this.lastLandedKey) {
        this.lastLandedKey = key;
        this.setColors(prev.source);
        if (!reducedMotion) this.spawnRipple(layout, prev, t);
      }
    }

    let ripplesActive = false;
    for (const r of this.ripples) {
      const age = t - r.start;
      if (age < 0 || age > 0.55) {
        r.mesh.visible = false;
        continue;
      }
      ripplesActive = true;
      const k = age / 0.55;
      const s = r.size * (0.9 + 1.5 * k);
      r.mesh.visible = true;
      r.mesh.scale.set(s, s, 1);
      r.mesh.material.opacity = 0.85 * (1 - k) * (1 - k);
    }

    if (!pos) {
      this.group.visible = ripplesActive;
      this.ball.visible = false;
      this.halo.visible = false;
      this.shadow.visible = false;
      this.light.intensity = 0;
      this.trail.forEach((s) => (s.visible = false));
      this.trailHistory.length = 0;
      return ripplesActive;
    }

    this.setColors(source);
    this.group.visible = true;
    this.ball.visible = true;
    this.halo.visible = true;
    this.shadow.visible = true;

    const lift = radius * (1 - squash * 0.28);
    this.ball.position.set(pos.x, pos.y + lift, pos.z);
    this.ball.scale.set(radius * (1 + squash * 0.22), radius * (1 - squash * 0.28), radius * (1 + squash * 0.22));
    this.ball.material.opacity = alpha;
    this.halo.position.copy(this.ball.position);
    this.halo.scale.setScalar(radius * 5.2);
    this.halo.material.opacity = 0.5 * alpha;
    this.light.position.copy(this.ball.position);
    this.light.intensity = 900 * alpha;

    const boardY = stringHeight(layout, 0) + 0.2;
    const heightAbove = Math.max(0, pos.y - boardY);
    const shadowSize = radius * 2.6 * (1 + heightAbove / 22);
    this.shadow.position.set(pos.x, boardY, pos.z);
    this.shadow.scale.set(shadowSize, shadowSize, 1);
    this.shadow.material.opacity = (0.7 * alpha) / (1 + heightAbove / 9);

    // Trail of fading glows behind a moving ball
    this.trailHistory.unshift({ pos: this.ball.position.clone(), t });
    while (this.trailHistory.length > 0 && t - this.trailHistory[this.trailHistory.length - 1].t > 0.16) {
      this.trailHistory.pop();
    }
    this.trail.forEach((s, i) => {
      const h = this.trailHistory[Math.min(this.trailHistory.length - 1, i + 1)];
      if (!h || reducedMotion || i + 1 >= this.trailHistory.length) {
        s.visible = false;
        return;
      }
      const k = 1 - (i + 1) / (TRAIL_COUNT + 1);
      s.visible = true;
      s.position.copy(h.pos);
      s.scale.setScalar(radius * 2.4 * k);
      s.material.opacity = 0.35 * k * alpha;
    });

    return true;
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | undefined;
      if (mat) mat.dispose();
    });
  }
}

export class BallRig {
  readonly group = new THREE.Group();
  private readonly balls: VoiceBall[];
  private layout: NeckLayout | null = null;
  private reducedMotion = false;
  private readonly unsubscribe: () => void;

  constructor(
    private readonly timeline: NoteTimeline,
    onTimelineChange: () => void,
  ) {
    this.balls = [new VoiceBall("lead"), new VoiceBall("harmony")];
    this.balls.forEach((b) => this.group.add(b.group));
    this.unsubscribe = timeline.subscribe(onTimelineChange);
  }

  setLayout(layout: NeckLayout): void {
    this.layout = layout;
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  /** Advance to the current time. Returns true while anything is animating. */
  update(): boolean {
    if (!this.layout) return false;
    const t = timelineNow();
    let active = false;
    for (const b of this.balls) {
      if (b.update(this.layout, this.timeline, t, this.reducedMotion)) active = true;
    }
    // Keep ticking while notes are upcoming so the ball appears on time
    return active || this.timeline.hasActivity(t, 0);
  }

  dispose(): void {
    this.unsubscribe();
    this.balls.forEach((b) => b.dispose());
  }
}
