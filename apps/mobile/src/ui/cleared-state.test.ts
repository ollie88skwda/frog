import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// React Compiler reads `item!.set.id` while rendering, even when the code only uses it inside a press handler. A sheet's
// item starts as null and is cleared as it closes, so that read crashes the screen (Save workout did, build 23 work).
// Hand the value to the handler instead: `onSave={(id, patch) => ...}`.
const clearedReads = (src: string) =>
  [...src.matchAll(/const \[(\w+), \w+\] = useState(?:<.*?>)?\((?:null)?\)/g)]
    .map((m) => m[1]!)
    .filter((name) => new RegExp(`\\b${name}!\\.`).test(src));

test("spots the mistake that crashed Save workout", () => {
  expect(
    clearedReads(
      "const [open, setOpen] = useState<{ set: Row; n: number } | null>(null);\n onDelete={() => del(open!.set.id)}",
    ),
  ).toEqual(["open"]);
  expect(
    clearedReads(
      "const [open, setOpen] = useState<Row | null>(null);\n onDelete={() => open && del(open.id)}",
    ),
  ).toEqual([]);
});

test("no screen reads a sheet's item as if it were always there", () => {
  const root = join(import.meta.dir, "..");
  const files = (readdirSync(root, { recursive: true }) as string[]).filter(
    (f) => f.endsWith(".tsx"),
  );
  expect(files.length).toBeGreaterThan(50);
  expect(
    files.flatMap((f) =>
      clearedReads(readFileSync(join(root, f), "utf8")).map(
        (n) => `${f}: ${n}`,
      ),
    ),
  ).toEqual([]);
});
