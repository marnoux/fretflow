import { useEffect, useRef, type RefObject } from "react";
import {
  noteTimeline,
  timelineNow,
  type TimelineNote,
  type TimelineVoice,
} from "../../utils/noteTimeline";
import {
  ballStateAt,
  hopSquash,
  landingKey,
  settleBounce,
  settleSquash,
} from "../../utils/ballMotion";
import { HIGHLIGHT_COLORS } from "../../utils/fretboardModel";
import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";

const VOICES: readonly TimelineVoice[] = ["lead", "harmony"];
const VOICE_COLOR: Record<TimelineVoice, string> = {
  lead: "#fbbf24",
  harmony: HIGHLIGHT_COLORS.riffHarmony.border,
};
const RIFF_LEAD_COLOR = HIGHLIGHT_COLORS.riffLead.border;
const RIPPLE_SEC = 0.55;

interface VoiceEls {
  ball: HTMLDivElement | null;
  shadow: HTMLDivElement | null;
  ripple: HTMLDivElement | null;
  lastLanding: string;
  rippleStart: number;
  color: string;
}

interface Point {
  x: number;
  y: number;
  size: number;
  /** False when the note is scrolled out of the visible part of the neck */
  onScreen: boolean;
}

function ballBackground(color: string): string {
  return `radial-gradient(circle at 34% 30%, #ffffff 0%, ${color} 42%, ${color} 70%, rgba(0,0,0,0.35) 100%)`;
}

/**
 * The bouncing note ball for the flat 2D board: the same clock-driven motion as
 * the 3D board's ball, drawn as an overlay that hops between the note buttons.
 */
