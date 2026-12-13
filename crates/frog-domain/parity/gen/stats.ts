import { bhAdjust, cohensD, detrend, mean, permutationP } from "../../../../packages/core/src/findings/stats";
import type { Rng } from "../rng";

const arr = (r: Rng, lo = 0, hi = 12) => {
  const n = r.int(lo, hi);
  const kind = r.int(0, 3);
  return Array.from({ length: n }, () => (kind === 0 ? r.int(0, 10) : kind === 1 ? r.float(90, 130) : kind === 2 ? r.pick([5, 5, 6]) : r.float(-3, 3)));
};

export default (r: Rng) => {
  const f = { mean: [] as any[], cohensD: [] as any[], permutationP: [] as any[], detrend: [] as any[], bhAdjust: [] as any[] };
  const add = (k: keyof typeof f, input: unknown, output: unknown) => f[k].push({ input, output });
  // TS test inputs verbatim
  for (const [a, b] of [[[10, 11, 12], [10, 11, 12]], [[1, 2, 3, 4, 5], [3, 4, 5, 6, 7]], [[1], [1, 2]], [[2, 2], [2, 2]]]) add("cohensD", [a, b], cohensD(a, b));
  for (const [a, b] of [[[1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6]], [[1, 2, 3, 4, 5, 6], [20, 21, 22, 23, 24, 25]], [[1, 2, 3], [4, 5, 9]]]) add("permutationP", [a, b, null, null], permutationP(a, b));
  add("bhAdjust", [0.01, 0.04, 0.03].slice(), bhAdjust([0.01, 0.04, 0.03]));
  const dt = [0, 1, 2, 3, 4].map((d) => ({ day: d, value: 100 + 2 * d }));
  add("detrend", dt, detrend(dt));
  for (let i = 0; i < 300; i++) {
    const xs = arr(r, 1, 10); add("mean", xs, mean(xs));
    const a = arr(r, 0, 12), b = arr(r, 0, 12);
    add("cohensD", [a, b], cohensD(a, b));
    const a2 = arr(r, 1, 10), b2 = arr(r, 1, 10);
    const iters = r.pick([null, 50, 200, 2000]), seed = r.pick([null, 0, 1, 7, 12345, 4294967295]);
    add("permutationP", [a2, b2, iters, seed], permutationP(a2, b2, iters ?? undefined, seed ?? undefined));
    const pts = Array.from({ length: r.int(0, 12) }, (_, j) => ({ day: r.chance(0.1) ? 5 : j * r.pick([1, 3, 3.5]) + r.int(0, 3), value: r.float(80, 140) }));
    add("detrend", pts, detrend(pts));
    const ps = Array.from({ length: r.int(0, 10) }, () => r.pick([r.float(0, 1), 0.01, 0.05, 0.05, 1, 0]));
    add("bhAdjust", ps, bhAdjust(ps));
  }
  return f;
};
