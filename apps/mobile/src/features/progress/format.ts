import type { SeriesPoint, WeightUnit } from "../../engine";

const LB = 2.20462262;
export const unitLabel = (u: WeightUnit) => u;
export function toDisplay(kg: number, u: WeightUnit): number {
  return u === "lb" ? kg * LB : kg;
}
export function fmtWeight(kg: number | null | undefined, u: WeightUnit, step = 0.5): string {
  if (kg == null) return "–";
  const v = Math.round(toDisplay(kg, u) / step) * step;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}
export function fmtVolume(kg: number, u: WeightUnit): string {
  const v = toDisplay(kg, u);
  return v >= 1000 ? `${(v / 1000).toFixed(1).replace(/\.0$/, "")}k ${u}` : `${Math.round(v)} ${u}`;
}
export const fmtSets = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
export const shortDate = (t: number) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
export const values = (s: SeriesPoint[]) => s.map((p) => p.v);
