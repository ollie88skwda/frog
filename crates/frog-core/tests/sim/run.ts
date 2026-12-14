// Sync simulation (WP13). Usage: bun crates/frog-core/tests/sim/run.ts [--json out.json] [--seed N]
// Needs: backend.sh up (local Convex + TEST_JWKS). Each check = one behavior (no overlap).
import { writeFileSync } from "node:fs";
import { admin, anyExerciseId, auth, call, check, expect, freshSub, pending, purge, RefDevice, results, serverRows, Tokens, uid, URL_, type Device } from "./lib";

const argv = process.argv.slice(2);
const seed = argv.includes("--seed") ? Number(argv[argv.indexOf("--seed") + 1]) : Date.now() % 1e6;
let st = seed;
const rnd = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const subs: string[] = [];
const mkSub = (p: string) => { const s = freshSub(p); subs.push(s); return s; };
const dev = (name: string, sub: string, mode: Tokens["mode"] = "ok") => new RefDevice(name, sub, new Tokens(sub, mode));
const push = async (sub: string, ops: any[], userId?: string) => (await call("mutation", "sync:push", { ops, ...(userId ? { userId } : {}) }, await auth.mint(sub))).value as any[];
const op = (kind: any, table: string, id: string, x: any = {}, ts = Date.now()) => ({ opId: uid(), kind, table, id, ts, ...x });
const pull0 = async (sub: string, since = 0) => (await call("query", "sync:pull", { since, paginationOpts: { numItems: 300, cursor: null } }, await auth.mint(sub))).value.changes as any[];
const settle = async (...ds: Device[]) => { for (let i = 0; i < 3; i++) for (const d of ds) await d.sync(); };
const ids = (rows: any[]) => rows.map((r) => r.id).sort();

