import { expect, test } from "bun:test";
import { joinRows } from "./rows";

const at = (text: string, x: number, y: number, page = 0) => ({
  text,
  x,
  y,
  h: 0.02,
  page,
  confidence: 1,
});

test("a table row read in pieces becomes one line, in order", () => {
  expect(
    joinRows([
      at("102.5 kg × 6", 0.2, 0.67),
      at("Bench Press", 0.05, 0.82),
      at("2", 0.05, 0.671),
      at("60 kg × 8", 0.2, 0.749),
      at("W", 0.05, 0.752),
    ]).map((l) => l.text),
  ).toEqual(["Bench Press", "W 60 kg × 8", "2 102.5 kg × 6"]);
});

test("the same height on another page is another line", () => {
  expect(
    joinRows([at("b", 0, 0.5, 1), at("a", 0, 0.5)]).map((l) => l.text),
  ).toEqual(["a", "b"]);
});
