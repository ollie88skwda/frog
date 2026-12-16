import { expect, test } from "bun:test";
import { matchBlocks } from "./matchBlocks";

const blocks = [
  { id: "1", name: "Barbell Bench Press" },
  { id: "2", name: "Dumbbell Bench Press" },
  { id: "3", name: "Squat" },
];
test("matches by name, ties are ambiguous, filler ranks lower", () => {
  expect(matchBlocks("squat", blocks).map((b) => b.id)).toEqual(["3"]);
  expect(matchBlocks("bench press", blocks).map((b) => b.id)).toEqual(["1", "2"]);
  expect(matchBlocks("dumbbell bench press", blocks).map((b) => b.id)).toEqual(["2"]);
  expect(matchBlocks("deadlift", blocks)).toEqual([]);
});
