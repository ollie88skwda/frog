import { bodyweightAverage7d, roundBodyweightDisplay, weeklyBodyweightRatePct } from "../../../../packages/core/src/domain/bodyweight";
import type { Rng } from "../rng";
const DAY = 86_400_000;
export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = { bodyweightAverage7d: [], weeklyBodyweightRatePct: [], roundBodyweightDisplay: [] };
  const NOW = Date.UTC(2026, 10, 12, 12);
  const e = (d: number, kg: number) => ({ at: NOW - d * DAY, kg });
  const week = (s: number, kg: number) => [0, 1, 2, 3].map((i) => e(s + i, kg));
  const both = (a: any, t: number) => { f.bodyweightAverage7d.push({ input: [a, t], output: bodyweightAverage7d(a, t) }); f.weeklyBodyweightRatePct.push({ input: [a, t], output: weeklyBodyweightRatePct(a, t) }); };
  both([e(0, 80), e(1, 80.4), e(3, 79.6), e(5, 80)], NOW);
  both([e(0, 80), e(1, 80), e(2, 80)], NOW);
  both([e(7, 100), e(0, 80), e(1, 80), e(2, 80), e(3, 80)], NOW);
  both([...week(0, 79.2), ...week(7.5, 80)], NOW);
  both(week(0, 80), NOW);
  both([...week(0, 79), ...week(7.5, 80).slice(0, 3)], NOW);
  both([...week(0, 5), ...week(7.5, 0)], NOW);
  for (let i = 0; i < 300; i++) {
    const n = r.int(0, 20);
    const a = Array.from({ length: n }, () => ({ at: NOW - r.pick([r.int(0, 15) * DAY, r.float(0, 15) * DAY, 7 * DAY, 14 * DAY, 0, -DAY]), kg: r.pick([80, 0, r.float(60, 100), r.int(70, 90)]) }));
    both(a, r.pick([NOW, NOW - 3 * DAY, NOW + 2 * DAY]));
  }
  for (const k of [80.04, 80.05, 80.06, 0, -0.04, -0.05, 79.95]) f.roundBodyweightDisplay.push({ input: k, output: roundBodyweightDisplay(k) });
  for (let i = 0; i < 100; i++) { const k = r.float(-5, 200); f.roundBodyweightDisplay.push({ input: k, output: roundBodyweightDisplay(k) }); }
  return f;
};
