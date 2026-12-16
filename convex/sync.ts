// Offline-sync surface for the phone's Rust store (docs: frog-rebuild/sync-contract.md).
// Additive only: nothing here changes an existing function's behaviour.
import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { TABLES } from "./data";
import { byUid, GLOBAL_READABLE, out, requireUser, type UidTable } from "./lib";
import { findOwned, insertRow, softDelete, updateRows } from "./rows";
import { GLOBAL_OWNER, PULL_OVERLAP_MS } from "./syncLog";

/** Tables the phone mirrors. api_tokens (hashes) and push_subscriptions
 * (browser endpoints) stay server-side. */
export const SYNC_TABLES = TABLES.filter(
  (t) => t !== "api_tokens" && t !== "push_subscriptions",
) as UidTable[];
const isSyncTable = (t: string): t is UidTable =>
  (SYNC_TABLES as string[]).includes(t);

/** Server clock; read BEFORE a snapshot, then pull(since = thatTs). */
export const head = query({
  args: {},
  handler: async (ctx) => {
    await requireUser(ctx);
    return { ts: Date.now() };
  },
});

type Change = { table: string; id: string; op: "put" | "gone"; ts: number; row: unknown };

async function readLog(ctx: any, key: string, since: number, global: boolean, opts: any) {
  const res = await ctx.db
    .query("sync_log")
    .withIndex("by_owner_ts", (q: any) => q.eq("ownerId", key).gte("ts", Math.max(0, since - PULL_OVERLAP_MS)))
    .paginate(opts);
  const changes: Change[] = [];
  for (const e of res.page) {
    if (!isSyncTable(e.table) || (global && !GLOBAL_READABLE.has(e.table))) continue;
    const row = await byUid(ctx, e.table, e.rowId);
    const rowOwner = row ? ((row as any).ownerId as string | null) : null;
    const allowed = global ? rowOwner === null : rowOwner === key;
    changes.push(
      row && allowed
        ? { table: e.table, id: e.rowId, op: "put", ts: e.ts, row: out(row as any) }
        : { table: e.table, id: e.rowId, op: "gone", ts: e.ts, row: null },
    );
  }
  return { changes, isDone: res.isDone, continueCursor: res.continueCursor };
}

/** Rows written since `since` (ms), tombstones included, oldest write first.
 * Page with paginationOpts until isDone; then store max(change.ts) (or the
 * pre-snapshot head.ts) as the next `since`. Upserts are idempotent, so the
 * overlap window re-delivering rows is harmless. */
export const pull = query({
  args: { since: v.number(), global: v.optional(v.boolean()), paginationOpts: paginationOptsValidator },
  handler: async (ctx, a) => {
    const me = await requireUser(ctx);
    return await readLog(ctx, a.global ? GLOBAL_OWNER : me, a.since, !!a.global, a.paginationOpts);
  },
});

/** Snapshot page of one table (own rows incl. tombstones, or the global rows).
 * `published: true` (exercises only) pages the caller's own PUBLISHED
 * exercises (ownerId null, createdBy = caller; plan-review M5): they are not
 * under by_owner = me, and the bundled seed predates them. */
export const snapshotPage = query({
  args: {
    table: v.string(),
    global: v.optional(v.boolean()),
    published: v.optional(v.boolean()),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, a) => {
    const me = await requireUser(ctx);
    if (!isSyncTable(a.table)) return { page: [], isDone: true, continueCursor: "" };
    if (a.published) {
      if (a.table !== "exercises") return { page: [], isDone: true, continueCursor: "" };
      const res = await ctx.db
        .query("exercises")
        .withIndex("by_created_by", (q) => q.eq("createdBy", me))
        .paginate(a.paginationOpts);
      return {
        page: res.page.filter((r) => r.ownerId === null).map((r) => out(r as any)),
        isDone: res.isDone,
        continueCursor: res.continueCursor,
      };
    }
    if (a.global && !GLOBAL_READABLE.has(a.table)) return { page: [], isDone: true, continueCursor: "" };
    const res = await ctx.db
      .query(a.table)
      .withIndex("by_owner" as any, (q: any) => q.eq("ownerId", a.global ? null : me))
      .paginate(a.paginationOpts);
    return { page: res.page.map((r) => out(r as any)), isDone: res.isDone, continueCursor: res.continueCursor };
  },
});