export function FretboardBall2D({
  containerRef,
  scrollRef,
}: {
  /** The board section the ball is drawn over (positions are relative to it) */
  containerRef: RefObject<HTMLElement | null>;
  /** The horizontally scrolling part of the neck */
  scrollRef: RefObject<HTMLElement | null>;
}) {
  const reducedMotion = usePrefersReducedMotion();
  const reducedRef = useRef(reducedMotion);
  reducedRef.current = reducedMotion;
  const els = useRef<Record<TimelineVoice, VoiceEls>>({
    lead: { ball: null, shadow: null, ripple: null, lastLanding: "", rippleStart: -1, color: "" },
    harmony: { ball: null, shadow: null, ripple: null, lastLanding: "", rippleStart: -1, color: "" },
  });

  useEffect(() => {
    let raf = 0;

    const locate = (n: TimelineNote, box: DOMRect, scrollBox: DOMRect | null): Point | null => {
      const container = containerRef.current;
      const el = container?.querySelector<HTMLElement>(
        `[data-fret-cell="${n.stringIndex}:${n.fret}"]`,
      );
      if (!el) return null;
      const r = el.getBoundingClientRect();
      let x = r.left + r.width / 2;
      let onScreen = true;
      // Fretted notes live in the scrolling neck: clamp to its visible edge
      if (n.fret > 0 && scrollBox) {
        const lo = scrollBox.left + 6;
        const hi = scrollBox.right - 6;
        if (x < lo || x > hi) {
          x = Math.min(hi, Math.max(lo, x));
          onScreen = false;
        }
      }
      return {
        x: x - box.left,
        y: r.top + r.height / 2 - box.top,
        size: Math.min(r.width, r.height),
        onScreen,
      };
    };

    const hide = (v: VoiceEls) => {
      if (v.ball) v.ball.style.opacity = "0";
      if (v.shadow) v.shadow.style.opacity = "0";
    };

    const setColor = (v: VoiceEls, color: string) => {
      if (v.color === color) return;
      v.color = color;
      if (v.ball) {
        v.ball.style.background = ballBackground(color);
        v.ball.style.boxShadow = `0 0 14px 2px ${color}aa`;
      }
      if (v.ripple) v.ripple.style.borderColor = color;
    };

    const updateVoice = (
      voice: TimelineVoice,
      t: number,
      box: DOMRect,
      scrollBox: DOMRect | null,
    ): boolean => {
      const v = els.current[voice];
      const reduced = reducedRef.current;
      const { phase, landed } = ballStateAt(noteTimeline, voice, t);

      let pos: { x: number; y: number } | null = null;
      let lift = 0; // px above the board
      let alpha = 1;
      let squash = 0;
      let size = 24;
      let source: string | null = null;

      if (phase?.kind === "hop") {
        const a = locate(phase.from, box, scrollBox);
        const b = locate(phase.to, box, scrollBox);
        source = phase.to.source;
        if (a && b) {
          size = Math.min(a.size, b.size);
          if (!a.onScreen && !b.onScreen) alpha = 0.35;
          if (reduced) {
            pos = phase.u < 1 ? a : b;
          } else {
            const u = phase.u;
            pos = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
            const dist = Math.hypot(b.x - a.x, b.y - a.y);
            const peak =
              Math.min(46, Math.max(10, 10 + dist * 0.18)) *
              Math.min(1, Math.max(0.45, phase.hopSec / 0.28));
            lift = peak * 4 * u * (1 - u);
            squash = hopSquash(phase.sinceLand, phase.untilLand);
          }
        }
      } else if (phase?.kind === "drop") {
        const b = locate(phase.to, box, scrollBox);
        source = phase.to.source;
        if (b) {
          size = b.size;
          pos = b;
          if (!reduced) lift = 60 * (1 - phase.u * phase.u);
          alpha = phase.alpha * (b.onScreen ? 1 : 0.35);
        }
      } else if (phase?.kind === "settle") {
        const a = locate(phase.at, box, scrollBox);
        source = phase.at.source;
        if (a) {
          size = a.size;
          pos = a;
          if (!reduced) {
            lift = 14 * settleBounce(phase.since);
            squash = settleSquash(phase.since);
          }
          alpha = phase.alpha * (a.onScreen ? 1 : 0.35);
        }
      }

      const colorSource = source ?? landed?.source ?? null;
      setColor(
        v,
        voice === "lead" && colorSource === "riff" ? RIFF_LEAD_COLOR : VOICE_COLOR[voice],
      );

      // Landing ripple, once per note
      if (landed && landingKey(landed) !== v.lastLanding) {
        v.lastLanding = landingKey(landed);
        const p = locate(landed, box, scrollBox);
        if (p && p.onScreen && !reduced && v.ripple) {
          v.rippleStart = t;
          v.ripple.style.left = `${p.x}px`;
          v.ripple.style.top = `${p.y}px`;
          v.ripple.style.width = `${p.size}px`;
          v.ripple.style.height = `${p.size}px`;
        }
      }
      let rippleActive = false;
      if (v.ripple) {
        const age = t - v.rippleStart;
        if (v.rippleStart >= 0 && age >= 0 && age <= RIPPLE_SEC) {
          rippleActive = true;
          const k = age / RIPPLE_SEC;
          v.ripple.style.opacity = String(0.85 * (1 - k) * (1 - k));
          v.ripple.style.transform = `translate(-50%, -50%) scale(${0.9 + 1.4 * k})`;
        } else {
          v.ripple.style.opacity = "0";
        }
      }

      if (!pos || !v.ball || !v.shadow) {
        hide(v);
        return rippleActive;
      }

      const d = size * 0.62;
      const grow = 1 + lift / 160; // a little bigger when higher (closer to you)
      const sx = (1 + squash * 0.22) * grow;
      const sy = (1 - squash * 0.28) * grow;
      v.ball.style.width = `${d}px`;
      v.ball.style.height = `${d}px`;
      v.ball.style.opacity = String(alpha);
      v.ball.style.transform = `translate(${pos.x - d / 2}px, ${pos.y - d / 2 - lift}px) scale(${sx}, ${sy})`;
      const sd = d * (1.1 + lift / 60);
      v.shadow.style.width = `${sd}px`;
      v.shadow.style.height = `${sd * 0.55}px`;
      v.shadow.style.opacity = String((0.6 * alpha) / (1 + lift / 18));
      v.shadow.style.transform = `translate(${pos.x - sd / 2}px, ${pos.y - (sd * 0.55) / 2 + d * 0.32}px)`;
      return true;
    };

    const frame = () => {
      raf = 0;
      const container = containerRef.current;
      if (!container) return;
      const box = container.getBoundingClientRect();
      const scrollBox = scrollRef.current?.getBoundingClientRect() ?? null;
      const t = timelineNow();
      let active = false;
      for (const voice of VOICES) {
        if (updateVoice(voice, t, box, scrollBox)) active = true;
      }
      if (active || noteTimeline.hasActivity(t, 0)) {
        raf = requestAnimationFrame(frame);
      }
    };

    const start = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const unsubscribe = noteTimeline.subscribe(start);
    start();
    return () => {
      unsubscribe();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [containerRef, scrollRef]);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[6]">
      {VOICES.map((voice) => (
        <div key={voice}>
          <div
            ref={(el) => {
              els.current[voice].shadow = el;
            }}
            className="absolute left-0 top-0 rounded-full"
            style={{
              opacity: 0,
              background: "radial-gradient(ellipse, rgba(0,0,0,0.65) 0%, rgba(0,0,0,0) 70%)",
            }}
          />
          <div
            ref={(el) => {
              els.current[voice].ripple = el;
            }}
            className="absolute rounded-full border-2"
            style={{ opacity: 0, left: 0, top: 0 }}
          />
          <div
            ref={(el) => {
              els.current[voice].ball = el;
            }}
            className="absolute left-0 top-0 rounded-full"
            style={{ opacity: 0, willChange: "transform" }}
          />
        </div>
      ))}
    </div>
  );
}
