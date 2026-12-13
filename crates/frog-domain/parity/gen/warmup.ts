import { DEFAULT_WARMUP_METHOD, DEFAULT_WARMUP_ROUNDING, LATER_LIFT_WARMUP_METHOD, warmupPlan, warmupSets } from "../../../../packages/core/src/domain/warmup";
import type { Rng } from "../rng";
export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = { warmupSets: [], warmupPlan: [], constants: [{ input: null, output: [DEFAULT_WARMUP_METHOD, LATER_LIFT_WARMUP_METHOD, DEFAULT_WARMUP_ROUNDING] }] };
  const w = () => r.pick([0, -5, 4, 30, 100, 142.5, 60, 2.4, r.float(0, 300), r.int(0, 600) / 2]);
  const method = () => r.pick([null, DEFAULT_WARMUP_METHOD, [{ pct: 0.5, reps: 5 }], [], [{ pct: 0.3, reps: 10 }, { pct: 0.55, reps: 6 }, { pct: 0.85, reps: 1 }]]);
  const rounding = () => r.pick([null, DEFAULT_WARMUP_ROUNDING, { barbellStepKg: 5, dumbbellStepKg: 1 }, { barbellStepKg: 1.25, dumbbellStepKg: 0.5 }]);
  const eq = () => r.pick([null, "dumbbell", "barbell", "machine", ""]);
  // TS tests verbatim
  f.warmupSets.push({ input: [100, null, null, null], output: warmupSets(100) });
  f.warmupSets.push({ input: [30, [{ pct: 0.5, reps: 5 }], DEFAULT_WARMUP_ROUNDING, "dumbbell"], output: warmupSets(30, [{ pct: 0.5, reps: 5 }], DEFAULT_WARMUP_ROUNDING, "dumbbell") });
  f.warmupSets.push({ input: [4, [{ pct: 0.4, reps: 8 }], null, null], output: warmupSets(4, [{ pct: 0.4, reps: 8 }]) });
  f.warmupSets.push({ input: [0, null, null, null], output: warmupSets(0) });
  for (let i = 0; i < 250; i++) {
    const x = w(), m = method(), ro = rounding(), e = eq();
    f.warmupSets.push({ input: [x, m, ro, e], output: warmupSets(x, m ?? undefined, ro ?? undefined, e) });
    const role = r.pick(["first_heavy", "later_main", "isolation"] as const);
    f.warmupPlan.push({ input: [x, role, m, ro, e], output: warmupPlan(x, role, m ?? undefined, ro ?? undefined, e) });
  }
  return f;
};
