import { describe, expect, it } from "vitest";
import {
  coastPx,
  entryOrder,
  nextEntry,
  padPress,
  releaseVelocity,
  SLOW_FLICK,
} from "./drum";

describe("releaseVelocity", () => {
  it("measures the last 100 ms and caps at maxV", () => {
    const s = [
      { t: 0, x: 0 },
      { t: 900, x: 0 },
      { t: 950, x: 50 },
      { t: 1000, x: 100 },
    ];
    expect(releaseVelocity(s, 1000)).toBeCloseTo(1, 5);
    const fast = [
      { t: 980, x: 0 },
      { t: 1000, x: 400 },
    ];
    expect(releaseVelocity(fast, 1000)).toBe(SLOW_FLICK.maxV);
  });

  it("is zero after a pause or below the minimum speed", () => {
    const s = [
      { t: 900, x: 0 },
      { t: 930, x: 60 },
    ];
    expect(releaseVelocity(s, 1000)).toBe(0); // 70 ms since the last move
    const slow = [
      { t: 920, x: 0 },
      { t: 1000, x: 8 },
    ];
    expect(releaseVelocity(slow, 1000)).toBe(0); // 0.1 px/ms
  });
});

describe("coastPx", () => {
  it("follows v·tau·gain·(1 + boost·|v|) and keeps the sign", () => {
    expect(coastPx(1)).toBeCloseTo(280 * 0.6 * 1.1, 5);
    expect(coastPx(-2)).toBeCloseTo(-2 * 280 * 0.6 * 1.2, 5);
  });
});

describe("entryOrder / nextEntry", () => {
  it("is weight, reps, RIR for a bilateral set", () => {
    const o = entryOrder({
      weight: true,
      effort: true,
      unilateral: false,
      splitWeight: false,
    });
    expect(o).toEqual(["weight", "reps", "rir"]);
    expect(nextEntry(o, "rir")).toBeNull();
  });

  it("is one side at a time: weight, reps L, RIR L, reps R, RIR R", () => {
    const o = entryOrder({
      weight: true,
      effort: true,
      unilateral: true,
      splitWeight: false,
    });
    expect(o).toEqual(["weight", "reps", "rir", "repsR", "rirR"]);
    expect(nextEntry(o, "reps")).toBe("rir");
    expect(nextEntry(o, "rir")).toBe("repsR");
  });

  it("keeps an uneven stored pair's two weights in order", () => {
    expect(
      entryOrder({
        weight: true,
        effort: false,
        unilateral: true,
        splitWeight: true,
      }),
    ).toEqual(["weight", "reps", "weightR", "repsR"]);
  });
});

describe("padPress", () => {
  const w = { kind: "weight" as const, max: 500 };
  it("replaces the value on the first key, then appends", () => {
    const a = padPress({ ...w, text: "100", fresh: true, key: 8 });
    expect(a).toEqual({ text: "8", value: 8 });
    const b = padPress({ ...w, text: "8", fresh: false, key: 5 });
    expect(b).toEqual({ text: "85", value: 85 });
  });

  it("takes one decimal point and two decimals for weight only", () => {
    expect(padPress({ ...w, text: "102", fresh: false, key: "." })).toEqual({
      text: "102.",
      value: 102,
    });
    expect(padPress({ ...w, text: "102.25", fresh: false, key: 5 })).toBeNull();
    expect(padPress({ ...w, text: "1.5", fresh: false, key: "." })).toBeNull();
    expect(
      padPress({ kind: "reps", max: 100, text: "8", fresh: false, key: "." }),
    ).toBeNull();
  });

  it("trims with backspace, a fresh one included", () => {
    expect(padPress({ ...w, text: "100", fresh: true, key: "back" })).toEqual({
      text: "10",
      value: 10,
    });
    expect(padPress({ ...w, text: "1", fresh: false, key: "back" })).toEqual({
      text: "",
      value: null,
    });
  });

  it("clamps to max and treats RIR as one digit", () => {
    expect(
      padPress({ kind: "reps", max: 100, text: "99", fresh: false, key: 9 }),
    ).toEqual({ text: "100", value: 100 });
    expect(
      padPress({ kind: "rir", max: 5, text: "2", fresh: false, key: 7 }),
    ).toEqual({ text: "5", value: 5 });
    expect(
      padPress({ kind: "rir", max: 5, text: "2", fresh: false, key: "back" }),
    ).toEqual({ text: "", value: null });
  });
});
