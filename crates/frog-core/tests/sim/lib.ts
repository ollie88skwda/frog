// Sync simulation library (WP13). Talks to a LOCAL Convex backend running this
// checkout's convex/ with TEST_JWKS (backend.sh). Refuses non-local targets.
import { loadOrCreateTestAuth, type TestAuth } from "../../../../scripts/convex-test-auth";
import { adminClient } from "../../../../scripts/convex/admin-client";

export const URL_ = process.env.CONVEX_URL ?? "http://127.0.0.1:3910";
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(URL_)) {
  throw new Error(`SIM_TARGET_NOT_LOCAL: refusing ${URL_}. Sim only runs on a local backend (backend.sh up).`);
}
export const auth: TestAuth = await loadOrCreateTestAuth(process.env.FROG_TEST_KEY ?? "/tmp/frog-sim-be/key.json");
export const admin = () => adminClient({ url: URL_, adminKey: process.env.CONVEX_ADMIN_KEY! });
export const uid = () => crypto.randomUUID();
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type Raw = { http: number; status?: string; value?: any; errorMessage?: string; errorData?: any; code?: string };
/** Raw call: never throws, exposes HTTP code + body (contract 2.6: branch on body.status then HTTP). */
export async function call(kind: "query" | "mutation", fn: string, args: any, token: string | null): Promise<Raw> {
  const res = await fetch(`${URL_}/api/${kind}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ path: fn, format: "json", args }),
  });
  const text = await res.text();
  let b: any = {};
  try { b = JSON.parse(text); } catch { b = { code: "NONJSON", errorMessage: text.slice(0, 200) }; }
  return { http: res.status, ...b };
}

export type Op = { opId: string; kind: "put" | "patch" | "delete"; table: string; id: string; row?: any; patch?: any; ts: number; userId?: string };
export type Res = { opId: string; status: "ok" | "noop" | "stale" | "tombstoned" | "rejected"; code?: string };

/** Token provider = what JS gives Rust. `calls` counts fetches (assert one refresh per 401). */
export class Tokens {
  calls = 0;
  constructor(public sub: string, public mode: "ok" | "expired-once" | "expired-always" | "none" = "ok") {}
  async get(): Promise<string | null> {
    this.calls++;
    if (this.mode === "none") return null;
    const bad = this.mode === "expired-always" || (this.mode === "expired-once" && this.calls === 1);
    return auth.mint(this.sub, bad ? { exp: Math.floor(Date.now() / 1000) - 100 } : {});
  }
}

export type Row = Record<string, any>;
export const SYNC_ORDER = ["sessions", "session_exercises", "set_logs"] as const;

/** A phone, contract-conformant (sync-contract 2.1-2.7 + WP0c rules). This is the
 * REFERENCE device: it validates the harness and the server rules today. The Rust
 * adapter (RustDevice, pending WP3) must pass the same checks unchanged. */
export interface Device {
  name: string;
  sub: string;
  startSession(title?: string): Promise<string>;
  addBlock(sessionId: string, exerciseId: string): Promise<string>;
  logSet(blockId: string, setNo: number, weightKg: number, reps: number): Promise<string>;
  patchSet(setId: string, patch: Row): void;
  renameSession(sessionId: string, title: string): void;
  deleteSession(sessionId: string): void;
  setOffline(v: boolean): void;
  sync(): Promise<{ pushed: number; pulled: number }>;
  outboxCount(): number;
  liveRows(table: string): Row[];
  allRows(table: string): Row[];
  /** Wipe local state (sign-out/account switch). */
  wipe(): void;
  /** Re-point to a new user token provider WITHOUT wiping (the dangerous B1 path). */
  switchTokens(t: Tokens): void;
}

export class RefDevice implements Device {
  tables: Record<string, Map<string, Row>> = {};
  outbox: (Op & { seq: number; attempts: number })[] = [];
  seq = 0; pullSince = 0; offline = false; snapshotDone = false;
  userId: string; tokenRefreshes = 0;
  constructor(public name: string, public sub: string, public tokens: Tokens) {
    this.userId = sub; this.wipe();
  }
  wipe() { this.tables = Object.fromEntries(SYNC_ORDER.map((t) => [t, new Map()])); this.outbox = []; this.pullSince = 0; this.snapshotDone = false; }
  switchTokens(t: Tokens) { this.tokens = t; }
  setOffline(v: boolean) { this.offline = v; }
  outboxCount() { return this.outbox.length; }
  liveRows(t: string) { return [...this.tables[t].values()].filter((r) => r.deletedAt == null); }
  allRows(t: string) { return [...this.tables[t].values()]; }
  private now() { return Date.now(); }

  /** Local write = row + outbox op in one step; collapse IN PLACE (M4: keeps seq). */
  private write(kind: "put" | "patch" | "delete", table: string, id: string, rowOrPatch: Row) {
    const ts = this.now();
    const cur = this.tables[table].get(id);
    if (kind === "put") this.tables[table].set(id, { ...rowOrPatch, updatedAt: ts, deletedAt: rowOrPatch.deletedAt ?? null, _dirty: true });
    else if (kind === "patch" && cur) this.tables[table].set(id, { ...cur, ...rowOrPatch, updatedAt: ts, _dirty: true });
    else if (kind === "delete" && cur) this.tables[table].set(id, { ...cur, updatedAt: ts, deletedAt: ts, _dirty: true });
    const pending = this.outbox.find((o) => o.table === table && o.id === id && o.attempts === 0 && o.kind !== "delete");
    if (pending && kind === "patch") {
      if (pending.kind === "put") pending.row = { ...pending.row, ...rowOrPatch, updatedAt: ts }; else pending.patch = { ...pending.patch, ...rowOrPatch };
      pending.ts = ts; return;
    }
    if (pending && kind === "put") { pending.row = { ...rowOrPatch, updatedAt: ts }; pending.ts = ts; return; }
    this.outbox.push({ seq: ++this.seq, attempts: 0, opId: uid(), kind, table, id, ts, userId: this.userId,
      ...(kind === "put" ? { row: { ...rowOrPatch, updatedAt: ts } } : kind === "patch" ? { patch: { ...rowOrPatch } } : {}) });
  }
  async startSession(title = "sim") { const id = uid(); const n = this.now(); this.write("put", "sessions", id, { id, title, startedAt: n, createdAt: n }); return id; }
  async addBlock(sessionId: string, exerciseId: string) { const id = uid(); this.write("put", "session_exercises", id, { id, sessionId, exerciseId, orderIndex: 0, createdAt: this.now() }); return id; }
  async logSet(blockId: string, setNo: number, weightKg: number, reps: number) { const id = uid(); this.write("put", "set_logs", id, { id, sessionExerciseId: blockId, setNo, weightKg, reps, completed: true, setType: "normal", createdAt: this.now() }); return id; }
  patchSet(id: string, p: Row) { this.write("patch", "set_logs", id, p); }
  renameSession(id: string, title: string) { this.write("patch", "sessions", id, { title }); }
  deleteSession(id: string) {
    // phone emits explicit child tombstones (contract 2.4) for children IT knows
    for (const b of this.liveRows("session_exercises").filter((b) => b.sessionId === id)) {
      for (const s of this.liveRows("set_logs").filter((s) => s.sessionExerciseId === b.id)) this.write("delete", "set_logs", s.id, {});
      this.write("delete", "session_exercises", b.id, {});
    }
    this.write("delete", "sessions", id, {});
  }

  private async rpc(kind: "query" | "mutation", fn: string, args: any): Promise<Raw> {
    let r = await call(kind, fn, args, await this.tokens.get());
    const authFail = r.http === 401 || /Not signed in/.test(String(r.errorData ?? r.errorMessage ?? ""));
    if (authFail) { this.tokenRefreshes++; r = await call(kind, fn, args, await this.tokens.get()); }   // one refresh + one retry
    return r;
  }
  /** JWT sub check before every push/pull (B1). */
  private async guard(): Promise<boolean> {
    // Rust decodes the `sub` of the JWT JS hands it; the sim reads it from the provider without consuming a fetch.
    if (this.tokens.mode === "none") return false;
    if (this.tokens.sub !== this.userId) { this.lastError = "USER_MISMATCH"; return false; }
    return true;
  }
  lastError: string | null = null;

  async sync() {
    if (this.offline) return { pushed: 0, pulled: 0 };
    if (!(await this.guard())) return { pushed: 0, pulled: 0 };
    const head = await this.rpc("query", "sync:head", {});
    if (head.status !== "success") return { pushed: 0, pulled: 0 };
    if (!this.snapshotDone) {
      for (const t of SYNC_ORDER) {
        let cursor: any = null;
        for (;;) {
          const r = await this.rpc("query", "sync:snapshotPage", { table: t, paginationOpts: { numItems: 300, cursor } });
          for (const row of r.value.page) this.apply(t, row);
          if (r.value.isDone) break; cursor = r.value.continueCursor;
        }
      }
      this.pullSince = head.value.ts; this.snapshotDone = true;
    }
    let pushed = 0;
    for (let guardN = 0; this.outbox.length && guardN < 20; guardN++) {
      const batch = [...this.outbox].sort((a, b) => a.seq - b.seq).slice(0, 100);
      const r = await this.rpc("mutation", "sync:push", { ops: batch.map(({ seq, attempts, ...o }) => o), userId: this.userId });
      if (r.status !== "success") break; // keep outbox on any failure (auth/5xx)
      let progressed = false;
      for (const res of r.value as Res[]) {
        const o = batch.find((x) => x.opId === res.opId)!;
        if (res.status === "rejected" && res.code === "PARENT_MISSING") { o.attempts++; continue; }
        if (res.status === "rejected" && res.code === "USER_MISMATCH") { this.lastError = "USER_MISMATCH"; continue; }
        if (res.status === "rejected") { o.attempts += 5; continue; }
        this.outbox = this.outbox.filter((x) => x.opId !== o.opId); progressed = true; pushed++;
        const row = this.tables[o.table].get(o.id); if (row) this.tables[o.table].set(o.id, { ...row, _dirty: this.outbox.some((x) => x.table === o.table && x.id === o.id) });
      }
      if (!progressed) break;
    }
    let pulled = 0; let cursor: any = null; let maxTs = 0;
    for (;;) {
      const r = await this.rpc("query", "sync:pull", { since: this.pullSince, paginationOpts: { numItems: 300, cursor } });
      if (r.status !== "success") break;
      for (const c of r.value.changes) { maxTs = Math.max(maxTs, c.ts); if (this.tables[c.table]) { c.op === "gone" ? this.tables[c.table].delete(c.id) : this.apply(c.table, c.row); pulled++; } }
      if (r.value.isDone) break; cursor = r.value.continueCursor;
    }
    this.pullSince = Math.max(this.pullSince, maxTs, head.value.ts - 60_000);
    return { pushed, pulled };
  }
  /** Idempotent upsert; dirty rows keep still-queued fields on top of the server row (2.3). */
  private apply(table: string, row: Row) {
    const local = this.tables[table].get(row.id);
    let merged = { ...row, _dirty: false };
    if (local?._dirty) {
      merged = { ...row, _dirty: true };
      for (const o of this.outbox.filter((x) => x.table === table && x.id === row.id)) {
        if (o.kind === "patch") merged = { ...merged, ...o.patch };
        if (o.kind === "put") merged = { ...merged, ...o.row, deletedAt: row.deletedAt ?? null };
        if (o.kind === "delete") merged = { ...merged, deletedAt: o.ts };
      }
    }
    this.tables[table].set(row.id, merged);
  }
}

/** Server ground truth for one owner (admin-free: snapshot via a fresh reader token). */
export async function serverRows(sub: string, table: string, includeDeleted = true): Promise<Row[]> {
  const out: Row[] = []; let cursor: any = null;
  for (;;) {
    const r = await call("query", "sync:snapshotPage", { table, paginationOpts: { numItems: 300, cursor } }, await auth.mint(sub));
    if (r.status !== "success") throw new Error(`serverRows ${table}: ${JSON.stringify(r).slice(0, 200)}`);
    out.push(...r.value.page); if (r.value.isDone) break; cursor = r.value.continueCursor;
  }
  return includeDeleted ? out : out.filter((x) => x.deletedAt == null);
}
export const tok = (sub: string) => auth.mint(sub);
export const freshSub = (p: string) => `e2e-${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export async function anyExerciseId(sub: string): Promise<string> {
  const r = await call("query", "sync:pull", { since: 0, global: true, paginationOpts: { numItems: 300, cursor: null } }, await auth.mint(sub));
  const c = r.value.changes.find((x: any) => x.table === "exercises" && x.op === "put" && x.row?.ownerId == null && !x.row?.createdBy); if (!c) throw new Error("no global exercise seeded (run backend.sh up)");
  return c.id;
}
export async function purge(sub: string) {
  const a = admin(); for (let i = 0; i < 20; i++) { const n = await a.mutation<number>("admin:purgeTestUser", { sub }); if (!n) break; }
}

// -------- tiny check runner with pending support (shared by sim + perf + e2e driver) --------
export type Outcome = { id: string; name: string; status: "pass" | "fail" | "pending"; detail?: string; ms?: number };
export const results: Outcome[] = [];
export async function check(id: string, name: string, fn: () => Promise<string | void>) {
  const t0 = performance.now();
  try { const d = await fn(); results.push({ id, name, status: "pass", detail: d || undefined, ms: Math.round(performance.now() - t0) }); }
  catch (e: any) { results.push({ id, name, status: e?.pending ? "pending" : "fail", detail: String(e?.message ?? e).slice(0, 400), ms: Math.round(performance.now() - t0) }); }
}
export const pending = (id: string, name: string, why: string) => results.push({ id, name, status: "pending", detail: why });
export function expect(c: any, msg: string): asserts c { if (!c) throw new Error(msg); }
