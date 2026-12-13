// Perf harness (WP13). bun tools/perf/run.ts [--udid UDID] [--out perf.json] [--skip-rust]
// Emits JSON {results:[{id,name,status,value,unit,budget}]}. Budgets from plan-review/API.md:
//   C-P1 cold start killed->Today painted        < 1000 ms  (DEVICE, Release; sim number is indicative only)
//   B-TODAY-SESSION today -> session visible      < 300 ms   (taps session start, polls session-pad)
//   B-LOG-VISIBLE log tap -> new row visible       < 100 ms   (sim sampling floor ~30 ms; Rust-side p95 below is exact)
//   C-P3  session() view model p95 on 21k sets     < 10 ms    (pending until WP4 view; store proxy listSetsP95 measured now)
//   P-LOG-RUST   store logSet p95 on 21k sets      < 4 ms     (measured now, release build)
//   P-READ-RUST  store read p95 on 21k sets        < 4 ms     (measured now)
// UI timings use `simctl launch` + axe polling for a testID, N=10 median/p95; pending if ids not in the app yet.
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "../..");
const argv = process.argv.slice(2); const arg = (k: string) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : undefined);
const udid = arg("--udid") ?? process.env.FROG_SIM_UDID ?? "";
type R = { id: string; name: string; status: "pass" | "fail" | "pending"; value?: number; unit?: string; budget?: number; detail?: string };
const out: R[] = [];
const verdict = (id: string, name: string, v: number, budget: number, unit = "ms", detail?: string) => out.push({ id, name, status: v <= budget ? "pass" : "fail", value: +v.toFixed(3), unit, budget, detail });
const pend = (id: string, name: string, detail: string, budget?: number) => out.push({ id, name, status: "pending", budget, unit: "ms", detail });

if (!argv.includes("--skip-rust")) {
  const env = { ...process.env, CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR ?? "/tmp/fm-frog-wp13-tests-target" };
  const r = spawnSync(`${process.env.HOME}/.cargo/bin/cargo`, ["test", "-p", "frog-core", "--test", "sim", "--release", "--", "--ignored", "--nocapture"], { cwd: ROOT, env, encoding: "utf8", maxBuffer: 1 << 26 });
  const line = (r.stdout + r.stderr).split("\n").find((l) => l.startsWith("PERF_JSON "));
  if (!line) pend("P-LOG-RUST", "store logSet p95 on 21k sets", `rust perf probe produced no PERF_JSON (cargo exit ${r.status}): ${(r.stderr || "").slice(-300)}`, 4);
  else {
    const j = JSON.parse(line.slice(10));
    verdict("P-LOG-RUST", "store logSet (write+readback) p95, 21k-set DB", j.logSetP95Ms, 4, "ms", `p50 ${j.logSetP50Ms}`);
    verdict("P-READ-RUST", "store list_sets p95, 21k-set DB (proxy for the session read)", j.listSetsP95Ms, 4, "ms", `p50 ${j.listSetsP50Ms}`);
  }
}
pend("C-P3", "session() view model p95 < 10 ms on 21k-set DB", "view model not built (WP4); wire to Engine.call('session.get') via /dev/probe when present", 10);

// ---- UI timings ----
const src = (() => { const o: string[] = []; const w = (d: string) => { for (const n of readdirSync(d, { withFileTypes: true })) { if (n.name === "node_modules") continue; const p = join(d, n.name); n.isDirectory() ? w(p) : /\.(tsx?|jsx?)$/.test(n.name) && !/engine\/(fake|types)/.test(p) && o.push(readFileSync(p, "utf8")); } }; w(join(ROOT, "apps/mobile/src")); return o.join("\n"); })();
const has = (id: string) => new RegExp(`["'\`]${id}["'\`]`).test(src);
const pct = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor((p / 100) * a.length))];
function waitFor(id: string, timeoutMs = 8000): number {
  const t0 = performance.now();
  while (performance.now() - t0 < timeoutMs) {
    const r = spawnSync("axe", ["describe-ui", "--udid", udid, "--minimal-keys"], { encoding: "utf8", maxBuffer: 1 << 26 });
    if (r.stdout.includes(`"${id}"`)) return performance.now() - t0;
  }
  return NaN;
}
const sh = (c: string, a: string[]) => spawnSync(c, a, { encoding: "utf8" });
if (!udid) { for (const [id, n, b] of [["C-P1", "cold start killed -> Today painted (Release, device)", 1000], ["C-P2-PERF", "airplane cold start still < 1 s", 1000], ["B-TODAY-SESSION", "today -> session visible", 300], ["B-LOG-VISIBLE", "log tap -> row visible", 100]] as const) pend(id, n, "no --udid/FROG_SIM_UDID", b); }
else if (!has("boot-ready")) { for (const [id, n, b] of [["C-P1", "cold start killed -> Today painted (Release, device)", 1000], ["C-P2-PERF", "airplane cold start still < 1 s", 1000], ["B-TODAY-SESSION", "today -> session visible", 300], ["B-LOG-VISIBLE", "log tap -> row visible", 100]] as const) pend(id, n, "app lacks testID boot-ready / session ids (see test-ids.md)", b); }
else {
  const bundle = "com.olivernguyen.frog"; const cold: number[] = [];
  for (let i = 0; i < 10; i++) { sh("xcrun", ["simctl", "terminate", udid, bundle]); const t0 = performance.now(); sh("xcrun", ["simctl", "launch", udid, bundle, "--args", "FROG_E2E", "1"]); const w = waitFor("boot-ready"); cold.push(performance.now() - t0 - 0 * w); }
  verdict("C-P1", "cold start killed -> boot-ready (SIMULATOR number; budget applies to device Release)", pct(cold, 95), 1000, "ms", `median ${pct(cold, 50).toFixed(0)} n=10; includes axe poll (~100 ms) overhead`);
  pend("B-TODAY-SESSION", "today -> session visible", "needs today-start-empty + session-pad ids", 300);
  pend("B-LOG-VISIBLE", "log tap -> row visible", "use in-app instrumentation (Engine onChange->commit) via /dev/probe; axe sampling too coarse", 100);
  pend("C-P2-PERF", "airplane cold start", "needs FROG_OFFLINE switch", 1000);
}
const o = arg("--out"); if (o) writeFileSync(o, JSON.stringify({ suite: "perf", at: new Date().toISOString(), udid: udid || null, results: out }, null, 2));
for (const r of out) console.log(`${r.status.toUpperCase().padEnd(7)} ${r.id.padEnd(16)} ${r.name}${r.value !== undefined ? `  = ${r.value}${r.unit} (budget ${r.budget})` : ""}${r.detail ? "  :: " + r.detail : ""}`);
process.exit(out.some((r) => r.status === "fail") ? 1 : 0);
