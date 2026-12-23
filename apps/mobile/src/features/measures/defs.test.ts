import { expect, test } from "bun:test";
import type { Measurement, Units } from "../../engine/types";
import { chartDate } from "../charts/dates";
import { historyLine, measurePoints, shareText } from "./defs";

process.env.TZ = "America/Los_Angeles";
const lb: Units = { weight: "lb", distance: "mi", measurement: "in" };
const NOW = new Date(2026, 11, 23).getTime();
const row = (p: Partial<Measurement>) =>
  ({
    id: "m",
    measuredOn: "2026-12-13",
    photoPath: null,
    bodyweightKg: null,
    ...p,
  }) as Measurement;

test("a measurement is charted on the day it was taken, west of Greenwich", () => {
  const [p] = measurePoints([row({ bodyweightKg: 80 })], "bodyweightKg", lb);
  expect(new Date(p!.t).getDate()).toBe(13);
});

test("the chart date leaves the year out when it is this year", () => {
  const now = new Date(2026, 11, 23).getTime();
  expect(chartDate(new Date(2026, 11, 13).getTime(), now)).toBe("Dec 13");
  expect(chartDate(new Date(2025, 11, 13).getTime(), now)).toBe("Dec 13, 2025");
});

test("sharing measurements sends the numbers, in his units", () => {
  const rows = [
    row({ measuredOn: "2026-12-10", bodyweightKg: 81 }),
    row({ measuredOn: "2026-12-13", bodyweightKg: 79.8, waistCm: 84 }),
  ];
  expect(shareText(rows, lb, NOW)).toBe(
    "Body weight 175.9 lb · Dec 13\nWaist 33.1 in",
  );
  expect(shareText([], lb, NOW)).toBeNull();
});

test("a history row says its units", () => {
  expect(
    historyLine(
      row({ bodyweightKg: 79.8, bodyfatPct: 14.2, waistCm: 84, chestCm: 100 }),
      lb,
    ),
  ).toBe("175.9 lb · 14.2% fat · 2 more");
  expect(historyLine(row({ photoPath: "p" }), lb)).toBe("Photo only");
});
