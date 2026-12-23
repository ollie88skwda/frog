import { expect, test } from "bun:test";
import { fmtVolume, fmtWeight } from "./format";

test("big numbers are readable", () => {
  expect(fmtVolume(1_117_400, "kg")).toBe("1.1M kg");
  expect(fmtVolume(6027.1 * 1000, "kg")).toBe("6M kg");
  expect(fmtVolume(52_000, "kg")).toBe("52k kg");
  expect(fmtWeight(3516.5, "kg")).toBe("3,516.5");
});
