// Pure logic for the Drum tape set entry (approved 2026-11-29, mockup round 6):
// flick momentum, the tap-to-advance order and the in-app number pad.

/** Flick feel. Coast distance = v·tau·gain·(1 + boost·|v|) px, v = release
 * speed in px/ms capped at maxV. The tape then decays exponentially onto the
 * snapped target (pos = target + (start − target)·e^(−t/tau)), so it never
 * overshoots. "Slow" is the boss pick (combo rounds 4-6). */
export const SLOW_FLICK = {
  tau: 280,
  gain: 0.6,
  boost: 0.1,
  maxV: 3.2,
  minV: 0.15,
} as const;

export type Flick = typeof SLOW_FLICK;
export type Sample = { t: number; x: number };

/** Release speed in px/ms from the last 100 ms of pointer samples; zero when
 * the finger paused (>60 ms since the last move) or moved too slowly. */
export function releaseVelocity(
  samples: Sample[],
  now: number,
  feel: Flick = SLOW_FLICK,
): number {
  const sm = samples.filter((p) => now - p.t <= 100);
  if (sm.length < 2 || now - sm[sm.length - 1].t > 60) return 0;
  const a = sm[0];
  const b = sm[sm.length - 1];
  const v = (b.x - a.x) / Math.max(16, b.t - a.t);
  if (Math.abs(v) < feel.minV) return 0;
  return Math.max(-feel.maxV, Math.min(feel.maxV, v));
}

/** Pixels the tape coasts after a release at `v` px/ms. */
export function coastPx(v: number, feel: Flick = SLOW_FLICK): number {
  return v * feel.tau * feel.gain * (1 + feel.boost * Math.abs(v));
}

export type EntryKey = "weight" | "weightR" | "reps" | "repsR" | "rir" | "rirR";

/** Tap-to-advance order: one side at a time (boss 2026-12-11), so after a
 * side's reps Next goes to that side's RIR, never to the other side's reps:
 * Weight (shared) → Reps L → RIR L → Reps R → RIR R. A stored uneven pair
 * being edited keeps each weight with its side (Weight L → Reps L → RIR L →
 * Weight R → Reps R → RIR R). Bilateral: Weight → Reps → RIR. */
export function entryOrder(o: {
  weight: boolean;
  effort: boolean;
  unilateral: boolean;
  splitWeight: boolean;
}): EntryKey[] {
  const out: EntryKey[] = [];
  if (o.weight) out.push("weight");
  out.push("reps");
  if (o.effort) out.push("rir");
  if (o.unilateral) {
    if (o.weight && o.splitWeight) out.push("weightR");
    out.push("repsR");
    if (o.effort) out.push("rirR");
  }
  return out;
}

/** The value after `key`, or null when `key` is the last one (Log is next). */
export function nextEntry(order: EntryKey[], key: EntryKey): EntryKey | null {
  const i = order.indexOf(key);
  if (i < 0) return order[0] ?? null;
  return order[i + 1] ?? null;
}

export type PadKey = number | "." | "back";

/**
 * One number-pad key press. `text` is the field's current text; `fresh` is
 * true until the first key after selecting/opening, which replaces the value
 * (a fresh backspace trims the current value instead). Weight takes one
 * decimal point and two decimals; reps are whole; RIR is one digit, 5 = 5+.
 * Returns null when the key is ignored.
 */
export function padPress(o: {
  text: string;
  fresh: boolean;
  key: PadKey;
  kind: "weight" | "reps" | "rir";
  max: number;
}): { text: string; value: number | null } | null {
  let t = o.fresh ? "" : o.text;
  if (o.key === "back") t = o.text.slice(0, -1);
  else if (o.key === ".") {
    if (o.kind !== "weight" || t.includes(".")) return null;
    t = `${t || "0"}.`;
  } else if (o.kind === "rir") t = String(o.key);
  else {
    const [whole, frac] = t.split(".");
    if (frac != null ? frac.length >= 2 : whole.length >= String(o.max).length)
      return null;
    t = t === "0" ? String(o.key) : t + o.key;
  }
  if (o.kind === "rir" && o.key === "back") t = "";
  let value = t === "" || t === "." ? null : Number.parseFloat(t);
  if (value != null && value > o.max) {
    value = o.max;
    t = String(o.max);
  }
  return { text: t, value };
}
