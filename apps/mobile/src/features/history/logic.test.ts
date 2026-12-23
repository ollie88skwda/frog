import { expect, test } from "bun:test";
import { fmtDuration, localDateKey, noonOf, setLine } from "./format";
import { canLogOn, movedTimes, retroStart, rowTarget, setPatch, startUnlessOpen, monthParam, wrapTitle } from "./logic";

const H = 3_600_000, D = 24 * H;
const now = new Date(2026, 11, 23, 9, 0).getTime();
const set = { weightKg: 100, reps: 5, rir: null as number | null, rirMin: null as number | null, rirMax: null as number | null, durationSec: null, distanceM: null };

test("moving a workout moves its end too, so its time does not change", () => {
  const s = { startedAt: now - 3 * D, endedAt: now - 3 * D + H };
  expect(movedTimes(s, s.startedAt - D, now)).toEqual({ startedAt: s.startedAt - D, endedAt: s.endedAt - D });
});
test("a moved workout never ends in the future", () => {
  const s = { startedAt: now - 3 * D, endedAt: now - 3 * D + H };
  expect(movedTimes(s, now, now)).toEqual({ startedAt: now - H, endedAt: now });
});
test("logging today starts now, never at a noon that has not come", () => {
  expect(retroStart(localDateKey(now), now)).toBe(now);
  expect(retroStart(localDateKey(now), now + 9 * H)).toBe(now + 9 * H);
  expect(retroStart("2026-12-20", now)).toBe(noonOf("2026-12-20"));
});
test("a future day cannot be logged", () => {
  expect([canLogOn("2026-12-22", now), canLogOn("2026-12-23", now), canLogOn("2026-12-24", now)]).toEqual([true, true, false]);
});
test("an open workout opens the workout, not the saved page", () => {
  expect([rowTarget({ endedAt: null }), rowTarget({ endedAt: now })]).toEqual(["session", "detail"]);
});
test("nothing new starts while a workout is open", () => {
  const seen: string[] = [];
  startUnlessOpen("open-1", () => seen.push("started"), (id) => seen.push(`asked ${id}`));
  startUnlessOpen(null, () => seen.push("started"), () => seen.push("asked"));
  expect(seen).toEqual(["asked open-1", "started"]);
});
test("saving a set sends only what changed", () => {
  expect(setPatch(set, { weight: 100, reps: 6, rir: null }, "kg", "km")).toEqual({ reps: 6 });
});
test("changing RIR replaces a stored range", () => {
  expect(setPatch({ ...set, rirMin: 1, rirMax: 2 }, { weight: 100, reps: 5, rir: 3 }, "kg", "km")).toEqual({ rir: 3, rirMin: null, rirMax: null });
});
test("timed and distance sets show their time and distance", () => {
  const s = { weightKg: null, reps: null };
  expect(setLine({ ...s, durationSec: 45 }, "lb", "duration", "mi")).toBe("0:45");
  expect(setLine({ ...s, distanceM: 5000, durationSec: 1500 }, "kg", "distance_duration", "km")).toBe("5 km · 25:00");
  expect(setLine({ weightKg: null, reps: 8 }, "lb", "bodyweight_reps", "mi")).toBe("BW × 8");
});
test("a typed weight is shown as typed", () => {
  expect(setLine({ weightKg: 102.25, reps: 3 }, "kg")).toBe("102.25 × 3");
});
test("a duration never breaks across lines", () => {
  expect(fmtDuration(62 * 60_000)).toBe("1\u00a0h\u00a002\u00a0min");
});

test("a calendar link opens its month, a bad one opens this month", () => {
  const now = new Date(2026, 11, 23).getTime();
  expect(monthParam("2026-03", now)).toEqual({ y: 2026, m: 2 });
  for (const bad of [undefined, "2026-13", "2026-3", "march", ["2026-03"]]) expect(monthParam(bad, now)).toEqual({ y: 2026, m: 11 });
});

test("a long share title wraps to two lines instead of being cut", () => {
  expect(wrapTitle("Legs")).toEqual(["Legs"]);
  expect(wrapTitle("Upper Body Hypertrophy")).toEqual(["Upper Body", "Hypertrophy"]);
  expect(wrapTitle("Upper Body Hypertrophy and Arms Day").length).toBe(2);
});
