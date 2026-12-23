// Pure ruler maths, ported from apps/web/src/components/session/drum.ts and ruler.tsx.
// "worklet" lets the same functions run on the UI thread.

/** "Slow" flick feel, the website's numbers: coast = v·tau·gain·(1 + boost·|v|) px, v in px/ms. */
export const FLICK = {
  tau: 280,
  gain: 0.6,
  boost: 0.1,
  maxV: 3.2,
  minV: 0.15,
} as const;

export type Sample = { t: number; x: number };
export type Scale = { step: number; pps: number; min: number; max: number };

export function r2(n: number): number {
  "worklet";
  return Math.round(n * 100) / 100;
}

export function clamp(v: number, min: number, max: number): number {
  "worklet";
  return Math.min(max, Math.max(min, v));
}

/** Nearest step inside the range. Only for a tape the finger moved: a shown or typed value is never snapped. */
export function snapToStep(
  v: number,
  step: number,
  min: number,
  max: number,
): number {
  "worklet";
  return r2(clamp(Math.round(v / step) * step, min, max));
}

/** -, + and VoiceOver: to the next multiple of the step that way, so 187 goes to 190 or 185 (rule N3). */
export function stepBy(
  value: number,
  dir: 1 | -1,
  step: number,
  min: number,
  max: number,
): number {
  "worklet";
  const n = value / step;
  const next = dir > 0 ? Math.floor(n + 1e-6) + 1 : Math.ceil(n - 1e-6) - 1;
  return r2(clamp(next * step, min, max));
}

/** Speed at release from the last 100 ms; zero when the finger paused or barely moved. */
export function releaseVelocity(samples: Sample[], now: number): number {
  "worklet";
  const sm = samples.filter((p) => now - p.t <= 100);
  if (sm.length < 2 || now - sm[sm.length - 1]!.t > 60) return 0;
  const a = sm[0]!;
  const b = sm[sm.length - 1]!;
  const v = (b.x - a.x) / Math.max(16, b.t - a.t);
  if (Math.abs(v) < FLICK.minV) return 0;
  return clamp(v, -FLICK.maxV, FLICK.maxV);
}

export function coastPx(v: number): number {
  "worklet";
  return v * FLICK.tau * FLICK.gain * (1 + FLICK.boost * Math.abs(v));
}

/** The step a released tape comes to rest on. A finger moving right (v > 0) brings smaller values. */
export function settleTarget(pos: number, v: number, s: Scale): number {
  "worklet";
  return snapToStep(pos - (coastPx(v) / s.pps) * s.step, s.step, s.min, s.max);
}

/** How long the exponential approach takes to get within 0.15 px of the target. */
export function coastMs(distPx: number): number {
  "worklet";
  // no default arguments from outside the function: the UI thread does not get them
  return distPx <= 0.15 ? 0 : FLICK.tau * Math.log(distPx / 0.15);
}

/** Exponential ease over `ms`: monotonic from 0 to 1, so the tape never overshoots. */
export function coastEase(t: number, ms: number): number {
  "worklet";
  return (
    (1 - Math.exp((-t * ms) / FLICK.tau)) / (1 - Math.exp(-ms / FLICK.tau))
  );
}

/** Which mark a recycled slot draws: `n` slots cover the n marks around the middle one. */
export function slotIndex(centre: number, slot: number, n: number): number {
  "worklet";
  const first = Math.round(centre) - (n >> 1);
  return first + ((((slot - first) % n) + n) % n);
}

export function rulerText(v: number | null, plusAt?: number): string {
  "worklet";
  if (v == null) return "–";
  return plusAt != null && v >= plusAt ? `${plusAt}+` : String(r2(v));
}

/** Width of bold tabular digits without measuring (needed on the UI thread). */
export function digitsWidth(text: string, size: number): number {
  "worklet";
  let em = 0;
  for (let i = 0; i < text.length; i++) em += text[i] === "." ? 0.28 : 0.63;
  return em * size;
}
