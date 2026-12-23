import { expect, test } from "bun:test";
import { kgToUnit, unitToKg } from "../session/units";
import {
  coastEase,
  coastMs,
  releaseVelocity,
  rulerText,
  settleTarget,
  slotIndex,
  snapToStep,
  stepBy,
} from "./drum";
import { fieldValueText, stepOf } from "./format";

const lb = stepOf("weight", "lb");
const kg = stepOf("weight", "kg");
const rir = stepOf("rir", "lb");
const scale = (s: typeof lb) => ({ ...s, min: 0 });

test("one tap is one step: 5 lb, 2.5 kg, 1 RIR", () => {
  expect(stepBy(185, 1, lb.button, 0, lb.max)).toBe(190);
  expect(stepBy(100, -1, kg.button, 0, kg.max)).toBe(97.5);
  expect(stepBy(2, -1, rir.button, 0, rir.max)).toBe(1);
});

test("an in-between weight goes to the next step that way, and stops at the ends", () => {
  expect(stepBy(187, 1, 5, 0, 2000)).toBe(190);
  expect(stepBy(187, -1, 5, 0, 2000)).toBe(185);
  expect(stepBy(102.25, -1, 2.5, 0, 1000)).toBe(100);
  expect(stepBy(102.25, 1, 2.5, 0, 1000)).toBe(102.5);
  expect(stepBy(2, -1, 5, 0, 2000)).toBe(0);
  expect(stepBy(1.5, 1, rir.button, 0, rir.max)).toBe(2);
  expect(stepBy(5, 1, rir.button, 0, rir.max)).toBe(5);
});

test("a typed weight reads back exactly from storage", () => {
  for (const [v, u] of [
    [102.25, "kg"],
    [187.25, "lb"],
    [185, "lb"],
  ] as const)
    expect(kgToUnit(unitToKg(v, u), u)).toBe(v);
  expect(kgToUnit(80.5, "lb")).toBe(177.5);
  expect(kgToUnit(100, "lb")).toBe(220.5);
  expect(kgToUnit(80, "lb")).toBe(176.4);
});

test("a tape the finger moved lands on a step inside the range", () => {
  expect(snapToStep(187, 5, 0, 2000)).toBe(185);
  expect(snapToStep(101.3, 2.5, 0, 1000)).toBe(102.5);
  expect(snapToStep(-3, 5, 0, 2000)).toBe(0);
  expect(snapToStep(9, rir.step, 0, rir.max)).toBe(5);
});

test("shown values are never snapped", () => {
  expect(rulerText(187)).toBe("187");
  expect(rulerText(102.25)).toBe("102.25");
  expect(rulerText(null)).toBe("–");
  expect(rulerText(5, 5)).toBe("5+");
  expect(rulerText(4.5, 5)).toBe("4.5");
  expect(fieldValueText("rir", 5)).toBe("5+");
});

test("a paused or slow finger does not flick", () => {
  expect(
    releaseVelocity(
      [
        { t: 0, x: 0 },
        { t: 20, x: 40 },
      ],
      200,
    ),
  ).toBe(0);
  expect(
    releaseVelocity(
      [
        { t: 0, x: 0 },
        { t: 80, x: 4 },
      ],
      90,
    ),
  ).toBe(0);
  expect(
    releaseVelocity(
      [
        { t: 0, x: 0 },
        { t: 20, x: 400 },
      ],
      20,
    ),
  ).toBe(3.2);
});

test("a flick coasts further than the release point and settles on a step", () => {
  expect(settleTarget(185, 0, scale(lb))).toBe(185);
  const left = settleTarget(185, -2, scale(lb));
  expect(left).toBeGreaterThan(185);
  expect(left % 5).toBe(0);
  expect(settleTarget(185, 2, scale(lb))).toBeLessThan(185);
  expect(settleTarget(10, 3.2, scale(lb))).toBe(0);
});

test("the coast only ever approaches its target", () => {
  const ms = coastMs(400);
  let last = 0;
  for (let i = 0; i <= 100; i++) {
    const e = coastEase(i / 100, ms);
    expect(e).toBeGreaterThanOrEqual(last);
    expect(e).toBeLessThanOrEqual(1);
    last = e;
  }
  expect(last).toBeCloseTo(1, 10);
  expect(coastMs(0)).toBe(0);
});

test("recycled marks cover every mark around the middle exactly once", () => {
  for (const centre of [0, 3.4, 187, 1999.6]) {
    const got = Array.from({ length: 9 }, (_, i) =>
      slotIndex(centre, i, 9),
    ).sort((a, b) => a - b);
    expect(got).toEqual(
      Array.from({ length: 9 }, (_, i) => Math.round(centre) - 4 + i),
    );
  }
});
