import { expect, test } from "bun:test";
import { bestFirst } from "./order";

const e = (name: string, recentRank: number | null = null) => ({
  name,
  recentRank,
});
test("search puts the exact lift first, then lifts he has done", () => {
  const list = [
    e("Barbell Bench Press"),
    e("Bench Press"),
    e("Bench Press with Chains"),
    e("Incline Bench Press", 4),
    e("Smith Bench Press", 1),
  ];
  expect(bestFirst(list, " bench press ").map((x) => x.name)).toEqual([
    "Bench Press",
    "Smith Bench Press",
    "Incline Bench Press",
    "Bench Press with Chains",
    "Barbell Bench Press",
  ]);
  expect(bestFirst(list, "")).toEqual(list);
});
