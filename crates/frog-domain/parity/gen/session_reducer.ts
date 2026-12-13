import { ghostFor, reducer } from "../../../../packages/core/src/domain/session-reducer";
import type { Rng } from "../rng";

export default (r: Rng) => {
  const f = { reducer: [] as any[], ghostFor: [] as any[] };
  const add = (k: keyof typeof f, input: unknown, output: unknown) => f[k].push({ input, output });
  const nv = () => (r.chance(0.2) ? null : r.pick([0, 5, 60, 100, 2.5, r.int(1, 12)]));
  const draft = (): any => {
    const s: any = { weightKg: nv(), reps: nv() };
    if (r.chance(0.3)) s.durationSec = nv();
    if (r.chance(0.2)) s.distanceM = nv();
    if (r.chance(0.3)) s.setType = r.pick(["normal", "warmup", "failure", "drop"]);
    return s;
  };
  const patch = (): any => {
    const p: any = {};
    for (const k of ["weightKg", "reps", "durationSec", "distanceM"]) if (r.chance(0.35)) p[k] = nv();
    if (r.chance(0.3)) p.setType = r.pick(["normal", "warmup", "failure", "drop"]);
    return p;
  };
  // TS tests verbatim
  let s = reducer({ sets: [] }, { type: "addSet" });
  add("reducer", [{ sets: [] }, { type: "addSet" }], s);
  const a = { type: "editSet", index: 0, patch: { weightKg: 100, reps: 8 } } as const;
  add("reducer", [s, a], reducer(s, a));
  const st = { sets: [{ weightKg: 100, reps: 8 }, { weightKg: 100, reps: 7 }] };
  add("reducer", [st, { type: "removeSet", index: 0 }], reducer(st, { type: "removeSet", index: 0 }));
  const prev = [{ weightKg: 85, reps: 9 }, { weightKg: 85, reps: 8 }];
  for (const i of [1, 5, 0]) add("ghostFor", [prev, i], ghostFor(prev, i));
  add("ghostFor", [[], 0], ghostFor([], 0));
  for (let i = 0; i < 400; i++) {
    const state = { sets: Array.from({ length: r.int(0, 5) }, draft) };
    const k = r.int(0, 3);
    const idx = r.pick([0, 1, 2, 3, 5, -1, -2, -9, r.int(0, 6)]);
    const act: any =
      k === 0 ? (r.chance(0.5) ? { type: "addSet" } : { type: "addSet", set: patch() })
      : k === 1 ? { type: "insertSets", index: idx, sets: Array.from({ length: r.int(0, 3) }, draft) }
      : k === 2 ? { type: "editSet", index: idx, patch: patch() }
      : { type: "removeSet", index: idx };
    add("reducer", [state, act], reducer(state, act));
    const pv = Array.from({ length: r.int(0, 4) }, draft), gi = r.int(0, 6);
    add("ghostFor", [pv, gi], ghostFor(pv, gi));
  }
  return f;
};
