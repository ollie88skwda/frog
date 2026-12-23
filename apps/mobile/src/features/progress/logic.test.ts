import { expect, test } from "bun:test";
import type { Finding, FindingsView } from "../../engine/types";
import { dismissLater, neighbours, pickMonth, splitFindings } from "./logic";

test("a report opens the month asked for, else the last finished one", () => {
  const months = ["2026-12", "2026-11"];
  expect(pickMonth("2026-10", months, "2026-12")).toBe("2026-10");
  expect(pickMonth(undefined, months, "2026-12")).toBe("2026-11");
  expect(pickMonth(undefined, ["2026-12"], "2026-12")).toBe("2026-12");
  expect(pickMonth("latest", months, "2026-12")).toBe("2026-12");
  expect(pickMonth("junk", [], "2026-12")).toBeUndefined();
});

test("arrows go to the next month with workouts, and stop at the ends", () => {
  const months = ["2026-12", "2026-11", "2026-09"];
  expect(neighbours(months, "2026-11")).toEqual({
    older: "2026-09",
    newer: "2026-12",
  });
  expect(neighbours(months, "2026-10")).toEqual({
    older: "2026-09",
    newer: "2026-11",
  });
  expect(neighbours(months, "2026-12").newer).toBeUndefined();
});

const f = (id: string, kind: string, title = id) =>
  ({ id, kind, title }) as Finding;

test("findings list only conditions, and every idea names its exercise", () => {
  const view = {
    findings: [
      f("trend:a", "trend", "Bench Press e1RM"),
      f("condition:s:a", "condition"),
      f("condition_countdown:c", "condition_countdown"),
      f("countdown:a", "countdown"),
    ].map((x) => ({ ...x, exerciseId: x.kind === "trend" ? "a" : null })),
    recommendations: [
      {
        id: "r",
        text: "change the volume for this lift",
        findingId: "trend:a",
      },
    ],
  } as unknown as FindingsView;
  const s = splitFindings(view);
  expect(s.conditions.map((x) => x.id)).toEqual(["condition:s:a"]);
  expect(s.waiting.map((x) => x.id)).toEqual(["condition_countdown:c"]);
  expect(s.ideas).toEqual([
    {
      id: "r",
      exerciseId: "a",
      name: "Bench Press",
      text: "change the volume for this lift",
    },
  ]);
});

test("a dismissal can be undone before it is saved", async () => {
  let saved = 0;
  const undo = dismissLater(["x"], () => saved++, 5);
  undo();
  dismissLater(["y"], () => saved++, 5);
  await new Promise((r) => setTimeout(r, 20));
  expect(saved).toBe(1);
});
