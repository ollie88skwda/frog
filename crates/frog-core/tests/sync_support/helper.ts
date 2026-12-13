// Test helper for crates/frog-core/tests/sync_e2e.rs. Runs from the repo root.
//   bun helper.ts mint <sub> [expOffsetSec]   -> prints a JWT (negative offset = already expired)
//   bun helper.ts counts <sub>                -> JSON {table: rows incl. tombstones} via admin
//   bun helper.ts erase <sub>                 -> account:eraseBatch until 0 (what deleteMyAccount does, minus Clerk)
//   bun helper.ts seed <sub> [weeks]          -> seed-dev-account.ts for an e2e-* identity
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { adminClient } from "../../../../scripts/convex/admin-client";
import { loadOrCreateTestAuth } from "../../../../scripts/convex-test-auth";

const ROOT = join(import.meta.dir, "../../../..");
const [cmd, sub, extra] = process.argv.slice(2);
if (!sub || !/^e2e-[a-z0-9-]+$/.test(sub)) throw new Error(`HELPER_BAD_SUB: ${sub} (test identities must match e2e-[a-z0-9-]+)`);
if (cmd === "mint") {
  const auth = await loadOrCreateTestAuth(process.env.FROG_TEST_KEY!);
  const off = Number(extra ?? 3600);
  process.stdout.write(await auth.mint(sub, { exp: Math.floor(Date.now() / 1000) + off }));
} else if (cmd === "counts") {
  const { TABLES } = await import("../../../../convex/data");
  const c = await adminClient().counts(TABLES.filter((t) => t !== "machine_catalog"), sub);
  process.stdout.write(JSON.stringify(c));
} else if (cmd === "erase") {
  const db = adminClient();
  let n = 0;
  for (;;) {
    const k: number = await (db.client as any).mutation("account:eraseBatch", { ownerId: sub, budget: 500 });
    if (!k) break;
    n += k;
  }
  process.stdout.write(String(n));
} else if (cmd === "seed") {
  const r = spawnSync("bun", [join(ROOT, "scripts/seed-dev-account.ts"), "--owner", sub, "--weeks", extra ?? "12"], { cwd: ROOT, stdio: ["ignore", "inherit", "inherit"] });
  if (r.status !== 0) throw new Error("HELPER_SEED_FAILED");
} else throw new Error(`HELPER_UNKNOWN_CMD: ${cmd}`);
