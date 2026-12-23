import { expect, test } from "bun:test";
import { nth, setsDone } from "./format";

test("a workout number reads as a place, not a code", () => {
  expect([1, 2, 3, 4, 11, 12, 13, 21, 82, 111, 112].map(nth)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "82nd", "111th", "112th"]);
});
test("the plan is named only when sets are missing", () => {
  expect([setsDone(2, 3), setsDone(3, 3), setsDone(4, 3), setsDone(1, null)]).toEqual(["2 of 3 sets", "3 sets", "4 sets", "1 set"]);
});
