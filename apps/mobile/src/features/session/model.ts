// Pure helpers for the session page (no React). Display units: weight in account/exercise unit, time in s, distance in km|mi.
import type { GhostSet, LoggedSet, NewSetInput, SessionBlockView, SessionView, SetSide, WeightUnit } from "../../engine/types";
import type { FieldKey, LoggerValues } from "../logger/types";
import { fmtNum, kgToUnit, typeFields, unitToKg } from "./units";

export const M_PER_KM = 1000;
export const M_PER_MI = 1609.344;
export const mToDist = (m: number | null | undefined, u: "km" | "mi") => (m == null ? null : Math.round((m / (u === "km" ? M_PER_KM : M_PER_MI)) * 100) / 100);
export const distToM = (d: number | null | undefined, u: "km" | "mi") => (d == null ? null : Math.round(d * (u === "km" ? M_PER_KM : M_PER_MI)));

export type WarmSet = { weightKg: number; reps: number };

export function fieldsOf(exerciseType: string, warm: boolean): FieldKey[] {
  const tf = typeFields(exerciseType);
  const f: FieldKey[] = [];
  if (tf.weight) f.push("weight");
  if (tf.reps) f.push("reps");
  if (tf.duration) f.push("time");
  if (tf.distance) f.push("distance");
  if (tf.reps && !warm) f.push("rir");
  return f;
}

export type SetGroup = { no: number; sets: LoggedSet[]; warm: boolean };
export function groupSets(sets: LoggedSet[]): SetGroup[] {
  const out: SetGroup[] = [];
  for (const s of [...sets].sort((a, b) => a.setNo - b.setNo || (a.side === "right" ? 1 : 0) - (b.side === "right" ? 1 : 0))) {
    const g = out[out.length - 1];
    if (g && g.no === s.setNo && s.side != null) g.sets.push(s);
    else out.push({ no: s.setNo, sets: [s], warm: s.setType === "warmup" });
  }
  return out;
}

export const rirOf = (s: { rir: number | null; rirMin: number | null; rirMax: number | null }) => s.rirMin ?? s.rir ?? s.rirMax;

export function valuesOfSet(s: LoggedSet | GhostSet, unit: WeightUnit, du: "km" | "mi"): LoggerValues {
  return { weight: kgToUnit(s.weightKg, unit), reps: s.reps, time: s.durationSec ?? null, distance: mToDist(s.distanceM, du), rir: "rirMin" in s ? rirOf(s) : (s.rir ?? null) };
}

