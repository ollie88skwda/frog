import type { LocalDate, Ms, WeightUnit } from "../../engine/types";
import { mToDist } from "../session/model";
import { kgToUnit, typeFields } from "../session/units";

const KG_TO_LB = 2.2046226218;

export const unitLabel = (u: WeightUnit) => (u === "lb" ? "lb" : "kg");
/** The same number the workout screen shows: a typed weight comes back exactly. */
export const displayWeight = (kg: number, u: WeightUnit) => kgToUnit(kg, u)!;
export const fmtWeight = (kg: number | null, u: WeightUnit) =>
  kg == null ? "–" : `${displayWeight(kg, u)} ${unitLabel(u)}`;
export function fmtVolume(kg: number, u: WeightUnit) {
  const v = Math.round(u === "kg" ? kg : kg * KG_TO_LB);
  return v >= 10_000
    ? `${(v / 1000).toFixed(1)}k ${unitLabel(u)}`
    : `${v.toLocaleString("en-US")} ${unitLabel(u)}`;
}
export function fmtDuration(ms: number) {
  const m = Math.max(0, Math.round(ms / 60_000));
  // non-breaking, so "1 h 02 min" never splits into two different-looking numbers
  return m >= 60
    ? `${Math.floor(m / 60)}\u00a0h\u00a0${String(m % 60).padStart(2, "0")}\u00a0min`
    : `${m}\u00a0min`;
}
export const fmtDate = (ms: Ms) =>
  new Date(ms).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year:
      new Date(ms).getFullYear() === new Date().getFullYear()
        ? undefined
        : "numeric",
  });
export const fmtLongDate = (ms: Ms) =>
  new Date(ms).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
export const fmtTime = (ms: Ms) =>
  new Date(ms).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

const p2 = (n: number) => String(n).padStart(2, "0");
export const localDateKey = (ms: Ms): LocalDate => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
};
export const monthKey = (y: number, m0: number) => `${y}-${p2(m0 + 1)}`;
/** Noon on a local YYYY-MM-DD, so a retro-logged session lands squarely on that day. */
export function noonOf(key: LocalDate): Ms {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y!, m! - 1, d, 12, 0, 0, 0).getTime();
}

/** "1 set", "4 sets". */
export const count = (n: number, one: string) =>
  `${n} ${one}${n === 1 ? "" : "s"}`;

export function daysAgo(ms: Ms, now = Date.now()): string {
  const sod = (t: number) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const n = Math.round((sod(now) - sod(ms)) / 86_400_000);
  if (n <= 0) return "today";
  if (n === 1) return "yesterday";
  if (n < 14) return `${n} days ago`;
  if (n < 60) return `${Math.round(n / 7)} weeks ago`;
  return `${Math.round(n / 30)} months ago`;
}

/** "5 × 8-10 @ RIR 1-2" style helpers for prescriptions. */
export const range = (a: number | null, b: number | null) =>
  a == null ? "" : b == null || b === a ? `${a}` : `${a}-${b}`;
type Line = {
  weightKg: number | null;
  reps: number | null;
  durationSec?: number | null;
  distanceM?: number | null;
};
const clock = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;
/** One set as text: "100 × 5", "BW × 8", "0:45", "5 km · 25:00". */
export function setLine(
  s: Line,
  u: WeightUnit,
  type = "weight_reps",
  du: "km" | "mi" = "mi",
) {
  const f = typeFields(type);
  const w = s.weightKg == null ? null : `${displayWeight(s.weightKg, u)}`;
  if (!f.duration && !f.distance) return `${w ?? "BW"} × ${s.reps ?? "–"}`;
  const parts = [
    f.weight && w != null ? `${w} ${unitLabel(u)}` : null,
    f.distance
      ? `${s.distanceM == null ? "–" : mToDist(s.distanceM, du)} ${du}`
      : null,
    f.duration ? (s.durationSec == null ? "–" : clock(s.durationSec)) : null,
  ];
  return parts.filter(Boolean).join(" · ");
}
/** 1st, 2nd, 3rd, 11th, 82nd */
export function nth(n: number): string {
  const t = n % 100;
  return `${n}${t > 10 && t < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
}
/** "2 of 3 sets"; without a plan, or with more done than planned, just "4 sets". */
export const setsDone = (done: number, planned: number | null | undefined) =>
  planned != null && planned > done
    ? `${done} of ${planned} sets`
    : `${done} ${done === 1 ? "set" : "sets"}`;
/** What was done of one lift. Only warm-ups in is not skipped, and not "0 sets" either. */
export const liftDone = (
  work: number,
  any: boolean,
  planned: number | null | undefined,
) => (work > 0 ? setsDone(work, planned) : any ? "Warm-ups only" : "Skipped");
/** "1." for the first working set of a lift that day, "Warm-up" for the ones before it. Both sides of a set share a number. */
export function setName(
  sets: { setNo: number; setType: string; side?: string | null }[],
  s: { setNo: number; setType: string; side?: string | null },
): string {
  const side = s.side === "left" ? " Left" : s.side === "right" ? " Right" : "";
  if (s.setType === "warmup") return `Warm-up${side}`;
  const nos = [
    ...new Set(sets.filter((x) => x.setType !== "warmup").map((x) => x.setNo)),
  ].sort((a, b) => a - b);
  return `${nos.indexOf(s.setNo) + 1}.${side}`;
}
