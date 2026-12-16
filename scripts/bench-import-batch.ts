// Times sessions:importBatch (20 sessions x 6 exercises x 4 sets = ~600 row
// writes, each with a sync_log touch). Target <0.6 s per batch.
//   CONVEX_URL=... FROG_TEST_KEY=... bun scripts/bench-import-batch.ts [batchSize] [rounds]
import { convexHttpTransport } from "../packages/core/src/repo/convex-http";
import { loadOrCreateTestAuth } from "./convex-test-auth";

const URL_ = process.env.CONVEX_URL!;
const size = Number(process.argv[2] ?? 20);
const rounds = Number(process.argv[3] ?? 5);
const auth = await loadOrCreateTestAuth(process.env.FROG_TEST_KEY!);
const sub = `e2e-bench-${Date.now()}`;
const t = convexHttpTransport({ url: URL_, getToken: () => auth.mint(sub) });
let base = Date.now() - 86_400_000 * 2000;
const times: number[] = [];
for (let r = 0; r < rounds; r++) {
  const sessions = Array.from({ length: size }, () => {
    base += 86_400_000;
    return {
      title: "bench",
      startedAt: base,
      endedAt: base + 3_600_000,
      exercises: Array.from({ length: 6 }, (_, e) => ({
        name: `Bench Ex ${e}`,
        sets: Array.from({ length: 4 }, (_, i) => ({ weightKg: 50 + i, reps: 8, rir: 2 })),
      })),
    };
  });
  const t0 = performance.now();
  const res: any = await t.mutation("sessions:importBatch", { sessions, exerciseIds: [] });
  times.push((performance.now() - t0) / 1000);
  if (res.imported !== size) throw new Error(`BENCH_BAD_RESULT ${JSON.stringify(res)}`);
}
console.log(`importBatch size=${size} rounds=${rounds} s:`, times.map((x) => x.toFixed(2)).join(" "),
  `median=${[...times].sort()[Math.floor(times.length / 2)].toFixed(2)} max=${Math.max(...times).toFixed(2)}`);
