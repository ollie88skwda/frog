import { computeStreak, localDateKey, weekStart } from "../../../../packages/core/src/domain/streak";
import type { Rng } from "../rng";
const DAY = 86_400_000;
export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = { localDateKey: [], weekStart: [], computeStreak: [] };
  const MON = new Date(2026, 6, 13, 12).getTime();
  const cs = (s: number[], w: number, n: number) => f.computeStreak.push({ input: [s, w, n], output: computeStreak(s, w, n) });
  f.localDateKey.push({ input: new Date(2026, 0, 2, 8).getTime(), output: localDateKey(new Date(2026, 0, 2, 8).getTime()) });
  f.weekStart.push({ input: [MON, 1], output: weekStart(MON, 1) }, { input: [MON, 0], output: weekStart(MON, 0) });
  cs([], 1, MON); cs([MON, MON - 7 * DAY, MON - 14 * DAY], 1, MON); cs([MON - 7 * DAY, MON - 14 * DAY], 1, MON);
  cs([MON, MON - 14 * DAY], 1, MON); cs([MON, MON - 14 * DAY, MON - 7 * DAY], 1, MON); cs([MON + 30 * DAY], 1, MON);
  for (let i = 0; i < 200; i++) {
    const t = r.pick([MON, 0, -5 * DAY, 951_782_400_000, 1.9e12, r.int(-1e10, 2e12)]) + r.int(0, DAY - 1);
    f.localDateKey.push({ input: t, output: localDateKey(t) });
    const w = r.int(0, 6);
    f.weekStart.push({ input: [t, w], output: weekStart(t, w) });
    const now = MON + r.int(0, 20) * DAY + r.int(-DAY, DAY);
    const n = r.int(0, 12);
    const s = Array.from({ length: n }, () => now - r.pick([r.int(0, 80) * DAY, r.int(0, 80 * DAY), r.int(-3 * DAY, 3 * DAY), 7 * DAY * r.int(0, 8)]));
    cs(s, w, now);
    // consecutive weeks runs
    const run = Array.from({ length: r.int(1, 10) }, (_, k) => now - k * 7 * DAY - r.int(0, 6) * DAY).filter(() => r.chance(0.85));
    cs(run, w, now);
  }
  return f;
};