const op = v.object({
  opId: v.string(),
  kind: v.union(v.literal("put"), v.literal("patch"), v.literal("delete")),
  table: v.string(),
  id: v.string(),
  row: v.optional(v.any()),
  patch: v.optional(v.any()),
  ts: v.number(),
  // Account the phone queued this op under (B1). Rejected when it differs
  // from the token's subject, so a queue can never land in another account.
  userId: v.optional(v.string()),
});

/** Device clocks may run ahead; never let one win forever (contract 2.5). */
export const MAX_SKEW_MS = 60_000;

type Result = {
  opId: string;
  status: "ok" | "noop" | "stale" | "tombstoned" | "rejected";
  code?: string;
  message?: string;
};

type Row = Record<string, unknown>;
type Ctx = MutationCtx;

async function liveIds(ctx: Ctx, table: UidTable, me: string, where: Row): Promise<string[]> {
  const rows = await findOwned(ctx, table, me, where);
  return rows.filter((r) => r.deletedAt == null).map((r) => r.id as string);
}

/** Same child-first cascades the web mutations run (sessions:remove /
 * deleteBlock, routines:update), so sets/blocks the phone has not pulled yet
 * do not survive a parent delete (plan-review M3). */
async function deleteBlocks(ctx: Ctx, me: string, blockIds: string[], ts: number) {
  if (blockIds.length === 0) return;
  const sets = await liveIds(ctx, "set_logs", me, { sessionExerciseId: blockIds });
  if (sets.length) await softDelete(ctx, "set_logs", me, { id: sets }, ts);
  await softDelete(ctx, "session_exercises", me, { id: blockIds }, ts);
}
async function deleteRoutineExercises(ctx: Ctx, me: string, ids: string[], ts: number) {
  if (ids.length === 0) return;
  const sets = await liveIds(ctx, "routine_sets", me, { routineExerciseId: ids });
  if (sets.length) await softDelete(ctx, "routine_sets", me, { id: sets }, ts);
  await softDelete(ctx, "routine_exercises", me, { id: ids }, ts);
}
async function cascadeDelete(ctx: Ctx, t: UidTable, me: string, id: string, ts: number, alreadyDeleted: boolean) {
  if (t === "sessions") {
    await deleteBlocks(ctx, me, await liveIds(ctx, "session_exercises", me, { sessionId: id }), ts);
  } else if (t === "session_exercises") {
    await deleteBlocks(ctx, me, [id], ts);
    return;
  } else if (t === "routines") {
    await deleteRoutineExercises(ctx, me, await liveIds(ctx, "routine_exercises", me, { routineId: id }), ts);
  } else if (t === "routine_exercises") {
    await deleteRoutineExercises(ctx, me, [id], ts);
    return;
  } else if (t === "routine_folders") {
    // routines:deleteFolder unfiles instead of deleting.
    const filed = await liveIds(ctx, "routines", me, { folderId: id });
    if (filed.length) await updateRows(ctx, "routines", me, { id: filed }, { folderId: null, updatedAt: ts });
  }
  if (!alreadyDeleted) await softDelete(ctx, t, me, { id }, ts);
}

/** Stable routing codes for the phone (m1). */
function codeFor(msg: string): string {
  if (/: duplicate /.test(msg)) return "UNIQUE_CONFLICT";
  if (/: file not found$/.test(msg)) return "FILE_NOT_FOUND";
  if (/: id conflict$/.test(msg)) return "ID_CONFLICT";
  if (/^[a-z_]+\.[A-Za-z]+: [a-z_]+ \S+ not found$/.test(msg)) return "PARENT_MISSING";
  return "REJECTED";
}

