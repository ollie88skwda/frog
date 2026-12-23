import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { addHost, dropHost, topHost } from "./toastHosts";

test("a message shows on what is on top, and moves down when that closes", () => {
  let h: number[] = [];
  expect(topHost(h)).toBe(0);
  h = addHost(h, 1); // Today
  h = addHost(h, 2); // the workout over it
  h = addHost(h, 3); // a sheet in the workout
  expect(topHost(h)).toBe(3);
  h = dropHost(h, 3);
  expect(topHost(h)).toBe(2);
  expect(topHost(dropHost(h, 1))).toBe(2); // one underneath going away changes nothing
});

test("everything drawn over the root view can show a message", () => {
  const root = join(import.meta.dir, "..");
  const read = (f: string) => readFileSync(join(root, f), "utf8");
  const files = (readdirSync(root, { recursive: true }) as string[]).filter(
    (f) => f.endsWith(".tsx"),
  );
  const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;
  const modals = files.filter((f) => read(f).includes("<Modal"));
  expect(modals.length).toBeGreaterThan(3);
  expect(
    modals.filter(
      (f) => count(read(f), /<ToastHost/g) < count(read(f), /<Modal/g),
    ),
  ).toEqual([]);
  expect(read("app/_layout.tsx")).toContain("<ToastHost");
  expect(read("features/session/SessionScreen.tsx")).toContain("<ToastHost");
});
