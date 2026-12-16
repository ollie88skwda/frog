// m2 guard: every server write to a synced table must be followed by a sync
// `touch`, or the phone never sees it. Fails (exit 1) on any
// ctx.db.insert/patch/replace in convex/ with no `touch(` within 4 lines
// after it, unless it targets a non-synced table or is allowlisted.
//   bun scripts/check-sync-touch.ts
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const DIR = join(import.meta.dir, "../convex");
// file -> why it is exempt
const ALLOW_FILES: Record<string, string> = {
  "syncLog.ts": "the log itself",
  "files.ts": "storage rows, not synced",
  "tokenApi.ts": "api_tokens.lastUsedAt, not synced",
  "account.ts": "hard erase; sync_log cleaned in the same batch",
};
const NON_SYNCED = /ctx\.db\.(insert|patch|replace)\(\s*"(files|sync_log|api_tokens|push_subscriptions)"/;

const bad: string[] = [];
for (const f of readdirSync(DIR).filter((f) => f.endsWith(".ts"))) {
  if (ALLOW_FILES[f]) continue;
  const lines = readFileSync(join(DIR, f), "utf8").split("\n");
  lines.forEach((line, i) => {
    if (!/ctx\.db\.(insert|patch|replace)\(/.test(line)) return;
    const stmt = lines.slice(i, i + 3).join(" ");
    if (NON_SYNCED.test(stmt)) return;
    const near = lines.slice(i, i + 5).join("\n");
    if (!/\btouch\(/.test(near)) bad.push(`${f}:${i + 1}: ${line.trim()}`);
  });
}
if (bad.length) {
  console.error(
    `SYNC_TOUCH_MISSING: ${bad.length} write(s) with no touch() within 4 lines. ` +
      "Add `await touch(ctx, owner, table, rowId)` after the write, or allowlist the file in scripts/check-sync-touch.ts with a reason.\n" +
      bad.join("\n"),
  );
  process.exit(1);
}
console.log("sync touch guard: ok");
