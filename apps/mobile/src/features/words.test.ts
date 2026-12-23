import { expect, test } from "bun:test";
import { plainWords } from "./words";

test("shared engine text reads in plain words", () => {
  expect(plainWords("Best 1RM (est.)")).toBe("Best estimated max");
  expect(plainWords("Best session volume")).toBe("Best workout volume");
  expect(plainWords("log 2 more session(s) for a trend")).toBe("log 2 more workouts for a trend");
  expect(plainWords("No new best e1RM in the last 6 of 12 comparable sessions")).toBe("No new best estimated max in the last 6 of 12 comparable workouts");
  expect(plainWords("your RIR is far from the plan")).toBe("your reps to spare is far from the plan");
  expect(plainWords("Obsession Press")).toBe("Obsession Press");
});
test("a goal's effort and pounds read in plain words", () => {
  expect(plainWords("4 sets · 5 reps · @1-3 · last time 100 kg")).toBe("4 sets · 5 reps · stop with 1-3 to spare · last time 100 kg");
  expect(plainWords("257 lbs")).toBe("257 lb");
});
