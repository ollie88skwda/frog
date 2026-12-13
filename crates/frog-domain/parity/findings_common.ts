// Shared random FindingsSessionInput generator (helper, not a fixture module: no default export).
import type { Rng } from "./rng";
const DAY = 86_400_000;

export function randSets(r: Rng, exIds: string[], opts: { rich?: boolean } = {}) {
  const sets: any[] = [];
  for (const ex of exIds) {
    if (r.chance(0.12)) continue;
    const base = ex === "ex1" ? 100 : r.pick([40, 60, 80, 140]);
    const n = r.int(1, 4);
    for (let k = 0; k < n; k++) {
      const s: any = { exerciseId: ex, exerciseName: `Name ${ex}`, weightKg: r.chance(0.04) ? null : base + r.int(-3, 8) * 2.5, reps: r.chance(0.04) ? null : r.pick([3, 5, 5, 6, 8, 10, 12, 15]) };
      if (r.chance(0.5)) s.setType = r.pick([null, "warmup", "working", "warmup", "dropset"]);
      if (r.chance(0.35)) s.rir = r.pick([null, 0, 1, 2, 3]);
      if (r.chance(0.25)) { s.rirMin = r.pick([null, 0, 1, 2]); s.rirMax = r.pick([null, 1, 2, 3]); }
      if (r.chance(0.1)) s.rpe = r.pick([null, 7, 8, 9, 10]);
      sets.push(s);
    }
  }
  return sets;
}

export function randSessions(r: Rng, metricIds: string[] = [], maxN = 16) {
  const n = r.int(0, maxN);
  const exIds = ["ex1", "ex2", "ex3"].slice(0, r.int(1, 3));
  let at = r.int(0, 40) * DAY;
  const trend = r.pick([0, 0, 1, 2.5, -1.5]);
  const out: any[] = [];
  const idPool = n > 2 && r.chance(0.1) ? r.int(0, n - 1) : -1;
  for (let i = 0; i < n; i++) {
    at += r.chance(0.07) ? r.pick([14, 20, 30]) * DAY : r.pick([2, 3, 3.5, 7]) * DAY;
    const sets = randSets(r, exIds).map((s) => ({ ...s, weightKg: s.weightKg == null ? null : s.weightKg + trend * i }));
    let cv: any = null;
    if (metricIds.length && !r.chance(0.08)) {
      cv = {};
      for (const m of metricIds) {
        if (r.chance(0.08)) continue;
        cv[m] = r.chance(0.06) ? r.pick(["x", null, true]) : r.chance(0.5) ? r.int(1, 10) : r.float(4, 9);
      }
      if (r.chance(0.2)) {
        // plant an effect
        const eff = r.pick([0, 15]);
        for (const m of metricIds) if (typeof cv[m] === "number" && cv[m] > 6.5) for (const s of sets) if (s.weightKg != null) s.weightKg += eff;
      }
    }
    out.push({ sessionId: i === idPool ? "dup" : `s${i}`, startedAt: at, conditionValues: cv, sets });
  }
  if (r.chance(0.2)) out.reverse();
  return out;
}
