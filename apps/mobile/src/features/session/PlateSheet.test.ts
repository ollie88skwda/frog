import { expect, test } from "bun:test";
import { platesPerSide } from "./plates";

test("greedy per side", () => {
  expect(platesPerSide(100, 20, [25, 20, 10, 5, 2.5, 1.25])).toEqual({ plates: [25, 10, 5], remainder: 0, belowBar: false });
  expect(platesPerSide(135, 45, [45, 25, 10, 5, 2.5]).plates).toEqual([45]);
});
test("remainder and below bar", () => {
  expect(platesPerSide(61, 20, [20, 5]).remainder).toBe(1);
  expect(platesPerSide(15, 20, [5]).belowBar).toBe(true);
});
