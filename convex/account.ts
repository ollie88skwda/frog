// In-app account deletion (App Store guideline 5.1.1(v)): erase every row and
// file the caller owns, then delete their Clerk user. Safe to retry: each
// step is idempotent, and the Clerk step runs last so a failure leaves a
// signed-in user who can simply tap Delete again.
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalMutation } from "./_generated/server";
import { deleteClerkUser } from "./clerkDelete";
import type { UidTable } from "./lib";

// Children before parents. Every table here has a by_owner index.
const OWNED_TABLES = [
  "set_logs",
  "coach_events",
  "session_media",
  "session_exercises",
  "routine_sets",
  "routine_exercises",
  "sessions",
  "programs",
  "routines",
  "routine_folders",
  "exercise_favorites",
  "exercise_prefs",
  "tracked_conditions",
  "metrics",
  "exercises",
  "machines",
  "measurements",
  "user_prefs",
  "push_subscriptions",
  "api_tokens",
] as const satisfies readonly UidTable[];

/** Deletes up to `budget` of one owner's rows/files; returns how many were
 * touched (call until 0). Shared (published) exercises are kept but
 * anonymised: other users' routines may reference them. */
export const eraseBatch = internalMutation({
  args: { ownerId: v.string(), budget: v.number() },
  handler: async (ctx, { ownerId, budget }) => {
    if (!ownerId) throw new ConvexError("ownerId is required");
    let n = 0;
    for (const t of OWNED_TABLES) {
      const rows = await ctx.db
        .query(t)
        // biome-ignore lint/suspicious/noExplicitAny: every table here has by_owner
        .withIndex("by_owner" as any, (q: any) => q.eq("ownerId", ownerId))
        .take(budget - n);
      for (const r of rows) {
        await ctx.db.delete(r._id);
        n++;
      }
      if (n >= budget) return n;
    }
    // Offline-sync change log: orphan entries must not outlive the account.
    const logs = await ctx.db
      .query("sync_log")
      .withIndex("by_owner_ts", (q) => q.eq("ownerId", ownerId))
      .take(budget - n);
    for (const l of logs) {
      await ctx.db.delete(l._id);
      n++;
    }
    if (n >= budget) return n;
    const files = await ctx.db
      .query("files")
      .withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
      .take(budget - n);
    for (const f of files) {
      await ctx.storage.delete(f.storageId);
      await ctx.db.delete(f._id);
      n++;
    }
    if (n >= budget) return n;
    const shared = await ctx.db
      .query("exercises")
      .withIndex("by_created_by", (q) => q.eq("createdBy", ownerId))
      .take(budget - n);
    for (const e of shared) {
      await ctx.db.patch(e._id, { createdBy: null });
      n++;
    }
    return n;
  },
});

export const deleteMyAccount = action({
  args: {},
  handler: async (ctx): Promise<{ deleted: true }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity?.subject) throw new ConvexError("Not signed in");
    const secret = process.env.CLERK_SECRET_KEY;
    // Fail before touching data when the Clerk step cannot run.
    if (!secret) {
      throw new ConvexError(
        "Account deletion is not configured on this server (CLERK_NOT_CONFIGURED).",
      );
    }
    for (;;) {
      const n: number = await ctx.runMutation(internal.account.eraseBatch, {
        ownerId: identity.subject,
        budget: 500,
      });
      if (n === 0) break;
    }
    const res = await deleteClerkUser(identity.subject, secret);
    if (!res.ok) {
      throw new ConvexError(
        `Your data was erased but the sign-in record could not be removed (${res.code}${res.status ? ` ${res.status}` : ""}). Tap Delete again to retry.`,
      );
    }
    return { deleted: true };
  },
});
