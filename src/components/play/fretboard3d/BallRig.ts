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
  ballStateAt,
  hopSquash,
  landingKey,
  settleBounce,
  settleSquash,
} from "../../../utils/ballMotion";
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
  /**
   * Lives outside `group` and is never hidden (intensity 0 when idle): three.js
   * only counts lights in visible groups, so toggling it would change the light
   * count and recompile every lit material on the first note.
   */
  readonly light: THREE.PointLight;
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
    this.group.add(this.shadow, this.ball, this.halo);
    this.group.visible = false;
  }

  /** Make everything renderable so shaders can be compiled ahead of time */
  setCompileVisible(visible: boolean): void {
    this.group.visible = visible;
    this.ball.visible = visible;
    this.halo.visible = visible;
    this.shadow.visible = visible;
    this.trail.forEach((s) => (s.visible = visible));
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
    const { phase, landed } = ballStateAt(timeline, this.voice, t);

    let pos: THREE.Vector3 | null = null;
    let alpha = 1;
    let squash = 0; // 0..1, landing squash amount
    let radius = 2.3;
    let source: string | null = null;

    if (phase?.kind === "hop") {
      const { from, to, u } = phase;
      const a = this.contactPoint(layout, from);
      const b = this.contactPoint(layout, to);
      source = to.source;
      radius = Math.min(markerDiameter(layout, from.fret), markerDiameter(layout, to.fret)) * 0.36;
      if (a && b) {
        if (reducedMotion) {
          pos = (u < 1 ? a : b).clone();
        } else {
          const dist = a.distanceTo(b);
          // Low arcs keep the ball visually over the strings it travels
          // between (seen from above, height reads as moving up the neck)
          const height =
            THREE.MathUtils.clamp(3 + dist * 0.16, 3, 14) *
            THREE.MathUtils.clamp(phase.hopSec / 0.28, 0.45, 1);
          pos = a.clone().lerp(b, u);
          pos.y += height * 4 * u * (1 - u);
          squash = hopSquash(phase.sinceLand, phase.untilLand);
        }
      }
    } else if (phase?.kind === "drop") {
      // A fresh run: drop in from above onto the first note
      const b = this.contactPoint(layout, phase.to);
      source = phase.to.source;
      radius = markerDiameter(layout, phase.to.fret) * 0.36;
      if (b) {
        pos = b.clone();
        if (!reducedMotion) pos.y += 30 * (1 - phase.u * phase.u);
        alpha = phase.alpha;
      }
    } else if (phase?.kind === "settle") {
      // Run finished: settle with a couple of shrinking bounces, then fade
      const a = this.contactPoint(layout, phase.at);
      source = phase.at.source;
      radius = markerDiameter(layout, phase.at.fret) * 0.36;
      if (a) {
        pos = a.clone();
        if (!reducedMotion) {
          pos.y += 7 * settleBounce(phase.since);
          squash = settleSquash(phase.since);
        }
        alpha = phase.alpha;
      }
    }

    // Landing ripple, once per note
    if (landed) {
      const key = landingKey(landed);
      if (key !== this.lastLandedKey) {
        this.lastLandedKey = key;
        this.setColors(landed.source);
        if (!reducedMotion) this.spawnRipple(layout, landed, t);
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
    this.balls.forEach((b) => this.group.add(b.group, b.light));
    this.unsubscribe = timeline.subscribe(onTimelineChange);
  }

  /** Show every part (for shader pre-compilation); update() restores it */
  setCompileVisible(visible: boolean): void {
    this.balls.forEach((b) => b.setCompileVisible(visible));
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
