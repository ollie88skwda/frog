// convex/snapshot.ts buildSnapshot + routines:updateValues planner + programs.active, via the real TS (planners extracted verbatim from convex/routines.ts handlers).
import { buildSnapshot } from "../../../../convex/snapshot";
import type { Rng } from "../rng";
const OV = ["plannedLoadKg", "plannedRepsMin", "plannedRepsMax", "plannedRirMin", "plannedRirMax", "plannedSets", "plannedFirstSetMax", "plannedIsDeload", "prescriptionRuleId"] as const;
// The pure core of routines:updateValues (routines.ts:273): for each performed block, matching routine_exercise, matching setNo, skip rep-range sets.
function planUpdateValues(exercises: any[], performed: any[]) {
  const out: any[] = [];
  for (const block of performed) {
    const re = exercises.find((e) => e.id === block.routineExerciseId);
    if (!re) continue;
    for (const s of block.sets) {
      const target = re.sets.find((t: any) => t.setNo === s.setNo);
      if (!target || target.targetRepsMax != null) continue;
      out.push({ id: target.id, targetWeightKg: s.weightKg, targetReps: s.reps, targetDurationSec: s.durationSec, targetDistanceM: s.distanceM });
    }
  }
  return out;
}
// programs:activeProgram (live + first active, rows newest first) and createProgram's deactivate set (updateRows where {active:true}).
const activeProgram = (rows: any[]) => rows.filter((r) => r.deletedAt == null).find((p) => p.active) ?? null;
const toDeactivate = (rows: any[]) => rows.filter((r) => r.active === true).map((r) => r.id);
export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = { buildSnapshot: [], updateValues: [], activeProgram: [], programsToDeactivate: [] };
  const set = (setNo: number, over: Record<string, unknown> = {}) => ({ setNo, setType: "normal", targetWeightKg: null, targetReps: null, targetRepsMax: null, targetRirMin: null, targetRirMax: null, ...over });
  const bs = (sets: any[], o?: any) => f.buildSnapshot.push({ input: [sets, o ?? null], output: buildSnapshot(sets, o ?? undefined) });
  bs([set(0, { setType: "warmup", targetReps: 12 }), set(1, { targetWeightKg: 100, targetReps: 6, targetRepsMax: 8, targetRirMin: 1, targetRirMax: 2 }), set(2, { targetReps: 8 }), set(3, { targetReps: 8, deletedAt: 5 })]);
  bs([]); bs([set(0, { setType: "warmup" })]);
  bs([set(0, { targetReps: 8 })], { plannedLoadKg: 90, plannedIsDeload: true, prescriptionRuleId: "R9", plannedRepsMax: null });
  const rv = () => r.pick([null, 0, 1, 5, 8, 12, 60, 62.5, 100]);
  for (let i = 0; i < 300; i++) {
    const sets = Array.from({ length: r.int(0, 6) }, () => set(r.int(0, 5), { setType: r.pick(["normal", "normal", "warmup", "drop", "failure"]), targetWeightKg: rv(), targetReps: rv(), targetRepsMax: rv(), targetRirMin: r.pick([null, 0, 1, 2]), targetRirMax: r.pick([null, 1, 3]), ...(r.chance(0.2) ? { deletedAt: r.pick([null, 7]) } : {}) }));
    let o: any = null;
    if (r.chance(0.5)) { o = {}; for (const k of OV) if (r.chance(0.4)) o[k] = k === "plannedFirstSetMax" || k === "plannedIsDeload" ? r.pick([true, false, null]) : k === "prescriptionRuleId" ? r.pick(["R1", null]) : r.pick([null, 0, 3, 8, 82.5]); }
    bs(sets, o);
  }
  for (let i = 0; i < 200; i++) {
    const exercises = Array.from({ length: r.int(0, 3) }, (_, b) => ({ id: `re${b}`, sets: Array.from({ length: r.int(0, 4) }, (_, k) => ({ id: `rs${b}_${k}`, setNo: k, targetRepsMax: r.pick([null, null, 10]) })) }));
    const performed = Array.from({ length: r.int(0, 4) }, () => ({ routineExerciseId: r.pick(["re0", "re1", "re2", "reX"]), sets: Array.from({ length: r.int(0, 4) }, () => ({ setNo: r.int(0, 5), weightKg: rv(), reps: rv(), durationSec: rv(), distanceM: rv() })) }));
    f.updateValues.push({ input: [exercises, performed], output: planUpdateValues(exercises, performed) });
  }
  for (let i = 0; i < 60; i++) {
    const rows = Array.from({ length: r.int(0, 5) }, (_, k) => ({ id: `p${k}`, active: r.pick([true, false, true]), deletedAt: r.pick([null, null, 9]), source: "library" }));
    f.activeProgram.push({ input: rows, output: activeProgram(rows) });
    f.programsToDeactivate.push({ input: rows, output: toDeactivate(rows) });
  }
  return f;
};
