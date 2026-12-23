import { expect, test } from "bun:test";
import { plainWords } from "./words";

test("shared engine text reads in plain words", () => {
  expect(plainWords("Best 1RM (est.)")).toBe("Best estimated max");
  expect(plainWords("Best session volume")).toBe("Best workout volume");
  expect(plainWords("log 2 more session(s) for a trend")).toBe(
    "log 2 more workouts for a trend",
  );
  expect(
    plainWords("No new best e1RM in the last 6 of 12 comparable sessions"),
  ).toBe("No new best estimated max in the last 6 of 12 comparable workouts");
  expect(plainWords("your RIR is far from the plan")).toBe(
    "your RIR is far from the plan",
  );
  expect(plainWords("Obsession Press")).toBe("Obsession Press");
});
test("every shared note says RIR", () => {
  expect(plainWords("last two sets ~5 left, plan is 1-3")).toBe(
    "last two sets about 5 RIR, plan is 1-3",
  );
  expect(plainWords("last two sets ~4.5 left, plan is 1-3")).toBe(
    "last two sets about 4.5 RIR, plan is 1-3",
  );
  expect(plainWords("5 reps · @1.5-3 · last time")).toBe(
    "5 reps · 1.5-3 RIR · last time",
  );
  expect(
    plainWords(
      "last bench press sets ended with about 4 reps left, not the 3 planned. next week aim for about 2 left. it's a gut feel, so just a suggestion.",
    ),
  ).toBe(
    "last bench press sets ended with about 4 RIR, not the 3 planned. next week aim for about 2 RIR. it's a gut feel, so just a suggestion.",
  );
  expect(plainWords("Reps in reserve is an estimate.")).toBe(
    "RIR is an estimate.",
  );
  expect(
    plainWords("Compound work usually stays at 1 rep in reserve or more."),
  ).toBe("Compound work usually stays at 1 RIR or more.");
  expect(plainWords("no C2 step left")).toBe("no C2 step left");
});
test("a goal's effort and pounds read in plain words", () => {
  expect(plainWords("4 sets · 5 reps · @1-3 · last time 100 kg")).toBe(
    "4 sets · 5 reps · 1-3 RIR · last time 100 kg",
  );
  expect(plainWords("5 reps · @1-3 RIR")).toBe("5 reps · 1-3 RIR");
  expect(plainWords("257 lbs")).toBe("257 lb");
});
test("a message that starts with e1RM starts with a capital", () => {
  expect(plainWords("e1RM is up. e1RM again, and e1RM")).toBe(
    "Estimated max is up. Estimated max again, and estimated max",
  );
});
