// DST parity: real TS (local-time Date getters) evaluated under real IANA zones (US + EU transitions).
import { computeStreak, localDateKey, weekStart } from "../../../../packages/core/src/domain/streak";
import { blockWeek } from "../../../../packages/core/src/program/schedule";
import type { Rng } from "../rng";
const H = 3_600_000, DAY = 24 * H;
const ZONES = ["America/New_York", "America/Los_Angeles", "Europe/Berlin", "Europe/London", "Australia/Sydney", "Asia/Kolkata", "America/St_Johns"];
// UTC instants around transitions (2026): US 03-08 / 11-01, EU 03-29 / 10-25, AU 04-05 / 10-04
const EDGES = [Date.UTC(2026, 2, 8, 7), Date.UTC(2026, 10, 1, 6), Date.UTC(2026, 2, 29, 1), Date.UTC(2026, 9, 25, 1), Date.UTC(2026, 3, 4, 16), Date.UTC(2026, 9, 3, 16)];
export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = { localDateKey: [], weekStart: [], computeStreak: [], blockWeek: [] };
  const prev = process.env.TZ;
  for (const tz of ZONES) {
    process.env.TZ = tz;
    for (const e of EDGES) for (let k = -30; k <= 30; k++) {
      const t = e + k * H * 2 + r.int(0, 3_599_999);
      f.localDateKey.push({ input: [tz, t], output: localDateKey(t) });
      const w = r.int(0, 6);
      f.weekStart.push({ input: [tz, t, w], output: weekStart(t, w) });
    }
    for (let i = 0; i < 40; i++) {
      const e = r.pick(EDGES);
      const now = e + r.int(-9, 9) * DAY + r.int(0, DAY - 1);
      const w = r.pick([0, 1, 1, 6]);
      const s = Array.from({ length: r.int(0, 10) }, (_, k) => now - 7 * DAY * r.int(0, 8) - r.int(0, 6) * DAY - r.int(0, DAY - 1) * (k % 2));
      f.computeStreak.push({ input: [tz, s, w, now], output: computeStreak(s, w, now) });
      const sched = { kind: "weekdays", days: [1, 3, 5] } as const;
      const start = e - r.int(0, 60) * DAY;
      f.blockWeek.push({ input: [tz, sched, start, now, w], output: blockWeek(sched as never, start, now, w) });
    }
  }
  process.env.TZ = prev;
  return f;
};
