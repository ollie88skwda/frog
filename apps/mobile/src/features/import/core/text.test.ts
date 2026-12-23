import { describe, expect, mock, test } from "bun:test";

mock.module("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() })); // the native module does not load under bun
const { parseSetLine, parseWorkoutText } = await import("./text");

const read = (line: string) => {
  const s = parseSetLine(line);
  return s && [s.weight, s.unit, s.reps, s.count];
};

describe('a number followed by a unit or "reps" is not a set number', () => {
  test.each([
    ["20 kg x 5", [20, "kg", 5, 1]],
    ["60 kg x 5", [60, "kg", 5, 1]],
    ["95 lb x 8", [95, "lb", 8, 1]],
    ["20 kilos x 5", [20, "kg", 5, 1]],
    ["45 pounds x 10", [45, "lb", 10, 1]],
    ["60 kg 5 reps", [60, "kg", 5, 1]],
    ["1 20 kg x 5", [20, "kg", 5, 1]],
    ["1 100 kg x 8", [100, "kg", 8, 1]],
    ["Set 2: 60 kg x 5", [60, "kg", 5, 1]],
    ["100 kg x 8", [100, "kg", 8, 1]],
    ["3 x 8", [null, null, 8, 3]],
    ["12 reps @ 60 kg", [60, "kg", 12, 1]],
  ] as const)("%s", (line, want) => {
    expect(read(line)).toEqual(want as never);
  });
});

test("a mixed paste reads every set", () => {
  const d = parseWorkoutText("Bench Press\n60 kg x 5\n80 kg x 5\n100 kg x 5");
  expect(
    d.sessions.flatMap((s) =>
      s.exercises.map((e) => [
        e.rawName,
        e.sets.map((x) => [x.weight, x.reps]),
      ]),
    ),
  ).toEqual([
    [
      "Bench Press",
      [
        [60, 5],
        [80, 5],
        [100, 5],
      ],
    ],
  ]);
  expect(d.unparsed).toEqual([]);
});

test("a line that cannot be read is kept to show before Import", () => {
  const d = parseWorkoutText("Bench Press\n60 kg x 5\n?? 80 ~ 5\n100 kg x 5");
  expect(d.sessions[0]!.exercises[0]!.sets.map((x) => x.weight)).toEqual([
    60, 100,
  ]);
  expect(d.unparsed).toEqual(["?? 80 ~ 5"]);
});
