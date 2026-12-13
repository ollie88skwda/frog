import { comparableSessions, effortCheck, liftStatus, median, medianPrev, singleSessionDrop, stallStatus, windowAfterBreak } from "../../../../packages/core/src/domain/stall";
import type { Rng } from "../rng";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 8, 7);

export function randSessions(r: Rng, maxN = 14): any[] {
  const n = r.int(0, maxN);
  const base = r.pick([60, 100, 124.14, 200]);
  const mode = r.int(0, 3);
  let at = T0 + r.int(0, 100) * DAY;
  const out: any[] = [];
  for (let i = 0; i < n; i++) {
    at += r.chance(0.08) ? r.pick([14, 13, 20, 30]) * DAY : r.pick([1, 2, 3, 3.5, 7]) * DAY;
    let e = mode === 0 ? base : mode === 1 ? base * (1 + i * r.float(0, 0.02)) : mode === 2 ? base * (1 + r.float(-0.15, 0.15)) : base + r.int(-3, 3) * 0.2;
    const s: any = { sessionId: `s${i}`, at, e1rm: e };
    if (r.chance(0.15)) s.effortOk = r.chance(0.5);
    if (r.chance(0.2)) s.repRangeKey = r.pick(["5-8", "4-6", null]);
    if (r.chance(0.2)) s.equipmentKey = r.pick(["bb", "db", null]);
    out.push(s);
  }
  if (r.chance(0.3)) out.reverse();
  return out;
}

const mk = (vals: number[], gap = 3) => vals.map((e1rm, i) => ({ sessionId: `s${i}`, at: T0 + i * gap * DAY, e1rm }));

export default (r: Rng) => {
  const f = { median: [] as any[], effortCheck: [] as any[], windowAfterBreak: [] as any[], comparableSessions: [] as any[], medianPrev: [] as any[], singleSessionDrop: [] as any[], stallStatus: [] as any[], liftStatus: [] as any[] };
  const add = (k: keyof typeof f, input: unknown, output: unknown) => f[k].push({ input, output });
  // TS test inputs
  const tests: number[][] = [[100,100,100,100,100,100],[124.14,124.14,120,120,124.14,124.14,108],[100,100,102,102,104,104,106,106],[100,100,100,100,100.6,100.6,100.6],[100,100,100,110,100,110,100],[100,100,100,100,100,100,105],[100.2,100,100,100,100,100.4,100],[100,100,100,100,100,100,100,89],[100,100,100,95],[100,100,100,90],[100,100,100,89.9],[100,100,80],[50,50,50,100,100,100,100,100,100,85],[120,123,124.14,100],[100,100,100,80],[120,120,120,120,100,120,120,120]];
  for (const v of tests) { const s = mk(v); add("singleSessionDrop", s, singleSessionDrop(s)); add("stallStatus", s, stallStatus(s)); add("liftStatus", s, liftStatus(s)); add("windowAfterBreak", s, windowAfterBreak(s)); add("comparableSessions", s, comparableSessions(s)); }
  for (const [s, p] of [[[{ rirMid: 2 }], { rirMin: 0, rirMax: 1 }], [[{ rirMid: 3 }], { rirMin: 0, rirMax: 1 }], [[{ rirMid: 2 }, { rirMid: 2 }], { rirMin: 2, rirMax: 2 }], [[{ rirMid: 4 }], { rirMin: 2, rirMax: 2 }], [[{ rirMid: 5 }], null], [[{ rirMid: null }], { rirMin: 2, rirMax: 2 }]] as any[])
    add("effortCheck", [s, p], effortCheck(s, p));
  add("median", [], median([]));
  for (let i = 0; i < 300; i++) {
    const s = randSessions(r);
    add("windowAfterBreak", s, windowAfterBreak(s));
    add("comparableSessions", s, comparableSessions(s));
    const w = comparableSessions(s);
    add("singleSessionDrop", w, singleSessionDrop(w));
    add("stallStatus", w, stallStatus(w));
    add("liftStatus", s, liftStatus(s));
    const idx = r.int(0, s.length + 1), n = r.int(0, 8);
    add("medianPrev", [s, idx, n], medianPrev(s, idx, n));
    const xs = Array.from({ length: r.int(0, 8) }, () => r.pick([r.int(-5, 5), r.float(0, 100)]));
    add("median", xs, median(xs));
    const sets = Array.from({ length: r.int(0, 5) }, () => ({ rirMid: r.chance(0.2) ? null : r.pick([0, 1, 2, 3, 4, 1.5, 5]) }));
    const planned = r.pick([null, { rirMin: null, rirMax: null }, { rirMin: 2, rirMax: 2 }, { rirMin: 0, rirMax: 1 }, { rirMin: null, rirMax: 3 }, { rirMin: 1, rirMax: null }, { rirMin: 1, rirMax: 2 }]);
    add("effortCheck", [sets, planned], effortCheck(sets, planned));
  }
  return f;
};
