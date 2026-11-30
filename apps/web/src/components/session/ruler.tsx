import { useEffect, useRef } from "react";
import { cssEase, DUR_FAST, EASE_OUT } from "@/lib/motion";
import { coastPx, releaseVelocity, type Sample, SLOW_FLICK } from "./drum";
import { snapToStep } from "./entry";
import { haptic, reducedMotion } from "./haptics";

// The Drum tape ruler (approved 2026-11-29, mockup round 6): the scale's own
// numbers run past a fixed Fern selection pill that shows the chosen value
// large, over a tape strip whose ticks hang below. Ticks near the pill tint
// Fern and grow (the Calm lens, a Gaussian pinned under the pill); a hollow
// ring marks last time. Drag is 1:1, a flick coasts with the Slow preset and
// settles on a step without overshoot, and a clean tap on the tape or the pill
// means "keep it, next value" (`onTap`). Hand-drawn on a canvas: no maintained
// picker draws a value-as-scale drum, and this keeps it one paint per frame.

const PILL_W = 84;
const PILL_H = 44;
const PILL_R = 12;
const GAP = 8; // pill row to tape strip; ticks never cross it
const BAND = 3; // tick root inset from the strip's top edge
const LENS_R = 34; // lens radius in px (Gaussian sigma·√2)
const GROW = 8; // extra tick length under the lens
const TINT = 0.85; // Fern blend at the lens centre
const HEIGHT = PILL_H + GAP + BAND + 11 + GROW + 12; // longest tick + ring row
const TAP_MS = 350;
const TAP_PX = 4;
const COAST_BUZZ_MS = 45;

type Colors = {
  ink: string;
  ink2: string;
  tick: string;
  acc: string;
  sel: string;
  sub: string;
};

function readColors(el: Element): Colors {
  const cs = getComputedStyle(el);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    ink: v("--color-text-primary"),
    ink2: v("--color-text-secondary"),
    tick: v("--chart-tick"),
    acc: v("--color-accent-mark"),
    sel: v("--color-accent-bg-selected"),
    sub: v("--color-bg-subtle"),
  };
}

type Props = {
  /** The value; null = empty (the tape then rests on `rest`). */
  value: number | null;
  /** Where the tape sits while the value is empty (last time, the plan). */
  rest: number;
  min: number;
  max: number;
  step: number;
  /** Pixels between adjacent steps. */
  pps: number;
  /** A labelled tick every N steps (a mid tick at N/2 when N is even). */
  labelEvery: number;
  /** Last time's value: a hollow ring under its tick. */
  ghost?: number | null;
  label: string;
  unit?: string;
  testId: string;
  /** Plate (weight) or 1 (reps, RIR) for the − / + buttons; none = no buttons. */
  jump?: number;
  onChange: (v: number) => void;
  onStart?: () => void;
  /** A clean tap on the tape or the pill (or Space/Enter): keep it, move on. */
  onTap?: () => void;
  /** Pill text while the value is empty, e.g. last time's grey value or "–". */
  emptyText?: string;
  format?: (v: number) => string;
  /** The number pad is open on this value: Fern ring, no › hint. */
  editing?: boolean;
  /** Text typed on the pad so far (pill shows it with a caret). */
  typed?: string | null;
  /** Every value is set: the pill's › becomes a ✓. */
  ready?: boolean;
  /** Settle in on mount (the selected value changed); false when the whole
   * panel is arriving with its own motion. */
  intro?: boolean;
};

