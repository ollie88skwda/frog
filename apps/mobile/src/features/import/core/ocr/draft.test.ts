import { describe, expect, mock, test } from "bun:test";

mock.module("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() })); // the native module does not load under bun
const { ocrLinesToDraft } = await import("./draft");
const { draftToImportedSessions } = await import("../draft");

/** What would be saved, in kg, from lines read off a screenshot or a PDF. */
const saved = (...lines: string[]) => {
  const d = ocrLinesToDraft(
    lines.map((text) => ({ text, confidence: 1 })),
    "kg",
  );
  d.sessions = d.sessions.map((s) => ({ ...s, startedAt: s.startedAt ?? 1 }));
  return {
    unit: d.unit,
    typed: d.sessions.flatMap((s) =>
      s.exercises.flatMap((e) => e.sets.map((x) => [x.weight, x.reps])),
    ),
    kg: draftToImportedSessions(d, (n) => n).flatMap((s) =>
      s.exercises.flatMap((e) => e.sets.map((x) => x.weightKg)),
    ),
  };
};

describe("a screenshot saves the weight it shows", () => {
  test("60 kg x 8 saves 60 kg", () => {
    expect(saved("Bench Press", "60 kg x 8").kg).toEqual([60]);
  });
  test("135 lb x 5 saves 135 lb", () => {
    const s = saved("Squat", "135 lb x 5");
    expect(s).toEqual({ unit: "lb", typed: [[135, 5]], kg: [61.23] });
  });
  test.each([
    ["60 kg × 8", [60, 8]],
    ["60kg x8", [60, 8]],
    ["5 kg x 12", [5, 12]],
    ["62.5 kg x 8", [62.5, 8]],
    ["62,5 kg x 8", [62.5, 8]],
    ["102.5 kg x 3", [102.5, 3]],
    ["1 60 kg x 8", [60, 8]],
    ["1. 60 kg x 8", [60, 8]],
    ["1: 62.5 kg x 8", [62.5, 8]],
    ["Set 1: 60 kg x 8", [60, 8]],
    ["Set 12 60 kg x 8", [60, 8]],
    ["1.100 kg x 8", [100, 8]],
    ["W 60 kg x 8", [60, 8]],
    ["W60 kg x 8", [60, 8]],
    ["12 reps 60 kg", [60, 12]],
    ["12 reps", [null, 12]],
    ["10 x 100 lb", [100, 10]],
    ["Set 1 10 reps x 135 lb", [135, 10]],
  ] as const)("%s", (line, want) => {
    expect(saved("Bench Press", line).typed).toEqual([want as never]);
  });
  test("table rows, with and without a weight", () => {
    expect(
      saved("Pull Up", "SET KG REPS", "1 12", "2 60 8", "3 62.5 8", "4 - 10")
        .typed,
    ).toEqual([
      [null, 12],
      [60, 8],
      [62.5, 8],
      [null, 10],
    ]);
  });
});
