import { averageConfidence, cohensDSe, conditionConfidence, confidenceLevel, dropConfidence, liftClaim, liftConfidence, normalCdf, sessionsTrendConfidence, tCdf, trendConfidence, volumeConfidence } from "../../../../packages/core/src/domain/confidence";
import type { Rng } from "../rng";
import { randSessions } from "./stall";
import { randPoints } from "./progression";
import { comparableSessions, liftStatus } from "../../../../packages/core/src/domain/stall";

const DAY = 86_400_000;
const series = (n: number, rise: number, noise: number) => Array.from({ length: n }, (_, i) => ({ day: i * 3, e1rm: (100 + rise * i) * (1 + noise * (i % 2 === 0 ? 1 : -1)) }));
const asC = (pts: { day: number; e1rm: number }[]) => pts.map((p, i) => ({ sessionId: `s${i}`, at: p.day * DAY, e1rm: p.e1rm }));
const STATES = ["insufficient", "progressing", "holding", "stalled", "dropped", "restart"] as const;
const CLAIMS = ["up", "down", "flat"] as const;

export default (r: Rng) => {
  const f = { normalCdf: [] as any[], tCdf: [] as any[], confidenceLevel: [] as any[], trendConfidence: [] as any[], sessionsTrendConfidence: [] as any[], dropConfidence: [] as any[], cohensDSe: [] as any[], conditionConfidence: [] as any[], volumeConfidence: [] as any[], averageConfidence: [] as any[], liftClaim: [] as any[], liftConfidence: [] as any[] };
  const add = (k: keyof typeof f, input: unknown, output: unknown) => f[k].push({ input, output });
  // TS test inputs
  for (const z of [0, 1.96, -1]) add("normalCdf", z, normalCdf(z));
  for (const [t, nu] of [[2, 3], [2, 30], [2, 200], [0, 5]]) add("tCdf", [t, nu], tCdf(t, nu));
  for (const [n, rise, noise] of [[1, 2, 0], [3, 3, 0], [3, 1, 0.01], [7, 1, 0.01], [20, 1, 0.01], [20, 5, 0], [7, 1.5, 0.005], [7, 1.5, 0.06], [12, 0, 0.01], [6, 1, 0.03], [3, 1, 0.02]])
    for (const c of CLAIMS) add("trendConfidence", [series(n, rise, noise), c], trendConfidence(series(n, rise, noise), c));
  const T1 = [97, 97.5, 98.5, 93, 93.5, 92.5, 87].map((w, i) => ({ day: i * 3, e1rm: w * 1.2 }));
  for (const c of CLAIMS) add("trendConfidence", [T1, c], trendConfidence(T1, c));
  for (const st of STATES) for (const [n, rise, noise] of [[1, 1, 0], [2, 15, 0], [8, 0, 0.01], [5, 5, 0]]) {
    const w = asC(series(n, rise, noise)); add("liftClaim", [w, st], liftClaim(w, st)); add("liftConfidence", [w, st], liftConfidence(w, st));
  }
  for (const noise of [0.002, 0.07, 0.02]) for (const latest of [98.5, 100, 80]) {
    const w = asC([...series(6, 0, noise), { day: 18, e1rm: latest }]); add("dropConfidence", w, dropConfidence(w));
  }
  add("dropConfidence", asC(series(3, 0, 0)), dropConfidence(asC(series(3, 0, 0))));
  for (const n of [3, 5, 10, 20]) add("conditionConfidence", { nHigh: n, nLow: n, effectSize: 0.9, q: 0.001, conditionName: "Sleep" }, conditionConfidence({ nHigh: n, nLow: n, effectSize: 0.9, q: 0.001, conditionName: "Sleep" }));
  for (const v of [[5], [12], [25], [8, 9, 12, 11], [], [0, 0]]) add("volumeConfidence", [v, null], volumeConfidence(v));

  for (let i = 0; i < 300; i++) {
    const z = r.float(-6, 6); add("normalCdf", z, normalCdf(z));
    const t = r.float(-8, 8), nu = r.pick([1, 2, 3, 5, 10, 50, r.float(0.5, 100)]); add("tCdf", [t, nu], tCdf(t, nu));
    const pctv = r.float(0, 100); add("confidenceLevel", pctv, confidenceLevel(pctv));
    const pts = randPoints(r, 25);
    const claim = r.pick(CLAIMS);
    add("trendConfidence", [pts, claim], trendConfidence(pts, claim));
    const ss = comparableSessions(randSessions(r, 20));
    add("sessionsTrendConfidence", [ss, claim], sessionsTrendConfidence(ss, claim));
    add("dropConfidence", ss, dropConfidence(ss));
    const st = r.chance(0.6) ? liftStatus(ss).state : r.pick(STATES);
    add("liftClaim", [ss, st], liftClaim(ss, st));
    add("liftConfidence", [ss, st], liftConfidence(ss, st));
    const n1 = r.int(1, 30), n2 = r.int(1, 30), d = r.float(-3, 3);
    add("cohensDSe", [n1, n2, d], cohensDSe(n1, n2, d));
    const o = { nHigh: n1, nLow: n2, effectSize: d, q: r.pick([0, 0.001, 0.05, 0.5, 1, r.float(0, 1.2)]), conditionName: r.pick(["Sleep", "Carbs", "Stress"]) };
    add("conditionConfidence", o, conditionConfidence(o));
    const wk = Array.from({ length: r.int(0, 12) }, () => r.pick([r.int(0, 30), r.float(5, 25)]));
    const band = r.chance(0.8) ? null : [r.pick([8, 10, 12]), r.pick([16, 20, 24])];
    add("volumeConfidence", [wk, band], band ? volumeConfidence(wk, band as any) : volumeConfidence(wk));
    const scores = Array.from({ length: r.int(0, 4) }, () => ({ pct: r.int(1, 99) }));
    add("averageConfidence", scores, averageConfidence(scores as any));
  }
  return f;
};
