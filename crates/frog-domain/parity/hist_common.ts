// Shared random history builders for records/stats parity generators.
import type { Rng } from "./rng";
export const DAY = 86_400_000;
export const TYPES = ["weight_reps", "bodyweight_reps", "weighted_bodyweight", "assisted_bodyweight", "duration", "weight_duration", "distance_duration", "weight_distance", "bogus_type"];
export const MK = ["pecs", "triceps", "front-delts", "quads", "glutes", "hamstrings", "lats", "biceps", "abs", "calves", "side-delts"];
export const TIERS = ["S", "A", "B", "C", null];
export function randSet(r: Rng, setNo: number) {
  const n = (p: number, f: () => number) => (r.chance(p) ? f() : null);
  const s: any = {
    setType: r.pick(["normal", "normal", "normal", "warmup", "failure", "drop"]),
    weightKg: n(0.85, () => r.pick([0, 20, 40, 60, 62.5, 80, 100, 120, r.float(5, 200)])),
    reps: n(0.85, () => r.pick([0, 1, 3, 5, 5, 8, 10, 12, 15, 20, 30, 40])),
    durationSec: n(0.2, () => r.pick([0, 30, 60, 90, r.int(5, 400)])),
    distanceM: n(0.15, () => r.pick([0, 400, 1000, 5000, r.int(50, 8000)])),
    setNo,
    side: r.chance(0.2) ? r.pick(["left", "right"]) : null,
  };
  if (r.chance(0.3)) s.rir = r.pick([0, 1, 2, 3, 5, null]);
  if (r.chance(0.12)) s.rirMin = r.pick([0, 1, 2]);
  if (r.chance(0.12)) s.rirMax = r.pick([1, 2, 3]);
  if (r.chance(0.1)) s.rpe = r.pick([6, 8, 9, 10]);
  return s;
}
export function randHistory(r: Rng, now: number, nSessions: number, exIds: string[], spanDays = 400, types: string[] = TYPES) {
  const out: any[] = [];
  const et: Record<string, string> = {};
  for (const id of exIds) et[id] = r.pick(types);
  for (let i = 0; i < nSessions; i++) {
    const startedAt = now - r.int(-3, spanDays) * DAY - r.int(0, DAY - 1);
    const exercises = Array.from({ length: r.int(0, 4) }, () => {
      const id = r.pick(exIds);
      const sets = Array.from({ length: r.int(0, 6) }, (_, k) => randSet(r, r.chance(0.2) ? 0 : k));
      return { exerciseId: id, exerciseType: et[id], sets };
    });
    const s: any = { sessionId: `s${i}`, startedAt, exercises };
    if (r.chance(0.8)) { s.endedAt = startedAt + r.int(600_000, 7_200_000); s.pausedMs = r.chance(0.5) ? r.int(0, 600_000) : undefined; }
    out.push(s);
  }
  if (r.chance(0.5)) out.sort(() => r.next() - 0.5); // any order
  return out;
}
export function randMuscles(r: Rng, exIds: string[]) {
  const m: Record<string, { targets: any }> = {};
  for (const id of exIds) {
    if (r.chance(0.15)) { m[id] = { targets: r.chance(0.5) ? null : [] }; continue; }
    const n = r.int(1, 3);
    const ks = [...MK].sort(() => r.next() - 0.5).slice(0, n);
    m[id] = { targets: ks.map((k, i) => ({ muscle: k, tier: r.pick(TIERS), ...(r.chance(0.2) ? { role: r.pick(["primary", "secondary"]) } : {}) })) };
  }
  return m;
}
export const toMap = (o: Record<string, any>) => new Map(Object.entries(o));
