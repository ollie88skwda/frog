// Usage: bun crates/frog-domain/parity/run.ts [module...]
// Each parity/gen/<module>.ts default-exports (rng) => Record<fnName, Array<{input, output}>>.
// It must call the real TS function(s) from packages/core/src to produce `output`.
// Writes parity/fixtures/<module>.json. NaN/undefined/Infinity are normalized as JSON.stringify does.
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { makeRng } from "./rng";

const dir = import.meta.dir;
const only = process.argv.slice(2);
const mods = readdirSync(join(dir, "gen")).filter((f) => f.endsWith(".ts")).map((f) => f.slice(0, -3)).filter((m) => !only.length || only.includes(m));
for (const m of mods) {
  const gen = (await import(join(dir, "gen", `${m}.ts`))).default as (r: ReturnType<typeof makeRng>) => Record<string, { input: unknown; output: unknown }[]>;
  const out = gen(makeRng(1212));
  // round-trip through JSON so fixtures hold exactly what Rust will see
  writeFileSync(join(dir, "fixtures", `${m}.json`), JSON.stringify(out));
  console.log(m, Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])));
}
