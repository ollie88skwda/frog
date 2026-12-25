import { expect, mock, test } from "bun:test";

mock.module("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() })); // the native module does not load under bun
const { parseWorkoutText } = await import("./core/text");
const { draftToImportedSessions } = await import("./core/draft");
const { alreadyInHistory } = await import("./already");
const { setText } = await import("./set-text");

const read = (text: string) => {
  const d = parseWorkoutText(text, { defaultUnit: "lb" });
  return draftToImportedSessions(
    { ...d, sessions: d.sessions.map((s) => ({ ...s, startedAt: 1 })) },
    (n) => n,
  );
};
const TEXT = "Bench Press\n135 lb x 5\n135 lb x 5\nSquat\n225 lb x 5";

/** History holding `texts`, newest first, one workout a page. */
function check(incoming: string, ...texts: string[]) {
  const db = texts.map((t, i) => ({
    id: String(i),
    startedAt: 100 + i,
    s: read(t)[0]!,
  }));
  let details = 0;
  const hits = alreadyInHistory(
    read(incoming),
    (cur) => {
      const i = Number(cur ?? 0);
      return {
        rows: db.slice(i, i + 1).map((h) => ({
          id: h.id,
          startedAt: h.startedAt,
          exerciseNames: h.s.exercises.map((e) => e.name),
        })),
        nextCursor: i + 1 < db.length ? String(i + 1) : null,
        total: db.length,
      } as never;
    },
    (id) => {
      details++;
      return {
        blocks: db[Number(id)]!.s.exercises.map((e) => ({
          exercise: { name: e.name },
          sets: e.sets,
        })),
      } as never;
    },
  );
  return { hits: [...hits], details };
}

test("the same undated text again is found, on any page", () => {
  expect(check(TEXT, "Deadlift\n315 lb x 3", TEXT)).toEqual({
    hits: [[0, 101]],
    details: 1,
  });
});
test("one different set is a different workout", () => {
  expect(check(TEXT, TEXT.replace("225 lb x 5", "225 lb x 6")).hits).toEqual(
    [],
  );
  expect(check(TEXT, `${TEXT}\n225 lb x 5`).hits).toEqual([]);
});
test("an empty History has nothing to match", () => {
  expect(check(TEXT).hits).toEqual([]);
});

test("the review shows each set as it will be saved", () => {
  const x = (p: object) =>
    setText(
      { weight: null, reps: null, setType: "normal", ...p } as never,
      "lb",
    );
  expect([
    x({ weight: 135, reps: 5 }),
    x({ weight: 45, reps: 10, setType: "warmup" }),
    x({ reps: 12 }),
    x({ weight: 20, reps: 8, side: "left" }),
    x({ durationSec: 60 }),
  ]).toEqual([
    "135 lb × 5",
    "Warm-up 45 lb × 10",
    "12 reps",
    "Left 20 lb × 8",
    "60 s",
  ]);
});
