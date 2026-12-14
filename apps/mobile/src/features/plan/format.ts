import { useEngine, type RoutineSet, type WeightUnit } from "../../engine";

const LB = 2.2046226218;
export function useWeightUnit(): WeightUnit {
  const { data } = useEngine("prefs.get", {});
  return data?.weightUnit ?? "kg";
}
const trim = (n: number) => String(Math.round(n * 10) / 10);
export const kgToDisplay = (kg: number, u: WeightUnit) => (u === "lb" ? Math.round(kg * LB * 2) / 2 : Math.round(kg * 10) / 10);
export const displayToKg = (v: number, u: WeightUnit) => (u === "lb" ? v / LB : v);
export const fmtWeight = (kg: number | null | undefined, u: WeightUnit) => (kg == null ? "" : `${trim(kgToDisplay(kg, u))} ${u}`);
export const fmtDuration = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
export function parseDuration(t: string): number | null {
  const m = t.trim().match(/^(\d+):(\d{1,2})$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const n = Number(t);
  return t.trim() && Number.isFinite(n) ? Math.round(n) : null;
}
export function num(t: string): number | null {
  const n = Number(t.replace(",", "."));
  return t.trim() !== "" && Number.isFinite(n) ? n : null;
}
export function fmtRepRange(a: number | null, b: number | null) {
  if (a == null) return "";
  return b != null && b !== a ? `${a}-${b}` : `${a}`;
}
export function setSummary(s: Pick<RoutineSet, "targetWeightKg" | "targetReps" | "targetRepsMax" | "targetDurationSec" | "targetDistanceM">, u: WeightUnit) {
  const parts: string[] = [];
  if (s.targetWeightKg != null) parts.push(fmtWeight(s.targetWeightKg, u));
  if (s.targetReps != null) parts.push(`× ${fmtRepRange(s.targetReps, s.targetRepsMax)}`);
  if (s.targetDurationSec != null) parts.push(fmtDuration(s.targetDurationSec));
  if (s.targetDistanceM != null) parts.push(`${trim(s.targetDistanceM / 1000)} km`);
  return parts.join(" ");
}
export function ago(ms: number | null, now = Date.now()) {
  if (ms == null) return "never";
  const d = Math.floor((now - ms) / 86_400_000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : d < 14 ? `${d} days ago` : d < 60 ? `${Math.round(d / 7)} weeks ago` : `${Math.round(d / 30)} months ago`;
}
