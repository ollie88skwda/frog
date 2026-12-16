import type { FieldKey, LoggerValues } from "./types";

const r2 = (n: number) => Math.round(n * 100) / 100;
export const num = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "–" : String(r2(n)));
export const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

export type Step = { step: number; button: number; labelEvery: number; max: number; decimals: boolean };
/** Ruler/stepper config per field. Metric weight uses 0.5 ticks and 2.5 buttons (spec). */
export function stepOf(f: FieldKey, unit: "kg" | "lb", distanceUnit: "km" | "mi" = "km"): Step {
  switch (f) {
    case "weight": return unit === "lb" ? { step: 1, button: 5, labelEvery: 5, max: 2000, decimals: true } : { step: 0.5, button: 2.5, labelEvery: 5, max: 1000, decimals: true };
    case "reps": return { step: 1, button: 1, labelEvery: 5, max: 999, decimals: false };
    case "time": return { step: 5, button: 5, labelEvery: 30, max: 36000, decimals: false };
    case "distance": return { step: 0.1, button: distanceUnit === "km" ? 0.5 : 0.25, labelEvery: 1, max: 1000, decimals: true };
    default: return { step: 1, button: 1, labelEvery: 1, max: 5, decimals: false };
  }
}

export function fieldValueText(f: FieldKey, v: number | null | undefined) {
  if (v == null) return "–";
  return f === "time" ? clock(v) : num(v);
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
