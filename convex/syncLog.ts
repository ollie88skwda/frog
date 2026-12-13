// Change marker for offline sync: every write path calls `touch`, which stamps
// the row's log entry with the current time. Pull reads the log, never scans
// the data tables. Touching only the row's own log entry means two writes to
// different rows never conflict (frog-rebuild/sync-contract.md §3).
import type { MutationCtx } from "./_generated/server";

export const GLOBAL_OWNER = "__global__";
/** Pull re-reads this far behind the client cursor: a mutation stamps `ts`
 * at start but commits later, so a slower one can land behind a faster one. */
export const PULL_OVERLAP_MS = 60_000;

export async function touch(
  ctx: MutationCtx,
  owner: string | null,
  table: string,
  rowId: string,
  fresh = false,
): Promise<void> {
  const key = owner ?? GLOBAL_OWNER;
  const ts = Date.now();
  // A just-inserted row cannot have a log entry yet (purges delete both), so
  // skip the lookup: halves the extra cost on bulk inserts (importBatch).
  if (fresh) {
    await ctx.db.insert("sync_log", { ownerId: key, ts, table, rowId });
    return;
  }
  const prior = await ctx.db
    .query("sync_log")
    .withIndex("by_row", (q) =>
      q.eq("ownerId", key).eq("table", table).eq("rowId", rowId),
    )
    .first(); // first(): tolerate a stale entry
  if (prior) await ctx.db.patch(prior._id, { ts });
  else await ctx.db.insert("sync_log", { ownerId: key, ts, table, rowId });
}