try {
  const probe = await call("query", "sync:head", {}, await auth.mint(mkSub("probe")));
  if (probe.status !== "success") throw new Error(`SIM_BACKEND_DOWN: ${URL_} sync:head -> ${JSON.stringify(probe).slice(0, 200)}. Next: crates/frog-core/tests/sim/backend.sh up`);
  const EX = await anyExerciseId(mkSub("seedprobe"));

  // C-S1 convergence (contract §5 rows 3,5; M1-M4): random interleavings, 2 phones + web + offline windows
  await check("C-S1", `convergence, 2 phones + web, 300 random steps (seed ${seed})`, async () => {
    const sub = mkSub("conv"); const A = dev("A", sub), B = dev("B", sub);
    const sessions: string[] = [], blocks: Record<string, string> = {}, sets: string[] = [];
    const web = async (kind: string) => {
      const t = await auth.mint(sub);
      if (kind === "webLog" && Object.values(blocks).length) await call("mutation", "sessions:logSet", { row: { id: uid(), sessionExerciseId: pick(Object.values(blocks)), setNo: 99, weightKg: 50, reps: 5 } }, t);
      if (kind === "webRemove" && sessions.length > 1) await call("mutation", "sessions:remove", { id: pick(sessions) }, t);
    };
    let n = 0;
    for (; n < 300; n++) {
      const d = rnd() < 0.5 ? A : B; const r = rnd();
      if (r < 0.10) d.setOffline(!(d as RefDevice).offline);
      else if (r < 0.22) { const s = await d.startSession(`s${n}`); sessions.push(s); const b = await d.addBlock(s, EX); blocks[s] = b; }
      else if (r < 0.55 && Object.keys(blocks).length) { const s = pick(Object.keys(blocks)); sets.push(await d.logSet(blocks[s], n, 40 + n, 5)); }
      else if (r < 0.65 && sets.length) d.patchSet(pick(sets), { weightKg: n });
      else if (r < 0.72 && sessions.length) d.renameSession(pick(sessions), `r${n}`);
      else if (r < 0.76 && sessions.length > 1) d.deleteSession(pick(sessions));
      else if (r < 0.82) await web(rnd() < 0.7 ? "webLog" : "webRemove");
      else await d.sync();
    }
    A.setOffline(false); B.setOffline(false);
    await settle(A, B);
    const dead = [A, B].flatMap((d) => d.outbox.filter((o) => o.attempts >= 5));
    for (const t of ["sessions", "session_exercises", "set_logs"]) {
      const srv = await serverRows(sub, t);
      const a = A.allRows(t), b = B.allRows(t);
      expect(new Set(srv.map((r) => r.id)).size === srv.length, `${t}: duplicate ids on server`);
      expect(ids(a) === ids(b) || JSON.stringify(ids(a)) === JSON.stringify(ids(b)), `${t}: A(${a.length}) and B(${b.length}) hold different row ids`);
      expect(JSON.stringify(ids(srv)) === JSON.stringify(ids(a)), `${t}: server(${srv.length}) vs device(${a.length}) ids differ; lost=${ids(srv).filter((x) => !a.some((r) => r.id === x)).length} extra=${ids(a).filter((x) => !srv.some((r) => r.id === x)).length}`);
      for (const r of srv) {
        const x = A.allRows(t).find((q) => q.id === r.id)!, y = B.allRows(t).find((q) => q.id === r.id)!;
        expect((x.deletedAt == null) === (r.deletedAt == null) && (y.deletedAt == null) === (r.deletedAt == null), `${t} ${r.id.slice(0, 8)}: deleted-state diverged server=${r.deletedAt} A=${x.deletedAt} B=${y.deletedAt}`);
        if (r.deletedAt == null && t !== "set_logs") expect(x.title === r.title && y.title === r.title, `${t} ${r.id.slice(0, 8)} title diverged`);
        if (r.deletedAt == null && t === "set_logs") expect(x.weightKg === r.weightKg && y.weightKg === r.weightKg, `${t} ${r.id.slice(0, 8)} weight diverged srv=${r.weightKg} A=${x.weightKg} B=${y.weightKg}`);
      }
    }
    expect(dead.length === 0, `${dead.length} dead outbox ops (e.g. ${dead[0]?.table}:${dead[0]?.kind})`);
    return `${n} steps; sessions ${(await serverRows(sub, "sessions")).length}, sets ${(await serverRows(sub, "set_logs")).length}; outbox A/B ${A.outboxCount()}/${B.outboxCount()}`;
  });

  // §5 row 1: offline log then reconnect
  await check("S-OFF", "offline: new session + 3 sets queue (outbox 5), reconnect drains, server has exactly 5", async () => {
    const sub = mkSub("off"); const A = dev("A", sub); await A.sync(); A.setOffline(true);
    const s = await A.startSession(); const b = await A.addBlock(s, EX); for (let i = 1; i <= 3; i++) await A.logSet(b, i, 100, 5);
    expect(A.outboxCount() === 5 && A.liveRows("set_logs").length === 3, `offline outbox=${A.outboxCount()} sets=${A.liveRows("set_logs").length}`);
    expect((await serverRows(sub, "set_logs")).length === 0, "server saw rows while offline");
    A.setOffline(false); await A.sync();
    const n = (await serverRows(sub, "sessions")).length + (await serverRows(sub, "session_exercises")).length + (await serverRows(sub, "set_logs")).length;
    expect(A.outboxCount() === 0 && n === 5, `after reconnect outbox=${A.outboxCount()} serverRows=${n}`);
  });

  await check("S-REPLAY", "replaying the same batch twice creates no duplicates (lost response)", async () => {
    const sub = mkSub("rep"); const s = uid(), b = uid(), x = uid(); const n = Date.now();
    const ops = [op("put", "sessions", s, { row: { id: s, startedAt: n, updatedAt: n } }), op("put", "session_exercises", b, { row: { id: b, sessionId: s, exerciseId: EX, orderIndex: 0, updatedAt: n } }), op("put", "set_logs", x, { row: { id: x, sessionExerciseId: b, setNo: 1, weightKg: 1, updatedAt: n } })];
    await push(sub, ops); const r2 = await push(sub, ops);
    expect(r2.every((r) => r.status === "ok"), `replay statuses ${r2.map((r) => r.status)}`);
    expect((await serverRows(sub, "set_logs")).length === 1, "duplicate set after replay");
  });

  await check("S-TOKEN", "expired JWT: 401 InvalidAuthHeader; exactly one token refresh + one retry; outbox intact then drains", async () => {
    const sub = mkSub("tok");
    const raw = await call("query", "sync:head", {}, await auth.mint(sub, { exp: Math.floor(Date.now() / 1000) - 100 }));
    expect(raw.http === 401 && raw.code === "InvalidAuthHeader", `expired -> http ${raw.http} code ${raw.code}`);
    const A = dev("A", sub, "expired-once"); const s = await A.startSession(); await A.addBlock(s, EX);
    await A.sync();
    expect(A.tokenRefreshes === 1, `refreshes=${A.tokenRefreshes}, want 1 (one refresh + one retry per failing request)`);
    expect(A.outboxCount() === 0, `outbox=${A.outboxCount()} after recovery`);
    const D = dev("D", sub, "expired-always"); const s2 = await D.startSession(); await D.sync();
    expect(D.outboxCount() === 1 && (await serverRows(sub, "sessions")).length === 1, `persistent 401 must keep outbox (got ${D.outboxCount()})`);
    const anon = await call("query", "sync:head", {}, null);
    expect(/Not signed in/.test(String(anon.errorData ?? anon.errorMessage)), "anon not rejected with Not signed in");
    void s2;
  });

  // C-S3 / B1
  await check("C-S3", "account switch with non-empty outbox: zero of A's rows land in B (client guard AND server)", async () => {
    const A = mkSub("acctA"), Bsub = mkSub("acctB");
    const d = dev("phone", A); const s = await d.startSession("A-secret"); await d.addBlock(s, EX);
    expect(d.outboxCount() === 2, "setup outbox");
    d.setOffline(true); d.switchTokens(new Tokens(Bsub)); d.setOffline(false);   // Clerk switched session, no wipe yet
    await d.sync();
    expect((await pull0(Bsub)).length === 0, "client guard failed: A's rows reached B via the device");
    expect(d.outboxCount() === 2 && d.lastError === "USER_MISMATCH", `device must stop with USER_MISMATCH and keep outbox (outbox=${d.outboxCount()}, err=${d.lastError})`);
    // server backstop: a stamped op pushed under the wrong token
    const r = await push(Bsub, [op("put", "sessions", uid(), { row: { startedAt: Date.now() }, userId: A })]);
    expect(r[0].code === "USER_MISMATCH", `server per-op stamp not enforced: ${r[0].status}/${r[0].code}`);
    expect((await pull0(Bsub)).length === 0, "server wrote a mismatched op");
    d.wipe(); await d.sync();
    expect(d.liveRows("sessions").length === 0 && d.outboxCount() === 0, "wipe flow left data behind");
  });

  await check("C-S2", "full-row put never nulls a server field the phone does not know (M1)", async () => {
    const sub = mkSub("m1"); const id = uid(); const t0 = Date.now();
    await push(sub, [op("put", "sessions", id, { row: { id, title: "orig", startedAt: t0, updatedAt: t0 } }, t0)]);
    await push(sub, [op("patch", "sessions", id, { patch: { notes: "web-only note", pausedMs: 777, conditionValues: { sleep: 7 } } }, t0 + 10)]);
    const r = await push(sub, [op("put", "sessions", id, { row: { id, title: "phone rename", startedAt: t0, updatedAt: t0 + 1000 } }, t0 + 1000)]);
    const row = (await serverRows(sub, "sessions"))[0];
    expect(r[0].status === "ok" && row.title === "phone rename" && row.notes === "web-only note" && row.pausedMs === 777 && row.conditionValues?.sleep === 7, `got ${JSON.stringify({ s: r[0].status, t: row.title, n: row.notes, p: row.pausedMs, c: row.conditionValues })}`);
  });

  await check("C-S5", "older offline patch does not beat a newer web edit (rule: stale, server row wins)", async () => {
    const sub = mkSub("m2"); const id = uid(); const t0 = Date.now();
    await push(sub, [op("put", "sessions", id, { row: { id, title: "orig", startedAt: t0, updatedAt: t0 } }, t0)]);
    const webAt = t0 + 5000;
    await push(sub, [op("patch", "sessions", id, { patch: { title: "web edit" } }, webAt)]);
    const r = await push(sub, [op("patch", "sessions", id, { patch: { title: "old offline edit" } }, webAt - 3000)]);
    const row = (await serverRows(sub, "sessions"))[0];
    expect(r[0].status === "stale" && row.title === "web edit", `status ${r[0].status}, title "${row.title}"`);
  });

  await check("S-CASCADE", "delete session via sync cascades to blocks and sets the phone never pulled (M3)", async () => {
    const sub = mkSub("m3"); const s = uid(), b = uid(), x = uid(); const n = Date.now();
    await push(sub, [op("put", "sessions", s, { row: { id: s, startedAt: n, updatedAt: n } }), op("put", "session_exercises", b, { row: { id: b, sessionId: s, exerciseId: EX, orderIndex: 0, updatedAt: n } })]);
    await call("mutation", "sessions:logSet", { row: { id: x, sessionExerciseId: b, setNo: 1, weightKg: 60, reps: 5 } }, await auth.mint(sub));
    await push(sub, [op("delete", "sessions", s)]);
    const live = (await serverRows(sub, "set_logs", false)).length + (await serverRows(sub, "session_exercises", false)).length;
    expect(live === 0, `${live} child rows survive the delete`);
  });

  await check("S-ISOLATE", "other user: patch/delete/put-reuse on my ids are noop; pull is empty", async () => {
    const a = mkSub("isoA"), c = mkSub("isoC"); const s = uid(); const n = Date.now();
    await push(a, [op("put", "sessions", s, { row: { id: s, startedAt: n, updatedAt: n, title: "mine" } }, n)]);
    const r = await push(c, [op("patch", "sessions", s, { patch: { title: "stolen" } }), op("delete", "sessions", s), op("put", "sessions", s, { row: { id: s, startedAt: n, title: "x" } }, n)]);
    expect(r.every((x: any) => x.status === "noop") && (await pull0(c)).length === 0 && (await serverRows(a, "sessions"))[0].title === "mine", `statuses ${r.map((x: any) => x.status)}`);
  });

  await check("S-BADOP", "a bad op (missing parent) is rejected PARENT_MISSING and does not fail the next op", async () => {
    const sub = mkSub("bad");
    const r = await push(sub, [op("put", "set_logs", uid(), { row: { sessionExerciseId: "nope", setNo: 1 } }), op("put", "measurements", uid(), { row: { measuredOn: "2026-12-12", bodyweightKg: 80 } })]);
    expect(r[0].status === "rejected" && r[0].code === "PARENT_MISSING" && r[1].status === "ok", JSON.stringify(r.map((x: any) => [x.status, x.code])));
  });

  await check("S-CLOCK", "phone clock one month ahead cannot win forever (clamped to now+60s)", async () => {
    const sub = mkSub("clk"); const id = uid(); const far = Date.now() + 30 * 86_400_000;
    await push(sub, [op("put", "sessions", id, { row: { id, startedAt: Date.now(), createdAt: far, updatedAt: far } }, far)]);
    const row = (await serverRows(sub, "sessions"))[0];
    expect(row.updatedAt <= Date.now() + 61_000 && row.createdAt <= Date.now() + 61_000, `updatedAt ahead by ${row.updatedAt - Date.now()} ms`);
  });

  await check("S-WEB", "a web mutation (sessions:logSet) appears in the phone's incremental pull", async () => {
    const sub = mkSub("web"); const A = dev("A", sub); const s = await A.startSession(); const b = await A.addBlock(s, EX); await A.sync();
    const id = uid(); await call("mutation", "sessions:logSet", { row: { id, sessionExerciseId: b, setNo: 7, weightKg: 70, reps: 3 } }, await auth.mint(sub));
    await A.sync();
    expect(A.liveRows("set_logs").some((r) => r.id === id), "web set not pulled");
  });

  await check("S-SNAPSHOT", "initial pull of an existing (pre-sync_log) account equals server row counts; edit after t0 arrives via pull (row 10)", async () => {
    const sub = mkSub("snap"); const a = admin(); const n = Date.now(); const rows: any[] = [];
    const sess: any[] = [], blks: any[] = [], sts: any[] = [];
    for (let i = 0; i < 40; i++) { const s = uid(); sess.push({ id: s, ownerId: sub, title: `old${i}`, startedAt: n - i * 86400000, createdAt: n, updatedAt: n, deletedAt: null });
      const b = uid(); blks.push({ id: b, ownerId: sub, sessionId: s, exerciseId: EX, orderIndex: 0, createdAt: n, updatedAt: n, deletedAt: null });
      for (let k = 1; k <= 8; k++) sts.push({ id: uid(), ownerId: sub, sessionExerciseId: b, setNo: k, weightKg: 60, reps: 8, completed: true, setType: "normal", createdAt: n, updatedAt: n, deletedAt: null }); }
    await a.mutation("admin:importRows", { table: "sessions", rows: sess }); await a.mutation("admin:importRows", { table: "session_exercises", rows: blks });
    for (let i = 0; i < sts.length; i += 100) await a.mutation("admin:importRows", { table: "set_logs", rows: sts.slice(i, i + 100) });
    void rows;
    const d = dev("fresh", sub); await d.sync();
    expect(d.liveRows("sessions").length === 40 && d.liveRows("session_exercises").length === 40 && d.liveRows("set_logs").length === 320, `snapshot counts ${d.liveRows("sessions").length}/${d.liveRows("session_exercises").length}/${d.liveRows("set_logs").length}, want 40/40/320`);
    await call("mutation", "sessions:logSet", { row: { id: uid(), sessionExerciseId: blks[0].id, setNo: 50, weightKg: 1, reps: 1 } }, await auth.mint(sub));
    await d.sync(); expect(d.liveRows("set_logs").length === 321, "post-snapshot web edit not pulled");
  });

  await check("S-PAGE", "pull page of 300 rows succeeds on a 1k-row account (row 13)", async () => {
    const sub = mkSub("page"); const a = admin(); const n = Date.now(); const sets: any[] = []; const s = uid(), b = uid();
    await a.mutation("admin:importRows", { table: "sessions", rows: [{ id: s, ownerId: sub, startedAt: n, createdAt: n, updatedAt: n, deletedAt: null }] });
    await a.mutation("admin:importRows", { table: "session_exercises", rows: [{ id: b, ownerId: sub, sessionId: s, exerciseId: EX, orderIndex: 0, createdAt: n, updatedAt: n, deletedAt: null }] });
    for (let i = 0; i < 1000; i++) sets.push({ id: uid(), ownerId: sub, sessionExerciseId: b, setNo: i, weightKg: 1, reps: 1, completed: true, setType: "normal", createdAt: n, updatedAt: n, deletedAt: null });
    for (let i = 0; i < 1000; i += 100) await a.mutation("admin:importRows", { table: "set_logs", rows: sets.slice(i, i + 100) });
    const t0 = performance.now(); const r = await call("query", "sync:snapshotPage", { table: "set_logs", paginationOpts: { numItems: 300, cursor: null } }, await auth.mint(sub));
    expect(r.status === "success" && r.value.page.length === 300, `page status ${r.status} len ${r.value?.page?.length}`);
    return `300-row page ${Math.round(performance.now() - t0)} ms`;
  });

  await check("S-OWNPUB", "user's own published exercises reach the snapshot (published:true, by_created_by) (M5)", async () => {
    const sub = mkSub("pub"); const id = uid();
    const r = await call("mutation", "exercises:publish", { id, name: `Sim Press ${id.slice(0, 6)}` }, await auth.mint(sub));
    if (r.status !== "success") throw new Error(`publish failed: ${JSON.stringify(r).slice(0, 200)}`);
    const p = await call("query", "sync:snapshotPage", { table: "exercises", published: true, paginationOpts: { numItems: 300, cursor: null } }, await auth.mint(sub));
    expect(p.value.page.some((x: any) => x.id === id), "published exercise missing from published snapshot");
    const mine = await call("query", "sync:snapshotPage", { table: "exercises", paginationOpts: { numItems: 300, cursor: null } }, await auth.mint(sub));
    expect(!mine.value.page.some((x: any) => x.id === id), "published exercise should be absent from by_owner page (documents why published:true is needed)");
  });

  await check("S-ERASE", "account erase removes sync_log rows for the owner (row 12 server half)", async () => {
    const sub = mkSub("erase"); const A = dev("A", sub); const s = await A.startSession(); await A.addBlock(s, EX); await A.sync();
    expect((await pull0(sub)).length >= 2, "setup: no log entries");
    const a = admin(); for (let i = 0; i < 20; i++) { const n = await a.mutation<number>("account:eraseBatch", { ownerId: sub, budget: 500 }); if (!n) break; }
    expect((await pull0(sub)).length === 0 && (await serverRows(sub, "sessions")).length === 0, "rows or sync_log remain after eraseBatch");
  });

  await check("S-DELIDEMP", "sync log tombstone: web sessions:remove -> pull returns session+block+sets with deletedAt", async () => {
    const sub = mkSub("tomb"); const A = dev("A", sub); const s = await A.startSession(); const b = await A.addBlock(s, EX); await A.logSet(b, 1, 1, 1); await A.logSet(b, 2, 1, 1); await A.sync();
    await call("mutation", "sessions:remove", { id: s }, await auth.mint(sub)); await A.sync();
    expect(A.liveRows("sessions").length + A.liveRows("session_exercises").length + A.liveRows("set_logs").length === 0, "device still shows deleted rows");
  });

  // --- Rust-side halves (WP15): the real engine (SQLite store + sync engine) in tests/sim/rust_checks.rs, same local backend ---
  const { spawnSync } = await import("node:child_process");
  const cargo = `${process.env.HOME}/.cargo/bin/cargo`;
  const rs = spawnSync(cargo, ["test", "-p", "frog-core", "--features", "ureq-transport", "--test", "sim", "rust_", "--", "--test-threads=1"],
    { cwd: new URL("../../../..", import.meta.url).pathname, encoding: "utf8", maxBuffer: 1 << 26, env: { ...process.env, CONVEX_URL: URL_ } });
  const out = `${rs.stdout}\n${rs.stderr}`;
  const RUST: [string, string, string][] = [
    ["S-RUST-OFF", "rust_s_rust_off", "Rust store: airplane-mode log 3 sets + session, outbox=5, reconnect drains (row 1 Rust half)"],
    ["S-RUST-TOKEN", "rust_s_rust_token", "Rust: expired token -> exactly one refresh + one retry, outbox untouched (row 8 Rust half)"],
    ["C-S3-RUST", "rust_c_s3_rust", "Rust syncRun(jwt): sub != sync_meta.userId -> sends nothing, USER_MISMATCH, outbox intact"],
    ["S-RUST-WIPE", "rust_s_rust_wipe", "Rust sign-out wipe: DB + outbox empty, next user sees none (row 11)"],
    ["S-RUST-ORDER", "rust_s_rust_order", "outbox collapse keeps seq (start, add block, rename session -> block FK not PARENT_MISSING) (M4)"],
    ["C-S4", "rust_c_s4", "offline start-from-routine local snapshot == server startFromRoutine for same routine"],
    ["C-M2", "rust_c_m2", "SQLite schema v1 -> v2 migration keeps data and outbox"],
    ["C-M1", "rust_c_m1", "widget queue (frog.widget.pending) imports once, lb converted to kg (Rust half; device half = build 7 upgrade)"],
  ];
  for (const [id, fn, name] of RUST) {
    const m = out.match(new RegExp(`test rust_checks::${fn} \\.\\.\\. (ok|FAILED)`));
    results.push({ id, name, status: m?.[1] === "ok" ? "pass" : "fail", detail: m ? (m[1] === "ok" ? undefined : "see cargo output") : `not run: ${out.slice(-300)}` });
  }
} catch (e: any) {
  results.push({ id: "SIM-SETUP", name: "backend reachable", status: "fail", detail: String(e.message).slice(0, 400) });
} finally {
  for (const s of subs) { try { await purge(s); } catch { /* best effort; e2e-* subs only */ } }
}
const out = argv.includes("--json") ? argv[argv.indexOf("--json") + 1] : "";
if (out) writeFileSync(out, JSON.stringify({ suite: "sim", seed, url: URL_, at: new Date().toISOString(), results }, null, 2));
for (const r of results) console.log(`${r.status.toUpperCase().padEnd(7)} ${r.id.padEnd(13)} ${r.name}${r.detail ? "  :: " + r.detail : ""}`);
const c = (s: string) => results.filter((r) => r.status === s).length;
console.log(`SIM: ${c("pass")} pass, ${c("fail")} fail, ${c("pending")} pending`);
process.exit(c("fail") ? 1 : 0);
