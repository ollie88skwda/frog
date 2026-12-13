// stats/aggregate + monthly-report + year-review, run under UTC and real IANA zones (TS uses local-time Date getters).
import { bucketStart, distributionBetween, mainExercises, muscleDistribution, muscleCredits, rangeStart, sevenDayMuscleSets, setsPerMuscle, weeklyConsistency } from "../../../../packages/core/src/stats/aggregate";
import { monthlyReport, reportableMonths } from "../../../../packages/core/src/stats/monthly-report";
import { yearReview } from "../../../../packages/core/src/stats/year-review";
import type { Rng } from "../rng";
import { DAY, MK, randHistory, randMuscles, toMap, TYPES } from "../hist_common";
const NOW = 1_783_944_000_000; // 2026-07-13 12:00 UTC
const ZONES = ["UTC", "UTC", "America/New_York", "Europe/Berlin", "Australia/Sydney", "Asia/Kolkata", "America/Los_Angeles"];
const TYPES_OK = TYPES.filter((t) => t !== "bogus_type");
export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = { rangeStart: [], muscleCredits: [], bucketStart: [], setsPerMuscle: [], muscleDistribution: [], distributionBetween: [], mainExercises: [], weeklyConsistency: [], sevenDayMuscleSets: [], reportableMonths: [], monthlyReport: [], yearReview: [] };
  const prev = process.env.TZ;
  for (const range of ["30d", "3m", "1y", "all"] as const) f.rangeStart.push({ input: [range, NOW], output: rangeStart(range, NOW) });
  for (let i = 0; i < 30; i++) {
    const m = randMuscles(r, ["x"]).x.targets;
    f.muscleCredits.push({ input: m, output: muscleCredits(m) });
  }
  const ids = ["a", "b", "c", "d", "e", "f"];
  for (let i = 0; i < 70; i++) {
    const tz = ZONES[i % ZONES.length];
    process.env.TZ = tz;
    const now = NOW + r.int(-200, 200) * DAY + r.int(0, DAY - 1);
    const opts = { now, includeWarmups: r.chance(0.5), firstWeekday: r.pick([0, 1, 1, 6]) };
    const hist = randHistory(r, now, r.int(0, 8), ids, r.pick([40, 120, 500]), TYPES_OK);
    const mus = randMuscles(r, ids), mm = toMap(mus);
    const bw = r.pick([null, null, 80, 62.5]);
    const range = r.pick(["30d", "3m", "1y", "all"] as const), gran = r.pick(["week", "month", "year"] as const);
    f.setsPerMuscle.push({ input: [tz, hist, mus, range, gran, opts], output: setsPerMuscle(hist, mm, range, gran, opts) });
    f.muscleDistribution.push({ input: [tz, hist, mus, range, opts, bw], output: muscleDistribution(hist, mm, range, opts, bw) });
    const from = now - r.int(5, 100) * DAY, to = from + r.int(1, 60) * DAY;
    f.distributionBetween.push({ input: [tz, hist, mus, from, to, opts, bw], output: distributionBetween(hist, mm, from, to, opts, bw) });
    f.mainExercises.push({ input: [tz, hist, range, opts], output: mainExercises(hist, range, opts) });
    const weeks = r.int(0, 12);
    f.weeklyConsistency.push({ input: [tz, hist, weeks, opts], output: weeklyConsistency(hist, weeks, opts) });
    f.sevenDayMuscleSets.push({ input: [tz, hist, mus, opts], output: sevenDayMuscleSets(hist, mm, opts) });
    f.reportableMonths.push({ input: [tz, hist], output: reportableMonths(hist) });
    const d = new Date(now), year = d.getFullYear() - r.int(0, 1), month = r.int(-1, 12);
    f.monthlyReport.push({ input: [tz, hist, mus, year, month, opts, bw], output: monthlyReport(hist, mm, year, month, opts, bw) });
    f.yearReview.push({ input: [tz, hist, mus, year, opts, bw], output: yearReview(hist, mm, year, opts, bw) });
  }
  // bucket starts around DST edges, every granularity/zone
  const EDGES = [Date.UTC(2026, 2, 8, 7), Date.UTC(2026, 10, 1, 6), Date.UTC(2026, 2, 29, 1), Date.UTC(2026, 9, 25, 1), Date.UTC(2025, 11, 31, 23)];
  for (const tz of ZONES.slice(1)) {
    process.env.TZ = tz;
    for (const e of EDGES) for (let k = -6; k <= 6; k++) {
      const t = e + k * 7_200_000 + r.int(0, 3_599_999);
      const g = r.pick(["week", "month", "year"] as const), w = r.int(0, 6);
      f.bucketStart.push({ input: [tz, t, g, w], output: bucketStart(t, g, w) });
    }
  }
  process.env.TZ = prev;
  return f;
};
