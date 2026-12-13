import { brzycki, e1rmOfSet, e1rmSet, epley, rirFromRpe, rirMidpoint, roundE1rmDisplay, sessionE1rm } from "../../../../packages/core/src/domain/e1rm";
import { rirRange } from "../../../../packages/core/src/domain/rir";
import type { Rng } from "../rng";

// `null` stands for undefined/absent in inputs; outputs go through JSON.
const num = (r: Rng) => r.pick([0, -1, 1, 2.5, 5, 8, 10, 12, 36, 37, r.float(0, 200), r.int(1, 15), r.int(0, 300) / 2]);
const maybe = (r: Rng, f: () => number) => (r.chance(0.2) ? null : f());
const effort = (r: Rng) => {
  const k = r.int(0, 3);
  if (k === 0) return null;
  if (k === 1) return r.pick([0, 1, 2, 3, 1.5, -1, 12]);
  const o: Record<string, number | null> = {};
  for (const f of ["rir", "rirMin", "rirMax", "rpe"]) if (r.chance(0.4)) o[f] = r.chance(0.1) ? null : r.pick([0, 1, 2, 3, 0.5, 5, 7, 8, 9.5, 10]);
  return o;
};

export default (r: Rng) => {
  const f = {
    brzycki: [] as any[], e1rmSet: [] as any[], e1rmOfSet: [] as any[], epley: [] as any[], rirFromRpe: [] as any[],
    rirMidpoint: [] as any[], roundE1rmDisplay: [] as any[], sessionE1rm: [] as any[], rirRange: [] as any[],
  };
  const add = (k: keyof typeof f, input: unknown, output: unknown) => f[k].push({ input, output });
  // TS test inputs verbatim
  for (const [l, t] of [[100, 1], [100, 5], [100, 10], [0, 5], [100, 0], [100, 37]]) add("brzycki", [l, t], brzycki(l, t));
  for (const [w, rp, e] of [[100, 8, 2], [100, 9, 2], [100, 12, 0], [100, 5, null], [100, 5, { rirMin: 1, rirMax: 2 }], [100, 5, { rpe: 8 }], [100, 5, { rir: 1, rpe: 8 }], [0, 5, 2], [100, 0, 2], [null, 5, 2], [100, 6, 2], [102.5, 5, 2], [90, 5, 2]] as any[])
    add("e1rmSet", [w, rp, e], e1rmSet(w, rp, e));
  for (let i = 0; i < 400; i++) {
    const l = num(r), t = num(r) + (r.chance(0.5) ? 0 : r.float(0, 3));
    add("brzycki", [l, t], brzycki(l, t));
    const w = maybe(r, () => num(r)), rp = maybe(r, () => num(r)), e = effort(r);
    add("e1rmSet", [w, rp, e], e1rmSet(w, rp, e));
    const row = { weightKg: w, reps: rp, ...(typeof e === "object" && e ? e : {}) };
    add("e1rmOfSet", row, e1rmOfSet(row as any));
    add("epley", [l, t], epley(l, t));
    add("rirFromRpe", l, rirFromRpe(l));
    const eo = typeof e === "object" ? e : null;
    add("rirMidpoint", eo, rirMidpoint(eo));
    add("roundE1rmDisplay", l, roundE1rmDisplay(l));
    const sets = Array.from({ length: r.int(0, 5) }, () => e1rmSet(maybe(r, () => num(r)), maybe(r, () => num(r)), effort(r)));
    add("sessionE1rm", sets, sessionE1rm(sets));
    const rr = { rir: maybe(r, () => r.int(0, 4)), rirMin: maybe(r, () => r.int(0, 4)), rirMax: maybe(r, () => r.int(0, 4)) };
    add("rirRange", rr, rirRange(rr));
  }
  add("rirMidpoint", null, rirMidpoint(null)); add("rirMidpoint", {}, rirMidpoint({}));
  return f;
};
