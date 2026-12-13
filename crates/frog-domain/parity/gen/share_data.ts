import * as B from "../../../../packages/core/src/share/builders";
import { formatHM, formatSetMMSS, slugifyHandle } from "../../../../packages/core/src/share/format";
import { computeRecords } from "../../../../packages/core/src/records/records";
import { monthlyReport } from "../../../../packages/core/src/stats/monthly-report";
import { yearReview } from "../../../../packages/core/src/stats/year-review";
import type { Rng } from "../rng";
import { DAY, randHistory, randMuscles, toMap, TYPES } from "../hist_common";
const NOW = 1_783_944_000_000;
const ID = (r: Rng) => ({ displayName: r.pick([null, "Ollie", "A B"]) });
const ET = TYPES.filter((t) => t !== "bogus_type");
export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = { formatHM: [], formatSetMMSS: [], slugifyHandle: [], formatPrValue: [], confidenceStat: [], buildSessionCard: [], buildPrCard: [], buildStreakCard: [], buildMonthCard: [], buildYearCard: [], buildExerciseRecordsCard: [], buildMeasurementCard: [] };
  for (const v of [0, 1, 59_999, 60_000, 3_852_000, -5, 1e9, 30_000, 90_000, 5.5e6, NaN]) f.formatHM.push({ input: v, output: formatHM(v) });
  for (let i = 0; i < 80; i++) { const v = r.pick([r.int(-10, 100000), r.float(0, 5000), 0.5, 1.5, 59.5, 60]); f.formatSetMMSS.push({ input: v, output: formatSetMMSS(v) }); f.formatHM.push({ input: v * 1000, output: formatHM(v * 1000) }); }
  for (const s of ["Ollie N.", "  A-b_c 9  ", "ÄÖ x", "", "Ünï"]) f.slugifyHandle.push({ input: s, output: slugifyHandle(s) });
  const PRT = ["heaviest_weight", "best_e1rm", "best_set_volume", "best_session_volume", "best_set_reps", "best_session_reps", "best_time", "longest_distance", "best_pace"] as const;
  for (let i = 0; i < 300; i++) {
    const t = r.pick(PRT), v = r.pick([0, 0.5, 5, 61.25, 100, 102.5, r.float(0, 300), r.float(0, 20000), 3.2]), u = r.pick(["kg", "lb"] as const), d = r.pick(["km", "mi"] as const);
    f.formatPrValue.push({ input: [t, v, u, d], output: B.formatPrValue(t, v, u, d) });
  }
  for (const c of [null, { pct: 81, level: "high", claim: "up" }, { pct: 42, level: "low", claim: "flat" }, { pct: 60, level: "medium", claim: "drop" }, { pct: 55, level: "low", claim: "down" }]) f.confidenceStat.push({ input: c, output: B.confidenceStat(c as any) });
  const ids = ["a", "b", "c", "d"];
  const spark = () => Array.from({ length: r.int(0, 5) }, (_, i) => ({ at: NOW - i * DAY, value: r.float(50, 150) }));
  for (let i = 0; i < 120; i++) {
    const hist = randHistory(r, NOW, r.int(0, 8), ids, 200, ET), mus = randMuscles(r, ids), unit = r.pick(["kg", "lb"] as const);
    // session card from a history session
    const blocks = Array.from({ length: r.int(0, 3) }, (_, b) => {
      const ex = r.pick(ids);
      return { exerciseId: ex, exerciseName: `Ex ${ex}`, exerciseType: r.pick(ET), sets: Array.from({ length: r.int(0, 5) }, (_, k) => ({ id: `s${b}${k}`, setNo: r.int(0, 3), setType: r.pick(["normal", "warmup", "normal"]), weightKg: r.pick([null, 0, 60, 62.5, 100.25]), reps: r.pick([null, 0, 1, 5, 8]), durationSec: r.pick([null, 0, 65, 3600]), distanceM: r.pick([null, 0, 400.6, 5000]), side: r.pick([null, null, "left", "right"]) })) };
    });
    const heroSet = blocks.length && r.chance(0.4) ? { exerciseId: blocks[0].exerciseId, setId: r.pick(["s00", "s01", "zz"]) } : r.pick([null, undefined]);
    const inp: any = { ordinal: r.int(1, 500), title: "T", date: "Jul 13", durationMs: r.pick([0, 3_852_000, r.int(0, 1e7)]), blocks, muscles: mus, bodyweightKg: r.pick([null, 80]), unit, identity: ID(r), includeWarmups: r.chance(0.5) };
    if (heroSet !== undefined) inp.heroSet = heroSet;
    if (r.chance(0.3)) inp.conditionsLine = "7.5h · 82kg";
    f.buildSessionCard.push({ input: inp, output: B.buildSessionCard({ ...inp, muscles: toMap(mus) }) });
    // PR card
    const { events } = computeRecords(hist, { includeWarmups: false });
    const ev = events.length ? r.pick(events) : { prType: r.pick(PRT), value: r.float(1, 300), sessionId: "s", at: NOW, exerciseId: "a", previous: r.pick([null, 50]) };
    const pin: any = { event: ev, prTypeLabel: "Heaviest", exerciseName: "Bench", unit, distUnit: r.pick(["km", "mi"]), estOneRmKg: r.pick([null, 120.3]), sparkline: spark(), extraPrLabels: Array.from({ length: r.int(0, 5) }, (_, k) => `x${k}`), identity: ID(r) };
    if (r.chance(0.5)) pin.confidence = r.pick([{ pct: 81, level: "high", claim: "up" }, { pct: 42, level: "low", claim: "flat" }, null]);
    f.buildPrCard.push({ input: pin, output: B.buildPrCard(pin) });
    // streak
    const sin: any = { weeksStreak: r.pick([0, 1, 2, 12]), workoutsThisWeek: r.int(0, 7), volumeKgThisWeek: r.pick([0, 12345.6, 99999.5]), restDays: r.pick([null, 0, 3]), last13Weeks: Array.from({ length: 13 }, () => r.chance(0.5)), unit, identity: ID(r) };
    f.buildStreakCard.push({ input: sin, output: B.buildStreakCard(sin) });
    // month / year (UTC only: eyebrow/dates are tz-independent given the report)
    const opts = { now: NOW, includeWarmups: r.chance(0.5), firstWeekday: 1 };
    const year = 2026 - r.int(0, 1), month = r.int(0, 11);
    process.env.TZ = "UTC";
    const rep = monthlyReport(hist, toMap(mus), year, month, opts, 80);
    const min: any = { report: rep, unit, topExerciseName: r.pick([null, "Bench"]), identity: ID(r) };
    f.buildMonthCard.push({ input: min, output: B.buildMonthCard(min) });
    const rev = yearReview(hist, toMap(mus), year, opts, 80);
    const yin: any = { review: rev, unit, topExerciseName: r.pick([null, "Squat"]), identity: ID(r) };
    f.buildYearCard.push({ input: yin, output: B.buildYearCard(yin) });
    // exercise records
    const res = computeRecords(hist, { includeWarmups: false });
    const rec = [...res.byExercise.values()];
    if (rec.length) {
      const rr = r.pick(rec), type = r.pick(ET);
      const ein: any = { exerciseName: "Ex", type, records: rr, unit, distUnit: r.pick(["km", "mi"]), sparkline: spark(), identity: ID(r) };
      if (r.chance(0.4)) ein.confidence = { pct: 70, level: "medium", claim: "up" };
      f.buildExerciseRecordsCard.push({ input: { ...ein, records: { ...rr, setRecords: [...rr.setRecords.entries()] } }, output: B.buildExerciseRecordsCard(ein) });
    }
    const mm: any = { metricLabel: "BODY WEIGHT", heroValue: "82.5", heroUnit: "kg", sparkline: spark(), identity: ID(r) };
    if (r.chance(0.5)) mm.change30d = "-1.2 kg";
    if (r.chance(0.5)) mm.change90d = "+0.4 kg";
    f.buildMeasurementCard.push({ input: mm, output: B.buildMeasurementCard(mm) });
  }
  return f;
};
