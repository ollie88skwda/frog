// Static text-size audit of apps/mobile/src: body >=17pt, nothing <13pt. Text size is not exposed by the
// iOS accessibility tree, so check the source. Rules (no overlap with the runtime audit):
//   fontSize literal < 13 anywhere  -> violation
//   <Text> without fontSize and without a theme text component -> counted as default (17), fine
//   fontSize 13..16 allowed only for captions: reported as "caption" count, listed so a human can judge; not a failure.
// Usage: bun e2e/lib/static-type-audit.ts [srcDir]   -> JSON on stdout, exit 1 on violations.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
export function walk(d: string, o: string[] = []): string[] { for (const n of readdirSync(d)) { const p = join(d, n); if (n === "node_modules") continue; statSync(p).isDirectory() ? walk(p, o) : /\.(tsx?|jsx?)$/.test(n) && o.push(p); } return o; }
export function audit(src: string) {
  const violations: string[] = []; const captions: string[] = []; let files = 0;
  for (const f of walk(src)) {
    if (/\/engine\/(fake|types)\.ts$|\.test\./.test(f)) continue; files++;
    readFileSync(f, "utf8").split("\n").forEach((l, i) => {
      for (const m of l.matchAll(/fontSize\s*[:=]\s*\{?\s*(\d+(?:\.\d+)?)/g)) { const n = Number(m[1]); const loc = `${f.replace(src, "src")}:${i + 1} fontSize ${n}`; if (n < 13) violations.push(loc); else if (n < 17) captions.push(loc); }
      for (const m of l.matchAll(/\btext-\[(\d+)px\]/g)) { const n = Number(m[1]); const loc = `${f.replace(src, "src")}:${i + 1} text-[${n}px]`; if (n < 13) violations.push(loc); else if (n < 17) captions.push(loc); }
      for (const m of l.matchAll(/\btext-(xs)\b/g)) captions.push(`${f.replace(src, "src")}:${i + 1} text-xs (12pt) ${m[0]}`), violations.push(`${f.replace(src, "src")}:${i + 1} text-xs is 12pt (<13)`);
    });
  }
  return { files, violations, captionCount: captions.length };
}
if (import.meta.main) { const r = audit(process.argv[2] ?? join(import.meta.dir, "../../src")); console.log(JSON.stringify(r, null, 2)); process.exit(r.violations.length ? 1 : 0); }
