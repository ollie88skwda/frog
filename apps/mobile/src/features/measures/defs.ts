import type { Measurement, MeasurementField, Units } from "../../engine";

export type Kind = "weight" | "pct" | "length";
export type MetricDef = { key: MeasurementField; label: string; chip: string; kind: Kind };
export const METRICS: MetricDef[] = [
  { key: "bodyweightKg", label: "Body weight", chip: "Weight", kind: "weight" },
  { key: "bodyfatPct", label: "Body fat", chip: "Body fat", kind: "pct" },
  { key: "neckCm", label: "Neck", chip: "Neck", kind: "length" },
  { key: "shouldersCm", label: "Shoulders", chip: "Shoulders", kind: "length" },
  { key: "chestCm", label: "Chest", chip: "Chest", kind: "length" },
  { key: "waistCm", label: "Waist", chip: "Waist", kind: "length" },
  { key: "abdomenCm", label: "Abdomen", chip: "Abdomen", kind: "length" },
  { key: "hipsCm", label: "Hips", chip: "Hips", kind: "length" },
  { key: "bicepLCm", label: "Bicep (L)", chip: "Bicep L", kind: "length" },
  { key: "bicepRCm", label: "Bicep (R)", chip: "Bicep R", kind: "length" },
  { key: "forearmLCm", label: "Forearm (L)", chip: "Forearm L", kind: "length" },
  { key: "forearmRCm", label: "Forearm (R)", chip: "Forearm R", kind: "length" },
  { key: "thighLCm", label: "Thigh (L)", chip: "Thigh L", kind: "length" },
  { key: "thighRCm", label: "Thigh (R)", chip: "Thigh R", kind: "length" },
  { key: "calfLCm", label: "Calf (L)", chip: "Calf L", kind: "length" },
  { key: "calfRCm", label: "Calf (R)", chip: "Calf R", kind: "length" },
];
const r1 = (n: number) => Math.round(n * 10) / 10;
export const suffix = (k: Kind, u: Units) => (k === "weight" ? u.weight : k === "pct" ? "%" : u.measurement);
/** Stored (kg/cm/%) -> display number. */
export function toDisp(raw: number | null | undefined, k: Kind, u: Units): number | null {
  if (raw == null) return null;
  if (k === "weight") return r1(u.weight === "lb" ? raw * 2.20462262 : raw);
  if (k === "length") return r1(u.measurement === "in" ? raw / 2.54 : raw);
  return r1(raw);
}
/** Display string -> stored value, or null to clear. */
export function toStore(input: string, k: Kind, u: Units): number | null {
  const n = Number.parseFloat(input.trim().replace(",", "."));
  if (!Number.isFinite(n)) return null;
  if (k === "weight") return u.weight === "lb" ? n / 2.20462262 : n;
  if (k === "length") return u.measurement === "in" ? n * 2.54 : n;
  return n;
}
export const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (on: string, n: number) => { const d = new Date(`${on}T12:00:00`); d.setDate(d.getDate() + n); return localDate(d); };
export const formatDay = (on: string) => new Date(`${on}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
export const hasValues = (m: Measurement) => METRICS.some((d) => m[d.key] != null);
/** Chart points for one measurement, oldest first. */
export function measurePoints(rows: Measurement[], key: MeasurementField, u: Units): { t: number; v: number }[] {
  const kind = METRICS.find((m) => m.key === key)!.kind;
  return [...rows].sort((a, b) => a.measuredOn.localeCompare(b.measuredOn)).flatMap((m) => {
    const v = toDisp(m[key], kind, u);
    // Noon local: a bare "YYYY-MM-DD" parses as UTC and lands a day early west of Greenwich.
    return v == null ? [] : [{ t: Date.parse(`${m.measuredOn}T12:00:00`), v }];
  });
}