export function Ruler(props: Props) {
  const { min, max, label, unit, testId } = props;
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef(props);
  live.current = props;
  const s = useRef({
    pos: props.value ?? props.rest,
    emitted: props.value as number | null,
    drag: false,
    caught: false,
    coasting: false,
    moved: 0,
    x0: 0,
    lastX: 0,
    t0: 0,
    samples: [] as Sample[],
    raf: 0,
    drawRaf: 0,
    lastBuzz: -1e9,
    w: 300,
    h: HEIGHT,
    c: null as Colors | null,
  });

  const fmt = (v: number) => {
    const r = Math.round(v * 100) / 100;
    return live.current.format ? live.current.format(r) : String(r);
  };
  const snap = (v: number) => {
    const p = live.current;
    return snapToStep(v, p.step, p.min, p.max);
  };

  function draw() {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const st = s.current;
    const p = live.current;
    if (!st.c) st.c = readColors(cv);
    const c = st.c;
    const { w, h } = st;
    const dpr = window.devicePixelRatio || 1;
    const px = (x: number) => Math.round(x * dpr) / dpr; // crisp, no shimmer
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    const cx = w / 2;
    const moving = st.drag || st.coasting;
    const typing = p.editing && p.typed != null;
    const empty = !moving && !typing && p.value == null;
    const txt = typing
      ? p.typed || "–"
      : moving
        ? fmt(snap(st.pos))
        : p.value == null
          ? (p.emptyText ?? "–")
          : fmt(p.value);
    const hint = !p.editing && p.onTap != null;
    ctx.font = "700 26px Geologica, system-ui, sans-serif";
    const tw = ctx.measureText(txt).width;
    // The pill widens for a long typed value (102.25) instead of overflowing.
    const pw = Math.max(
      PILL_W,
      Math.ceil(tw + (p.editing ? 34 : hint ? 40 : 24)),
    );
    const tapeY = PILL_H + GAP;
    const root = tapeY + BAND;
    const ringY = h - 6;

    ctx.fillStyle = c.sel;
    ctx.beginPath();
    ctx.roundRect(cx - pw / 2, 0, pw, PILL_H, PILL_R);
    ctx.fill();
    ctx.fillStyle = c.sub;
    ctx.beginPath();
    ctx.roundRect(0, tapeY, w, h - tapeY, [4, 4, 12, 12]);
    ctx.fill();

    const every = p.labelEvery;
    const half = Math.ceil(w / 2 / p.pps) + 2;
    const ck = Math.round(st.pos / p.step);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const fontN = "550 15px Geologica, system-ui, sans-serif";
    const fontL = "600 16px Geologica, system-ui, sans-serif";
    for (let k = ck - half; k <= ck + half; k++) {
      const v = Math.round(k * p.step * 100) / 100;
      if (v < p.min - 1e-9 || v > p.max + 1e-9) continue;
      const x = cx + ((v - st.pos) / p.step) * p.pps;
      const xs = px(x);
      const d = (x - cx) / LENS_R;
      const lens = Math.exp(-d * d);
      const idx = Math.round(v / p.step);
      const isLab = idx % every === 0;
      const isMid = !isLab && every % 2 === 0 && idx % (every / 2) === 0;
      const th = (isLab ? 11 : isMid ? 8 : 5) + lens * GROW;
      const tw2 = isLab || lens > 0.5 ? 2 : 1.5;
      ctx.globalAlpha = isLab ? 0.8 : 0.45;
      ctx.fillStyle = isLab ? c.ink2 : c.tick;
      ctx.fillRect(xs - tw2 / 2, root, tw2, th);
      if (lens > 0.02) {
        ctx.globalAlpha = lens * TINT;
        ctx.fillStyle = c.acc;
        ctx.fillRect(xs - tw2 / 2, root, tw2, th);
      }
      // Drum labels beside the pill, never inside it: each fades by its near
      // edge so a wide label never tucks under the pill.
      const dc = Math.abs(x - cx);
      if (isLab && dc > pw / 2 + 4) {
        ctx.font = lens > 0.4 ? fontL : fontN;
        const t = fmt(v);
        const room = dc - ctx.measureText(t).width / 2 - pw / 2 - 2;
        const fade = Math.max(0, Math.min(1, room / 14));
        ctx.globalAlpha = fade * (1 - lens * TINT);
        ctx.fillStyle = c.ink2;
        ctx.fillText(t, xs, PILL_H / 2 + 1);
        if (lens > 0.02) {
          ctx.globalAlpha = fade * lens * TINT;
          ctx.fillStyle = c.acc;
          ctx.fillText(t, xs, PILL_H / 2 + 1);
        }
      }
      if (p.ghost != null && Math.abs(v - p.ghost) < 1e-9) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = c.acc;
        ctx.lineWidth = 2;
        ctx.fillStyle = c.sub;
        ctx.beginPath();
        ctx.arc(xs, ringY, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Soft end fades, in-canvas (a CSS mask would re-composite every frame).
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "destination-out";
    const fw = w * 0.14;
    let g = ctx.createLinearGradient(0, 0, fw, 0);
    g.addColorStop(0, "#000");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, fw, h);
    g = ctx.createLinearGradient(w - fw, 0, w, 0);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "#000");
    ctx.fillStyle = g;
    ctx.fillRect(w - fw, 0, fw, h);
    ctx.globalCompositeOperation = "source-over";

    // The value in the pill; no unit text.
    ctx.font = "700 26px Geologica, system-ui, sans-serif";
    ctx.fillStyle = empty ? c.ink2 : c.ink;
    const tx = hint ? cx - 7 : cx;
    ctx.fillText(txt, tx, PILL_H / 2 + 1);
    if (hint) {
      // › = tap to keep it and move on; ✓ once every value is set.
      const gx = tx + tw / 2 + 9;
      const gy = PILL_H / 2;
      ctx.globalAlpha = p.ready ? 0.9 : 0.55;
      ctx.strokeStyle = p.ready ? c.acc : c.ink2;
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      if (p.ready) {
        ctx.moveTo(gx - 3, gy);
        ctx.lineTo(gx, gy + 3);
        ctx.lineTo(gx + 5, gy - 3);
      } else {
        ctx.moveTo(gx - 1.5, gy - 5);
        ctx.lineTo(gx + 3, gy);
        ctx.lineTo(gx - 1.5, gy + 5);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (p.editing) {
      ctx.strokeStyle = c.acc;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cx - pw / 2 + 1, 1, pw - 2, PILL_H - 2, PILL_R - 1);
      ctx.stroke();
      if (typing) {
        ctx.fillStyle = c.acc;
        ctx.fillRect(px(cx + tw / 2 + 2), 11, 2, PILL_H - 22);
      }
    }
  }

  function requestDraw() {
    const st = s.current;
    if (st.drawRaf) return;
    st.drawRaf = requestAnimationFrame(() => {
      st.drawRaf = 0;
      draw();
    });
  }

  function emit(raw: number) {
    const st = s.current;
    const v = snap(raw);
    if (v === st.emitted) return;
    st.emitted = v;
    const now = performance.now();
    if (!st.coasting || now - st.lastBuzz >= COAST_BUZZ_MS) {
      st.lastBuzz = now;
      haptic();
    }
    live.current.onChange(v);
  }

  function setPos(next: number, now = false) {
    const p = live.current;
    s.current.pos = Math.min(p.max, Math.max(p.min, next));
    emit(s.current.pos);
    if (now) draw();
    else requestDraw();
  }

  /** Exponential approach to `target`, no overshoot. Quiet = a typed value
   * moving the tape: no snapping, no emits, no haptics. */
  function glideTo(target: number, tau: number, quiet = false) {
    const st = s.current;
    const p = live.current;
    cancelAnimationFrame(st.raf);
    const t = Math.min(p.max, Math.max(p.min, target));
    const start = st.pos;
    if (reducedMotion() || Math.abs(t - start) < p.step * 0.01) {
      st.pos = t;
      st.coasting = false;
      if (!quiet) emit(t);
      draw();
      return;
    }
    st.coasting = !quiet;
    let t0 = 0;
    const frame = (ts: number) => {
      if (!t0) t0 = ts - 16.7;
      const k = Math.exp(-(ts - t0) / tau);
      if ((Math.abs(t - start) * k * p.pps) / p.step < 0.15) {
        st.pos = t;
        st.coasting = false;
        if (!quiet) emit(t);
        draw();
        return;
      }
      if (quiet) {
        st.pos = t + (start - t) * k;
        draw();
      } else setPos(t + (start - t) * k, true);
      st.raf = requestAnimationFrame(frame);
    };
    st.raf = requestAnimationFrame(frame);
  }

  function settle() {
    const st = s.current;
    const p = live.current;
    if (reducedMotion()) {
      st.pos = snap(st.pos);
      emit(st.pos);
      draw();
      return;
    }
    const v = releaseVelocity(st.samples, performance.now());
    glideTo(snap(st.pos - (coastPx(v) / p.pps) * p.step), SLOW_FLICK.tau);
  }

  function stop() {
    const st = s.current;
    cancelAnimationFrame(st.raf);
    st.coasting = false;
  }

  // Canvas size follows layout; colours follow the theme.
  // biome-ignore lint/correctness/useExhaustiveDependencies: draw reads refs only
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const st = s.current;
    const measure = () => {
      const dpr = window.devicePixelRatio || 1;
      st.w = cv.clientWidth || 300;
      st.h = cv.clientHeight || HEIGHT;
      const bw = Math.round(st.w * dpr);
      const bh = Math.round(st.h * dpr);
      if (cv.width !== bw || cv.height !== bh) {
        cv.width = bw;
        cv.height = bh;
      }
      draw();
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(cv);
    const mo = new MutationObserver(() => {
      st.c = null;
      draw();
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-mode", "data-theme", "class"],
    });
    document.fonts?.ready.then(draw);
    if (props.intro && !reducedMotion())
      cv.animate(
        [
          { opacity: 0.35, transform: "translateX(6px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: DUR_FAST * 1000, easing: cssEase(EASE_OUT) },
      );
    return () => {
      ro.disconnect();
      mo.disconnect();
      cancelAnimationFrame(st.raf);
      cancelAnimationFrame(st.drawRaf);
    };
  }, []);

  // A value from outside (the pad, Same both sides, a reset) glides the tape
  // there quietly; a typed decimal is shown as typed, never snapped.
  // biome-ignore lint/correctness/useExhaustiveDependencies: draw reads refs only
  useEffect(() => {
    const st = s.current;
    if (st.drag) return;
    if (props.value !== st.emitted) {
      st.emitted = props.value;
      glideTo(props.value ?? props.rest, 120, true);
      return;
    }
    if (props.value == null && !st.coasting) st.pos = props.rest;
    draw();
  }, [
    props.value,
    props.rest,
    props.ghost,
    props.editing,
    props.typed,
    props.ready,
    props.emptyText,
  ]);

  function nudge(steps: number) {
    const p = live.current;
    stop();
    const next = snap(snap(p.value ?? p.rest) + steps * p.step);
    s.current.pos = next;
    p.onStart?.();
    emit(next);
    draw();
  }

  function jumpBy(dir: 1 | -1) {
    const p = live.current;
    stop();
    const next = snap((p.value ?? p.rest) + dir * (p.jump ?? p.step));
    s.current.pos = next;
    p.onStart?.();
    emit(next);
    draw();
  }

  const shown =
    props.value == null
      ? (props.emptyText ?? "–")
      : props.format
        ? props.format(Math.round(props.value * 100) / 100)
        : String(Math.round(props.value * 100) / 100);
  const fmtJump = String(Math.round((props.jump ?? props.step) * 100) / 100);
  const jumpBtn =
    "num flex h-14 w-14 shrink-0 touch-manipulation items-center justify-center rounded-md bg-secondary text-base font-bold text-ink transition-colors duration-100 active:bg-active";
  return (
    <div
      className="flex items-center gap-2"
      data-testid={`${testId}-wrap`}
      data-ghost={props.ghost ?? undefined}
    >
      {props.jump != null && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => jumpBy(-1)}
          className={jumpBtn}
          aria-label={`${label} minus ${fmtJump}`}
          data-testid={`${testId}-minus`}
        >
          −{fmtJump}
        </button>
      )}
      <canvas
        ref={ref}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-orientation="horizontal"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={props.value ?? props.rest}
        aria-valuetext={`${shown}${unit ? ` ${unit}` : ""}`}
        aria-keyshortcuts="Enter Space"
        aria-description="Tap, Space or Enter keeps it and moves to the next value."
        data-testid={testId}
        data-ruler=""
        className="block min-w-0 flex-1 cursor-ew-resize rounded-sm outline-offset-2 select-none"
        style={{ height: HEIGHT, touchAction: "pan-y" }}
        onKeyDown={(e) => {
          const k = e.key;
          if (k === "ArrowRight" || k === "ArrowUp") nudge(1);
          else if (k === "ArrowLeft" || k === "ArrowDown") nudge(-1);
          else if (k === "PageUp") nudge(10);
          else if (k === "PageDown") nudge(-10);
          else if (k === " " || k === "Enter") live.current.onTap?.();
          else return;
          e.preventDefault();
        }}
        onPointerDown={(e) => {
          const st = s.current;
          st.caught = st.coasting;
          stop();
          cancelAnimationFrame(st.raf);
          st.drag = true;
          st.moved = 0;
          st.x0 = st.lastX = e.clientX;
          st.t0 = performance.now();
          st.samples = [{ t: st.t0, x: e.clientX }];
          e.currentTarget.setPointerCapture(e.pointerId);
          live.current.onStart?.();
        }}
        onPointerMove={(e) => {
          const st = s.current;
          if (!st.drag) return;
          const dx = e.clientX - st.lastX;
          if (st.moved < TAP_PX && Math.abs(e.clientX - st.x0) < TAP_PX) return;
          const now = performance.now();
          st.moved += Math.abs(dx);
          st.samples.push({ t: now, x: e.clientX });
          if (st.samples.length > 24) st.samples.shift();
          const p = live.current;
          setPos(st.pos - (dx / p.pps) * p.step);
          st.lastX = e.clientX;
        }}
        onPointerUp={() => {
          const st = s.current;
          if (!st.drag) return;
          st.drag = false;
          if (st.moved < TAP_PX) {
            // A clean tap moves on; a tap that catches a coasting tape just
            // stops it there; a long press does nothing.
            if (!st.caught && performance.now() - st.t0 < TAP_MS) {
              draw();
              live.current.onTap?.();
              return;
            }
            if (st.caught) {
              st.pos = snap(st.pos);
              emit(st.pos);
            }
            draw();
            return;
          }
          settle();
        }}
        onPointerCancel={() => {
          const st = s.current;
          if (!st.drag) return;
          st.drag = false;
          if (st.moved >= TAP_PX) settle();
          else draw();
        }}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
      />
      {props.jump != null && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => jumpBy(1)}
          className={jumpBtn}
          aria-label={`${label} plus ${fmtJump}`}
          data-testid={`${testId}-plus`}
        >
          +{fmtJump}
        </button>
      )}
    </div>
  );
}