/** Applies a batch of idempotent ops in order, each isolated: one bad op
 * never fails the batch. Same ownership rules as rows:insert / rows:update.
 *
 * Conflict rules (contract 2.5, plan-review M1/M2/M3, B1):
 * - ts and updatedAt are clamped to now + 60 s.
 * - op.userId, when sent, must equal the token subject, else USER_MISMATCH.
 * - put on a NEW id inserts; put on an existing own row PATCHES only the
 *   fields the client sent (unknown/newer server fields survive), and is
 *   `stale` when the server row's updatedAt is newer than the put's.
 * - patch is `stale` when existing.updatedAt > op.ts (per-row rule: the
 *   phone drops it, pulls the server row and re-applies if it still wants
 *   it); otherwise applied with updatedAt = max(existing, ts).
 * - delete wins over everything, cascades like the web mutations. */
export const push = mutation({
  args: { ops: v.array(op), userId: v.optional(v.string()) },
  handler: async (ctx, { ops, userId }): Promise<Result[]> => {
    const me = await requireUser(ctx);
    if (userId !== undefined && userId !== me) {
      return ops.map((o) => ({ opId: o.opId, status: "rejected" as const, code: "USER_MISMATCH" }));
    }
    if (ops.length > 100) return ops.map((o) => ({ opId: o.opId, status: "rejected" as const, code: "BATCH_TOO_LARGE" }));
    const cap = Date.now() + MAX_SKEW_MS;
    const clamp = (n: number) => Math.min(n, cap);
    const results: Result[] = [];
    for (const o of ops) {
      const r: Result = { opId: o.opId, status: "ok" };
      results.push(r);
      try {
        if (o.userId !== undefined && o.userId !== me) {
          r.status = "rejected"; r.code = "USER_MISMATCH"; continue;
        }
        if (!isSyncTable(o.table) || o.table === "machine_catalog") {
          r.status = "rejected"; r.code = "TABLE_NOT_SYNCED"; continue;
        }
        const t = o.table;
        const ts = clamp(o.ts);
        const existing = (await byUid(ctx, t, o.id)) as any;
        if (existing && existing.ownerId !== me) { r.status = "noop"; r.code = "NOT_OWNED"; continue; }
        if (o.kind === "put") {
          const row: Row = { ...(o.row as Row), id: o.id };
          const incoming = clamp(typeof row.updatedAt === "number" ? row.updatedAt : ts);
          row.updatedAt = incoming;
          if (typeof row.createdAt === "number") row.createdAt = clamp(row.createdAt);
          if (!existing) {
            await insertRow(ctx, t, me, row);
          } else if (existing.updatedAt > incoming) {
            r.status = "stale";
          } else {
            // M1: never replace the row; fields the phone does not model stay.
            const { id: _id, ...fields } = row;
            await updateRows(ctx, t, me, { id: o.id }, fields);
          }
        } else if (o.kind === "patch") {
          if (!existing) { r.status = "noop"; r.code = "NOT_FOUND"; continue; }
          const p = (o.patch ?? {}) as Row;
          if (existing.deletedAt != null && p.deletedAt === undefined) { r.status = "tombstoned"; continue; }
          if (existing.updatedAt > ts) { r.status = "stale"; continue; }
          await updateRows(ctx, t, me, { id: o.id }, { ...p, updatedAt: Math.max(existing.updatedAt, ts) });
        } else {
          if (!existing) { r.status = "noop"; r.code = "NOT_FOUND"; continue; }
          await cascadeDelete(ctx, t, me, o.id, ts, existing.deletedAt != null);
        }
      } catch (e: any) {
        const msg = typeof e?.data === "string" ? e.data : String(e?.message ?? e).slice(0, 200);
        r.status = "rejected";
        r.code = codeFor(msg);
        r.message = msg;
      }
    }
    return results;
  },
});
