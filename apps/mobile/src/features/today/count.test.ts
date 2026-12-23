import { expect, test } from "bun:test";
import { doneCount } from "./count";

test("an open workout is not counted as done", () => {
  expect(doneCount({ sessionCount: 82, activeSession: { id: "a" } })).toBe(81);
  expect(doneCount({ sessionCount: 81, activeSession: null })).toBe(81);
});
