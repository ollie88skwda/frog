// Display-unit helpers for the session screen (engine stores kg / metres).
import type { SessionBlockView, WeightUnit } from "../../engine/types";

export const KG_PER_LB = 0.45359237;
const r = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

/** kg -> display unit, rounded to 0.1 (so 80.5 kg shows 177.5 lb, 100 kg shows 220.5 lb). */
export const kgToUnit = (kg: number | null | undefined, u: WeightUnit): number | null => (kg == null ? null : r(u === "lb" ? kg / KG_PER_LB : kg, 1));
export const unitToKg = (v: number | null | undefined, u: WeightUnit): number | null => (v == null ? null : r(u === "lb" ? v * KG_PER_LB : v, 3));
/** "175" / "177.5" (no trailing .0). */
export const fmtNum = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "–" : String(r(n, 2)));
export const fmtW = (kg: number | null | undefined, u: WeightUnit) => (kg == null ? "–" : `${fmtNum(kgToUnit(kg, u))} ${u}`);
export const fmtClock = (sec: number) => { const s = Math.max(0, Math.round(sec)); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const x = s % 60; return h ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `${m}:${String(x).padStart(2, "0")}`; };
/** Weight unit for a block: per-exercise override else the account unit. */
export const blockUnit = (b: SessionBlockView, account: WeightUnit): WeightUnit => b.exercise.weightUnit ?? account;

export type TypeFields = { weight: boolean; reps: boolean; duration: boolean; distance: boolean };
/** Mirror of frog-domain TYPE_FIELDS. */
export function typeFields(t: string): TypeFields {
  switch (t) {
    case "bodyweight_reps": return { weight: false, reps: true, duration: false, distance: false };
    case "duration": return { weight: false, reps: false, duration: true, distance: false };
    case "weight_duration": return { weight: true, reps: false, duration: true, distance: false };
    case "distance_duration": return { weight: false, reps: false, duration: true, distance: true };
    case "weight_distance": return { weight: true, reps: false, duration: false, distance: true };
    default: return { weight: true, reps: true, duration: false, distance: false }; // weight_reps, weighted/assisted bodyweight
  }
}