/** One logged set as text, e.g. "175 lb × 8", "L 60 × 10 · R 60 × 9", "0:31", "5 km · 25:00". */
export function setText(g: SetGroup, unit: WeightUnit, du: "km" | "mi", type: string): string {
  const one = (s: LoggedSet) => {
    const tf = typeFields(type);
    const parts: string[] = [];
    if (tf.weight && s.weightKg != null) parts.push(`${fmtNum(kgToUnit(s.weightKg, unit))} ${unit}`);
    if (tf.reps) parts.push(tf.weight && s.weightKg != null ? `× ${s.reps ?? "–"}` : `${s.reps ?? "–"} reps`);
    if (tf.distance) parts.push(`${fmtNum(mToDist(s.distanceM, du))} ${du}`);
    if (tf.duration) { const t = s.durationSec ?? 0; parts.push(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`); }
    return parts.join(" ");
  };
  if (g.sets.length > 1 || g.sets[0]!.side) return g.sets.map((s) => `${s.side === "right" ? "R" : "L"} ${one(s)}`).join(" · ");
  return one(g.sets[0]!);
}
export const rirText = (g: SetGroup) => { const r = rirOf(g.sets[g.sets.length - 1]!); return r == null || g.warm ? "" : repsLeft(r); };
/** RIR in plain words. "Left" read as reps still to do, so the phone says "to spare" everywhere. */
export const repsLeft = (r: number) => (r === 0 ? "no reps to spare" : `${r}${r >= 5 ? "+" : ""} ${r === 1 ? "rep" : "reps"} to spare`);
/** Engine record names (shared with the web) in the words the phone uses. */
export { plainWords as recordName } from "../words";

export function planText(b: SessionBlockView, workDone: number): string | null {
  const p = b.planned.filter((x) => x.setType !== "warmup")[workDone] ?? b.planned[b.planned.length - 1];
  const min = p?.repsMin ?? b.snapshot.plannedRepsMin, max = p?.repsMax ?? b.snapshot.plannedRepsMax;
  if (min == null) return null;
  return `Goal: ${max != null && max !== min ? `${min}–${max}` : min} ${(max ?? min) === 1 ? "rep" : "reps"}`;
}
export function planRir(b: SessionBlockView, workDone: number): string | null {
  const p = b.planned.filter((x) => x.setType !== "warmup")[workDone];
  const a = p?.rirMin ?? b.snapshot.plannedRirMin, z = p?.rirMax ?? b.snapshot.plannedRirMax;
  if (a == null) return null;
  return z != null && z !== a ? `${a}–${z}` : `${a}`;
}

export function workSetTotal(b: SessionBlockView, extra: number): number {
  const done = new Set(b.sets.filter((s) => s.setType !== "warmup").map((s) => s.setNo)).size;
  return Math.max(b.prefill.of ?? 0, done) + extra;
}
/** Sets he added himself that the new lift still has to offer after a swap: the engine's own count for it is what was planned minus what is done. */
export function extraAfterSwap(b: SessionBlockView, extra: number): number {
  const left = Math.max(0, workSetTotal(b, extra) - workDone(b));
  return Math.max(0, left - Math.max(1, (b.prefill.of ?? 0) - workDone(b)));
}
/** "Set 2" as the chips count it: warm-ups have no number. */
export function setTitle(b: SessionBlockView, s: { setNo: number; setType: string }): string {
  if (s.setType === "warmup") return "Warm-up";
  return `Set ${new Set(b.sets.filter((x) => x.setType !== "warmup" && x.setNo < s.setNo).map((x) => x.setNo)).size + 1}`;
}
/** Swapped away after some sets: these stay, the rest is done with the new lift, so nothing should lead back here. */
export function swappedAway(blocks: SessionBlockView[], k: number): boolean {
  const b = blocks[k];
  if (!b?.sets.length) return false;
  if (b.routineExerciseId) return blocks.slice(k + 1).some((x) => x.routineExerciseId === b.routineExerciseId);
  return blocks[k + 1] != null && b.snapshot?.plannedSets != null && workDone(b) >= b.snapshot.plannedSets;
}
/** "Your 3 Bench Press sets are kept." */
export function keptText(name: string, sets: number, warmups: number): string {
  if (sets > 1) return `Your ${sets} ${name} sets are kept.`;
  if (sets === 1) return `Your ${name} set is kept.`;
  return `Your ${name} warm-up${warmups > 1 ? "s are" : " is"} kept.`;
}
export const workDone = (b: SessionBlockView) => groupSets(b.sets).filter((g) => !g.warm).length;

/** Current side to log for a unilateral block: right when the last working group has only a left set. */
export function nextSide(b: SessionBlockView, unilateral: boolean, first: "left" | "right" = "left"): { side: SetSide | null; setNo: number | null } {
  if (!unilateral) return { side: null, setNo: null };
  const g = groupSets(b.sets.filter((s) => s.setType !== "warmup")).at(-1);
  if (g && g.sets.length === 1 && g.sets[0]!.side === first) return { side: first === "left" ? "right" : "left", setNo: g.no };
  return { side: first, setNo: null };
}

/** Display values for the next set: warm-up head, else engine prefill (RIR source included). */
export function baseValues(b: SessionBlockView, unit: WeightUnit, du: "km" | "mi", warmHead: WarmSet | null, side: SetSide | null): LoggerValues {
  if (warmHead) return { weight: kgToUnit(warmHead.weightKg, unit), reps: warmHead.reps };
  const p = b.prefill;
  const v: LoggerValues = { weight: kgToUnit(p.weightKg, unit), reps: p.reps, time: p.durationSec, distance: mToDist(p.distanceM, du), rir: p.rir };
  if (side === "right") {
    const g = b.ghost[Math.min(workDone(b), Math.max(0, b.ghost.length - 1))];
    const o = g?.otherSide;
    if (o) { v.reps = o.reps ?? v.reps; v.rir = o.rir ?? v.rir; }
  }
  return v;
}

export function setInput(values: LoggerValues, fields: FieldKey[], unit: WeightUnit, du: "km" | "mi", o: { warm: boolean; side: SetSide | null; plannedRir: [number | null, number | null] }): NewSetInput {
  const rir = fields.includes("rir") ? values.rir ?? null : null;
  return {
    weightKg: fields.includes("weight") ? unitToKg(values.weight ?? null, unit) : null,
    reps: fields.includes("reps") ? values.reps ?? null : null,
    durationSec: fields.includes("time") ? values.time ?? null : null,
    distanceM: fields.includes("distance") ? distToM(values.distance, du) : null,
    rir, setType: o.warm ? "warmup" : "normal", side: o.side,
    plannedRirMin: o.plannedRir[0], plannedRirMax: o.plannedRir[1],
  };
}

export function validate(values: LoggerValues, fields: FieldKey[]): string | null {
  if (fields.includes("weight") && values.weight == null) return "Add a weight to log this set";
  if (fields.includes("reps") && !(values.reps != null && values.reps > 0)) return "Add reps to log this set";
  if (fields.includes("time") && !(values.time != null && values.time > 0)) return "Add a time to log this set";
  if (fields.includes("distance") && !(values.distance != null && values.distance > 0)) return "Add a distance to log this set";
  return null;
}

/** Best working set's estimated max (kg). Same rule as the engine (`domain/e1rm.rs`): reps to spare count as reps, over 10 in total is no estimate, nearest 0.5. */
export function bestE1rmKg(b: SessionBlockView): number | null {
  let best: number | null = null;
  for (const s of b.sets) {
    if (s.setType === "warmup" || !s.weightKg || !s.reps) continue;
    const lo = s.rirMin ?? s.rirMax, hi = s.rirMax ?? s.rirMin;
    const total = s.reps + (lo != null && hi != null ? (lo + hi) / 2 : s.rir ?? 0);
    if (total > 10) continue;
    const e = (s.weightKg * 36) / (37 - total);
    if (best == null || e > best) best = e;
  }
  return best == null ? null : Math.round(best * 2) / 2;
}
export function avgRest(b: SessionBlockView): number | null {
  const r = b.sets.map((s) => s.restSec).filter((x): x is number => x != null && x > 0);
  return r.length ? Math.round(r.reduce((a, c) => a + c, 0) / r.length) : null;
}

export function sessionProgress(view: SessionView) {
  let done = 0, total = 0;
  for (const b of view.blocks) { const d = workDone(b); done += d; total += Math.max(workSetTotal(b, 0), d); }
  return { done, total };
}
