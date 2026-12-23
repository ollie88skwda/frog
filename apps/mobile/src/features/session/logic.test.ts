import { expect, test } from "bun:test";
import type { SessionBlockView } from "../../engine/types";
import { fmtClock } from "./units";
import { conditionStep, isPastDayLog, restReminderSeconds, rirBump, setsDone, setsTotal, spokenWeight, unqueueUndo, warmupTarget } from "./logic";

const block = (planned: string[], sets: [number, string, string?][]) => ({
  snapshot: { plannedSets: null },
  planned: planned.map((setType) => ({ setType })),
  sets: sets.map(([setNo, setType, side]) => ({ setNo, setType, side: side ?? null })),
}) as unknown as SessionBlockView;

test("row 11: warm-ups and each side of one set do not count as sets", () => {
  const b = block(["warmup", "normal", "normal"], [[0, "warmup"], [1, "normal", "left"], [1, "normal", "right"]]);
  expect([setsDone(b), setsTotal(b)]).toEqual([1, 2]);
});
test("row 8: warm-ups go to the exercise whose options were opened", () => {
  expect(warmupTarget("b", "a")).toBe("b");
});
test("row 19: undoing a warm-up puts it back in line", () => {
  expect(unqueueUndo([{ reps: 3 }], { reps: 5 })).toEqual([{ reps: 5 }, { reps: 3 }]);
  expect(unqueueUndo([{ reps: 3 }], undefined)).toEqual([{ reps: 3 }]);
});
test("row 7: the exercise's own rest reminder wins over Settings", () => {
  expect(restReminderSeconds(180, 90)).toBe(180);
  expect(restReminderSeconds(null, 90)).toBe(90);
  expect(restReminderSeconds(0, 90)).toBe(90);
});
test("row 13: a spoken unit is converted to the exercise's unit", () => {
  expect(spokenWeight({ weightDisplay: 100, unit: "kg", unitExplicit: true }, "lb")).toBe(220.5);
  expect(spokenWeight({ weightDisplay: 100, unit: "lb", unitExplicit: true }, "kg")).toBe(45.36);
  expect(spokenWeight({ weightDisplay: 100, unit: "lb", unitExplicit: false }, "kg")).toBe(100);
  expect(spokenWeight({ weightDisplay: null, unit: "kg", unitExplicit: true }, "lb")).toBeNull();
});
test("row 6: a workout logged for an earlier day is told apart from one run past midnight", () => {
  const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime();
  expect(isPastDayLog({ startedAt: at(16, 12), createdAt: at(23, 9) })).toBe(true);
  expect(isPastDayLog({ startedAt: at(22, 23), createdAt: at(22, 23) })).toBe(false);
  // start nudged back over midnight while training
  expect(isPastDayLog({ startedAt: at(22, 23), createdAt: at(23, 0) })).toBe(false);
});
test("row 25: conditions step like Today's check-in", () => {
  expect(conditionStep({ type: "number", unit: "h", name: "Sleep" }).step).toBe(0.5);
  expect(conditionStep({ type: "number", unit: "mg", name: "Caffeine" }).step).toBe(50);
  expect(conditionStep({ type: "scale", name: "Stress" })).toMatchObject({ min: 1, max: 10 });
});
test("RIR has an empty stop below 0 and keeps halves until moved", () => {
  expect([rirBump(0, -1), rirBump(null, -1), rirBump(null, 1), rirBump(1.5, 1), rirBump(1.5, -1), rirBump(5, 1)]).toEqual([null, null, 0, 2, 1, 5]);
});
test("the workout clock reads h:mm:ss past an hour, however long", () => {
  expect([fmtClock(59), fmtClock(3599), fmtClock(3600), fmtClock(243 * 3600 + 52 * 60 + 7)]).toEqual(["0:59", "59:59", "1:00:00", "243:52:07"]);
});
