import { expect, test } from "bun:test";
import type { LiftVerdict } from "../../engine/types";
import { groupLifts, liftGroup } from "./lifts";

const v = (p: Partial<LiftVerdict>): LiftVerdict => ({
  kind: "status",
  word: "",
  state: null,
  rough: false,
  n: 8,
  deltaPct: null,
  scorePct: 80,
  scoreLevel: "high",
  claim: null,
  note: null,
  sessionsLogged: 8,
  noRirSets: 0,
  ...p,
});

test("a firm verdict goes by its state, a rough one by its best guess", () => {
  expect(liftGroup(v({ state: "progressing" }))).toBe("up");
  expect(liftGroup(v({ state: "stalled", claim: "up" }))).toBe("stuck");
  expect(
    liftGroup(v({ rough: true, state: "insufficient", claim: "up" })),
  ).toBe("up");
  expect(
    liftGroup(v({ rough: true, state: "insufficient", claim: "drop" })),
  ).toBe("stuck");
});
test("no data, a restart and a guess without a score are never called stuck", () => {
  expect(liftGroup(undefined)).toBe("unsure");
  expect(liftGroup(v({ kind: "none" }))).toBe("unsure");
  expect(liftGroup(v({ state: "restart", claim: "down" }))).toBe("unsure");
  expect(liftGroup(v({ rough: true, claim: "down", scorePct: null }))).toBe(
    "unsure",
  );
});
test("surest first", () => {
  const g = groupLifts([
    { id: 1, verdict: v({ state: "progressing", scorePct: 60 }) },
    { id: 2, verdict: v({ state: "progressing", scorePct: 90 }) },
  ]);
  expect(g.up.map((x) => x.id)).toEqual([2, 1]);
});
