import { isOutlier, robustTrend } from "../../../../packages/core/src/domain/progression";
import type { Rng } from "../rng";

export function randPoints(r: Rng, maxN = 14) {
  const n = r.int(0, maxN);
  const base = r.pick([50, 100, 150, 220]);
  const mode = r.int(0, 4);
  let day = r.int(0, 50);
  return Array.from({ length: n }, (_, i) => {
    day += r.pick([1, 2, 3, 3.5, 7, 0]);
    let e = mode === 0 ? base : mode === 1 ? base + i * r.float(0, 6) : mode === 2 ? base - i * r.float(0, 6) : mode === 3 ? base * (1 + r.float(-0.1, 0.1)) : base + i * 2;
    if (r.chance(0.08)) e *= r.pick([5, 0.1, 10]);
    return { day, e1rm: e };
  });
}

export default (r: Rng) => {
  const f = { isOutlier: [] as any[], robustTrend: [] as any[] };
  const add = (k: keyof typeof f, input: unknown, output: unknown) => f[k].push({ input, output });
  const w6 = (fn: (i: number) => number) => [0, 7, 14, 21, 28, 35].map((d, i) => ({ day: d, e1rm: fn(i) }));
  const tests = [
    [{ day: 0, e1rm: 100 }], [{ day: 0, e1rm: 100 }, { day: 7, e1rm: 110 }],
    w6((i) => 100 + i * 5), w6((i) => 200 - i * 8), w6((i) => 100 + i * 1.2),
    [{ day: 0, e1rm: 100 }, { day: 7, e1rm: 104 }, { day: 14, e1rm: 1000 }, { day: 21, e1rm: 108 }, { day: 28, e1rm: 112 }, { day: 35, e1rm: 116 }],
    [], [{ day: 1, e1rm: 100 }, { day: 1, e1rm: 120 }], [{ day: 0, e1rm: 0 }, { day: 5, e1rm: 0 }],
  ];
  for (const p of tests) { add("robustTrend", [p, null], robustTrend(p)); }
  add("isOutlier", [[20, 21, 19, 22, 20, 158], 158, null], isOutlier([20, 21, 19, 22, 20, 158], 158));
  add("isOutlier", [[20, 21, 19, 22, 20], 21, null], isOutlier([20, 21, 19, 22, 20], 21));
  for (let i = 0; i < 400; i++) {
    const p = randPoints(r);
    const band = r.chance(0.7) ? null : r.pick([5, 10, 2.5, 20, 0]);
    add("robustTrend", [p, band], band == null ? robustTrend(p) : robustTrend(p, band));
    const vals = Array.from({ length: r.int(0, 9) }, () => r.pick([r.int(0, 30), r.float(15, 25), 20, 158]));
    const v = r.chance(0.5) && vals.length ? r.pick(vals) : r.pick([20, 158, 0, 22.5, -50]);
    const th = r.chance(0.7) ? null : r.pick([1, 2, 3, 5, 8]);
    add("isOutlier", [vals, v, th], th == null ? isOutlier(vals, v) : isOutlier(vals, v, th));
  }
  return f;
};
