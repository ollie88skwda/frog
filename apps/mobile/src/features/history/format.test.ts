import { expect, test } from "bun:test";
import { liftDone, nth, setName, setsDone } from "./format";

test("a workout number reads as a place, not a code", () => {
  expect([1, 2, 3, 4, 11, 12, 13, 21, 82, 111, 112].map(nth)).toEqual([
    "1st",
    "2nd",
    "3rd",
    "4th",
    "11th",
    "12th",
    "13th",
    "21st",
    "82nd",
    "111th",
    "112th",
  ]);
});
test("the plan is named only when sets are missing", () => {
  expect([
    setsDone(2, 3),
    setsDone(3, 3),
    setsDone(4, 3),
    setsDone(1, null),
  ]).toEqual(["2 of 3 sets", "3 sets", "4 sets", "1 set"]);
});
test("sets count from 1, warm-ups are named, both sides share a number", () => {
  const s = [
    { setNo: 0, setType: "warmup" },
    { setNo: 1, setType: "normal", side: "left" },
    { setNo: 1, setType: "normal", side: "right" },
    { setNo: 2, setType: "normal" },
  ];
  expect(s.map((x) => setName(s, x))).toEqual([
    "Warm-up",
    "1. Left",
    "1. Right",
    "2.",
  ]);
});

test("a lift with only warm-ups in was not skipped", () => {
  expect(liftDone(0, true, 4)).toBe("Warm-ups only");
  expect(liftDone(0, false, 4)).toBe("Skipped");
  expect(liftDone(2, true, 4)).toBe("2 of 4 sets");
});
