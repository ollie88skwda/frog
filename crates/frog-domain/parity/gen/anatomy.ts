import * as A from "../../../../packages/core/src/domain/anatomy";
import type { Rng } from "../rng";

export default (r: Rng) => {
  const f = {
    tables: [] as any[], regionOf: [] as any[], musclesInRegion: [] as any[], roleAt: [] as any[], primaryMuscles: [] as any[],
    secondaryMuscles: [] as any[], muscleLabel: [] as any[], muscleLabelMatches: [] as any[], jointActionLabel: [] as any[],
    tierRank: [] as any[], ratingsForMuscle: [] as any[], ratingsForExercise: [] as any[], groupByPrimaryMuscle: [] as any[],
  };
  const add = (k: keyof typeof f, input: unknown, output: unknown) => f[k].push({ input, output });
  // Whole-table dump (spot-check of all 718 lines of data).
  add("tables", null, {
    MUSCLES: A.MUSCLES, MUSCLE_REGIONS: A.MUSCLE_REGIONS, MUSCLE_REGION_LABELS: A.MUSCLE_REGION_LABELS,
    MUSCLE_REGION: Object.entries(A.MUSCLE_REGION), JOINT_ACTIONS: A.JOINT_ACTIONS, ACTION_RATINGS: A.ACTION_RATINGS,
    MUSCLE_ALIASES: Object.entries(A.MUSCLE_ALIASES),
  });
  const mk = [...A.MUSCLES.map((m) => m.key), "nope", "", "other"];
  const jk = [...A.JOINT_ACTIONS.map((a) => a.key), "nope", ""];
  const tiers = ["S", "A", "B", "C", null] as const;
  for (const k of mk) {
    add("regionOf", k, A.regionOf(k)); add("muscleLabel", k, A.muscleLabel(k)); add("ratingsForMuscle", k, A.ratingsForMuscle(k));
    for (const q of ["chest", "upper chest", "shoulders", "delts", "front", "pec", "", "zzz", "back", "arms", "lateral", "legs"]) add("muscleLabelMatches", [k, q], A.muscleLabelMatches(k, q));
  }
  for (const k of jk) add("jointActionLabel", k, A.jointActionLabel(k));
  for (const reg of A.MUSCLE_REGIONS) add("musclesInRegion", reg, A.musclesInRegion(reg));
  for (const t of [...tiers, undefined]) add("tierRank", t ?? null, A.tierRank(t));
  const target = () => {
    const t: any = { muscle: r.pick(mk), tier: r.pick(tiers) };
    if (r.chance(0.3)) t.role = r.pick(["primary", "secondary"]);
    return t;
  };
  const targets = () => (r.chance(0.1) ? null : Array.from({ length: r.int(0, 4) }, target));
  for (let i = 0; i < 300; i++) {
    const ts = targets();
    add("primaryMuscles", ts, A.primaryMuscles(ts));
    add("secondaryMuscles", ts, A.secondaryMuscles(ts));
    if (ts && ts.length) { const ix = r.int(0, ts.length - 1); add("roleAt", [ts, ix], A.roleAt(ts, ix)); }
    const ex = { jointActions: r.chance(0.1) ? null : Array.from({ length: r.int(0, 4) }, () => r.pick(jk)), muscleTargets: ts };
    add("ratingsForExercise", ex, A.ratingsForExercise(ex));
    const items = Array.from({ length: r.int(0, 7) }, (_, n) => ({ name: `i${n}`, muscleTargets: targets() }));
    add("groupByPrimaryMuscle", items, A.groupByPrimaryMuscle(items));
  }
  return f;
};
