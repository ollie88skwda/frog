import type { FieldKey, LoggerValues } from "./types";

const r2 = (n: number) => Math.round(n * 100) / 100;
export const num = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "–" : String(r2(n)));
export const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

export type Step = { step: number; button: number; pps: number; labelEvery: number; max: number };
/**
 * Ruler/stepper config per field (rule N2): a mark every `step`, `pps` px apart, a number every
 * `labelEvery` marks; -/+ move by `button`.
 */
export function stepOf(f: FieldKey, unit: "kg" | "lb", distanceUnit: "km" | "mi" = "km"): Step {
  switch (f) {
    case "weight": return unit === "lb" ? { step: 5, button: 5, pps: 28, labelEvery: 2, max: 2000 } : { step: 2.5, button: 2.5, pps: 28, labelEvery: 2, max: 1000 };
    case "reps": return { step: 1, button: 1, pps: 24, labelEvery: 2, max: 999 };
    case "time": return { step: 5, button: 5, pps: 24, labelEvery: 6, max: 36000 };
    case "distance": return { step: 0.1, button: distanceUnit === "km" ? 0.5 : 0.25, pps: 12, labelEvery: 5, max: 1000 };
    // whole steps on the ruler; a half typed on the pad is kept (stored as a decimal)
    default: return { step: 1, button: 1, pps: 50, labelEvery: 1, max: 5 };
  }
}

export function fieldValueText(f: FieldKey, v: number | null | undefined) {
  if (v == null) return "–";
  return f === "time" ? clock(v) : f === "rir" && v >= 5 ? "5+" : num(v);
}

/** "175 lb × 8" | "0:31" | "8" (bodyweight). */
export function summary(values: LoggerValues, fields: FieldKey[], unit: string, distanceUnit: string): string {
  const parts: string[] = [];
  const w = fields.includes("weight") ? values.weight : null;
  if (fields.includes("weight")) parts.push(w == null ? "– " + unit : `${num(w)} ${unit}`);
  if (fields.includes("reps")) parts.push(fields.includes("weight") ? `× ${num(values.reps)}` : `${num(values.reps)} reps`);
  if (fields.includes("distance")) parts.push(`${num(values.distance)} ${distanceUnit}`);
  if (fields.includes("time")) parts.push(fields.includes("distance") || fields.includes("weight") ? `· ${values.time == null ? "–" : clock(values.time)}` : values.time == null ? "–" : clock(values.time));
  return parts.join(" ").replace("  ", " ");
}
