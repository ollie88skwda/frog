import { expect, test } from "bun:test";
import type { Measurement, Units } from "../../engine/types";
import { chartDate } from "../charts/dates";
import { measurePoints } from "./defs";

process.env.TZ = "America/Los_Angeles";
const lb: Units = { weight: "lb", distance: "mi", measurement: "in" };
const row = (p: Partial<Measurement>) => ({ id: "m", measuredOn: "2026-12-13", photoPath: null, bodyweightKg: null, ...p }) as Measurement;

test("a measurement is charted on the day it was taken, west of Greenwich", () => {
  const [p] = measurePoints([row({ bodyweightKg: 80 })], "bodyweightKg", lb);
  expect(new Date(p!.t).getDate()).toBe(13);
});

test("the chart date leaves the year out when it is this year", () => {
  const now = new Date(2026, 11, 23).getTime();
  expect(chartDate(new Date(2026, 11, 13).getTime(), now)).toBe("Dec 13");
  expect(chartDate(new Date(2025, 11, 13).getTime(), now)).toBe("Dec 13, 2025");
});
