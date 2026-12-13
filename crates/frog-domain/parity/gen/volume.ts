import { countSets, groupSetsBySetNo, sessionSetCount, sessionVolumeKg, setVolumeKg } from "../../../../packages/core/src/domain/volume";
import { EXERCISE_TYPES } from "../../../../packages/core/src/domain/exercise-types";
import type { Rng } from "../rng";

export default (r: Rng) => {
  const f = { setVolumeKg: [] as any[], sessionVolumeKg: [] as any[], countSets: [] as any[], sessionSetCount: [] as any[], groupSetsBySetNo: [] as any[] };
  const add = (k: keyof typeof f, input: unknown, output: unknown) => f[k].push({ input, output });
  const nn = (x: () => number) => (r.chance(0.2) ? null : r.pick([0, 1, 5, 8, 10, 20, 30, 100, r.float(0, 150), r.int(0, 20)]));
  const bw = () => r.pick([null, 0, 70, 80, 95.5, r.float(50, 120)]);
  const vset = () => {
    const s: any = { weightKg: nn(() => 0), reps: nn(() => 0) };
    if (r.chance(0.7)) s.setType = r.pick(["normal", "warmup", "failure", "drop"]);
    if (r.chance(0.7)) s.completed = r.chance(0.8);
    return s;
  };
  const cset = (setNo: number) => {
    const s: any = { setNo, side: r.pick([null, "left", "right", undefined]) };
    if (r.chance(0.7)) s.setType = r.pick(["normal", "warmup", "failure"]);
    if (r.chance(0.7)) s.completed = r.chance(0.8);
    return s;
  };
  // TS tests verbatim
  for (const [t, s, b] of [["weight_reps", { weightKg: 100, reps: 5 }, 80], ["bodyweight_reps", { weightKg: null, reps: 10 }, 80], ["bodyweight_reps", { weightKg: null, reps: 10 }, null],
    ["weighted_bodyweight", { weightKg: 20, reps: 5 }, 80], ["assisted_bodyweight", { weightKg: 30, reps: 8 }, 80], ["assisted_bodyweight", { weightKg: 100, reps: 8 }, 80],
    ["duration", { weightKg: null, reps: null }, 80], ["weight_duration", { weightKg: 20, reps: null }, 80], ["weight_distance", { weightKg: 20, reps: null }, 80]] as any[])
    add("setVolumeKg", [t, s, b], setVolumeKg(t, s, b));
  const blocks = [{ exerciseType: "weight_reps", sets: [{ weightKg: 60, reps: 10, setType: "warmup", completed: true, setNo: 0 }, { weightKg: 100, reps: 5, setType: "normal", completed: true, setNo: 1 }, { weightKg: 100, reps: 5, setType: "normal", completed: false, setNo: 2 }] }] as any[];
  add("sessionVolumeKg", [blocks, null, null], sessionVolumeKg(blocks, null));
  for (const o of [{ includeWarmups: true }, { includeWarmups: false }]) {
    add("sessionVolumeKg", [blocks, null, o], sessionVolumeKg(blocks, null, o));
  }
  add("sessionSetCount", [[blocks[0]], null], sessionSetCount([blocks[0]]));
  add("sessionSetCount", [[blocks[0]], { includeWarmups: false }], sessionSetCount([blocks[0]], { includeWarmups: false }));
  for (let i = 0; i < 400; i++) {
    const t = r.pick(EXERCISE_TYPES), s = vset(), b = bw();
    add("setVolumeKg", [t, s, b], setVolumeKg(t, s, b));
    const bl = Array.from({ length: r.int(0, 3) }, () => ({ exerciseType: r.pick(EXERCISE_TYPES), sets: Array.from({ length: r.int(0, 5) }, vset) }));
    const o = r.pick([null, { includeWarmups: true }, { includeWarmups: false }]);
    add("sessionVolumeKg", [bl, b, o], o ? sessionVolumeKg(bl as any, b, o) : sessionVolumeKg(bl as any, b));
    const n = r.int(0, 8);
    const cs = Array.from({ length: n }, () => cset(r.int(0, 4)));
    add("countSets", [cs, o], o ? countSets(cs, o) : countSets(cs));
    add("groupSetsBySetNo", cs, groupSetsBySetNo(cs));
    const cb = Array.from({ length: r.int(0, 3) }, () => ({ sets: Array.from({ length: r.int(0, 5) }, () => cset(r.int(0, 3))) }));
    add("sessionSetCount", [cb, o], o ? sessionSetCount(cb, o) : sessionSetCount(cb));
  }
  return f;
};
