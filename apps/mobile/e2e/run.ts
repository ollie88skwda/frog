// Maestro driver (WP13). bun apps/mobile/e2e/run.ts [--udid UDID] [--json out.json] [--only ID]
// For each flows/*.yaml: read `# check:` and `# requires:` ids. If any required testID is not present in
// apps/mobile/src (string/template match), the check is PENDING (never faked). Otherwise run maestro on the
// booted sim, then the flow's `# audit:` rule on the accessibility tree. Static type audit always runs.
// Reference device: iPhone 13 class, 390x844 (set UDID via --udid or FROG_SIM_UDID).
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { audit } from "./lib/static-type-audit";
import { describe, flatten, fit, overflow, targets } from "./lib/ui-audit";

const argv = process.argv.slice(2); const arg = (k: string) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : undefined);
const udid = arg("--udid") ?? process.env.FROG_SIM_UDID ?? ""; const only = arg("--only");
const SRC = join(import.meta.dir, "../src"); const FLOWS = join(import.meta.dir, "flows");
type Outcome = { id: string; name: string; status: "pass" | "fail" | "pending"; detail?: string };
const results: Outcome[] = [];

function srcText(): string { const o: string[] = []; const w = (d: string) => { for (const n of readdirSync(d, { withFileTypes: true })) { if (n.name === "node_modules") continue; const p = join(d, n.name); if (n.isDirectory()) w(p); else if (/\.(tsx?|jsx?)$/.test(n.name) && !/engine\/(fake|types)/.test(p)) o.push(readFileSync(p, "utf8")); } }; w(SRC); return o.join("\n"); }
const text = srcText();
// An id is "present" when it appears as a quoted literal, or its static prefix appears in a template (`row-${id}` style).
const hasId = (id: string) => { const e = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); if (new RegExp(`testID=["'{\`][^\\n]*${e}`).test(text) || new RegExp(`["'\`]${e}["'\`]`).test(text)) return true; const pre = id.replace(/-(\d+|<[^>]+>)$/, "-"); return pre !== id && new RegExp(`["'\`]${pre.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\$\\{`).test(text); };

const meta = (f: string) => { const t = readFileSync(join(FLOWS, f), "utf8"); const g = (k: string) => t.match(new RegExp(`^# ${k}:\\s*(.*)$`, "m"))?.[1]?.trim(); return { check: g("check")!, requires: (g("requires") ?? "").split(",").map((s) => s.trim()).filter(Boolean), audit: g("audit") }; };

// static: text size
{ const r = audit(SRC); results.push({ id: "B-TYPE-STATIC", name: "no fontSize < 13pt in source (body >=17 reviewed via captionCount)", status: r.violations.length ? "fail" : "pass", detail: r.violations.length ? r.violations.slice(0, 5).join("; ") : `${r.files} files, ${r.captionCount} caption-size (13-16pt) uses` }); }

let sim = true;
if (!udid) sim = false;
for (const f of readdirSync(FLOWS).filter((x) => x.endsWith(".yaml")).sort()) {
  const m = meta(f); const id = m.check.split(/\s+/)[0]; const name = m.check.replace(/^\S+\s+behavior:\s*/, "");
  if (only && only !== id) continue;
  const missing = m.requires.filter((r) => !hasId(r));
  if (missing.length) { results.push({ id, name, status: "pending", detail: `missing testIDs: ${missing.slice(0, 8).join(",")}${missing.length > 8 ? ` (+${missing.length - 8})` : ""}` }); continue; }
  if (!sim) { results.push({ id, name, status: "pending", detail: "no simulator UDID (pass --udid or FROG_SIM_UDID; iPhone 13-class 390x844) / app not installed" }); continue; }
  const r = spawnSync("maestro", ["--udid", udid, "test", join(FLOWS, f)], { encoding: "utf8" });
  if (r.status !== 0) { results.push({ id, name, status: "fail", detail: `maestro: ${(r.stdout + r.stderr).split("\n").filter((l) => /FAILED|failed|Assertion|not found/i.test(l)).slice(0, 3).join(" | ") || "exit " + r.status}` }); continue; }
  const bad: string[] = [];
  if (m.audit) { const all = flatten(describe(udid)); const a = m.audit.match(/^fit=(\S+)/); if (a) bad.push(...fit(all, a[1].split(","))); if (/^all/.test(m.audit)) bad.push(...targets(all), ...overflow(all)); }
  if (id === "B-READABLE") {
    for (const tab of ["tab-today", "tab-plan", "tab-progress", "tab-you"]) { spawnSync("maestro", ["--udid", udid, "test", "-e", `TAB=${tab}`, join(import.meta.dir, "lib/tap-tab.yaml")]); const all = flatten(describe(udid)); bad.push(...targets(all).map((x) => `${tab}: target ${x}`), ...overflow(all).map((x) => `${tab}: overflow ${x}`)); }
  }
  results.push({ id, name, status: bad.length ? "fail" : "pass", detail: bad.slice(0, 6).join("; ") || undefined });
}
// Checks that need XCUITest or a real device are declared here, not faked.
for (const [id, name, why] of [
  ["C-W1", "widget/Live Activity: lock-screen Log with app killed adds one set", "XCUITest target (WP11) + device; Maestro cannot drive Live Activities. See apps/mobile/e2e/xcuitest/README.md"],
  ["C-W2", "intent log + JS log at the same moment: no duplicate, no deadlock", "needs WP11 intents + WP1 singleton; XCUITest/scripted run"],
  ["B-WIDGET-ONE-TAP", "widget shows next set; one tap on Log logs it", "XCUITest (WP11)"],
] as const) if (!only || only === id) results.push({ id, name, status: "pending", detail: why });

const c = (s: string) => results.filter((r) => r.status === s).length;
if (arg("--json")) writeFileSync(arg("--json")!, JSON.stringify({ suite: "e2e", at: new Date().toISOString(), udid: udid || null, results }, null, 2));
for (const r of results) console.log(`${r.status.toUpperCase().padEnd(7)} ${r.id.padEnd(18)} ${r.name}${r.detail ? "  :: " + r.detail : ""}`);
console.log(`E2E: ${c("pass")} pass, ${c("fail")} fail, ${c("pending")} pending`);
process.exit(c("fail") ? 1 : 0);
