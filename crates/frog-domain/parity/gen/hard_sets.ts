import * as H from "../../../../packages/core/src/domain/hard-sets";
import type { Rng } from "../rng";

export default (r: Rng) => {
  const f = { isHardSet: [] as any[], hardSetCount: [] as any[], creditsFor: [] as any[], fractionalHardSets: [] as any[], weeklyBand: [] as any[], sessionDirectCheck: [] as any[] };
  const add = (k: keyof typeof f, input: unknown, output: unknown) => f[k].push({ input, output });
  const MK = ["pecs", "triceps", "front-delts", "quads", "glutes", "hamstrings", "lats", "biceps", "abs"];
  const tiers = ["S", "A", "B", "C", null];
  const rirv = () => r.pick([0, 1, 2, 3, 4, 5, 6, 0.5, 3.5, 4.5, null]);
  const row = (setNo: number) => {
    const s: any = { setNo };
    if (r.chance(0.35)) s.side = r.pick(["left", "right", null]);
    if (r.chance(0.2)) s.setType = r.pick(["warmup", "normal", "failure", null]);
    if (r.chance(0.15)) s.completed = r.chance(0.5);
    if (r.chance(0.4)) s.rir = rirv();
    if (r.chance(0.25)) s.rirMin = rirv();
    if (r.chance(0.25)) s.rirMax = rirv();
    if (r.chance(0.2)) s.rpe = r.pick([6, 7, 8, 9, 10, null]);
    return s;
  };
  const opts = () => r.pick([undefined, {}, { rirMax: 2 }, { rirMax: 6 }, { rirMax: 3.5 }] as any[]);
  const tgts = () => r.chance(0.12) ? r.pick([null, []]) : Array.from({ length: r.int(1, 4) }, () => { const t: any = { muscle: r.pick(MK), tier: r.pick(tiers) }; if (r.chance(0.3)) t.role = r.pick(["primary", "secondary"]); return t; });
  for (const rir of [4, 5]) add("isHardSet", [{ rir }, null], H.isHardSet({ rir }));
  add("isHardSet", [{}, null], H.isHardSet({}));
  for (const x of [9.5, 10, 19.5, 20]) add("weeklyBand", x, H.weeklyBand(x));
  for (const x of [1, 5, 6]) add("sessionDirectCheck", x, H.sessionDirectCheck(x));
  for (let i = 0; i < 300; i++) {
    const s = row(r.int(0, 3)), o = opts();
    add("isHardSet", [s, o ?? null], H.isHardSet(s, o));
    const rows = Array.from({ length: r.int(0, 7) }, () => row(r.int(0, 4)));
    const o2 = opts();
    add("hardSetCount", [rows, o2 ?? null], H.hardSetCount(rows, o2));
    const t = tgts();
    add("creditsFor", t, H.creditsFor(t));
    const blocks = Array.from({ length: r.int(0, 4) }, () => ({ targets: tgts(), sets: Array.from({ length: r.int(0, 6) }, () => row(r.int(0, 4))) }));
    const o3 = opts();
    add("fractionalHardSets", [blocks, o3 ?? null], H.fractionalHardSets(blocks, o3));
    const x = r.pick([r.float(0, 30), r.int(0, 25), 9.99, 10, 20, 19.999]);
    add("weeklyBand", x, H.weeklyBand(x));
    const y = r.pick([r.int(0, 8), 1.5, 5.5, 2, 5]);
    add("sessionDirectCheck", y, H.sessionDirectCheck(y));
  }
  return f;
};
