import { hashToken } from "../../../../packages/core/src/domain/tokens";
// run.ts calls gen synchronously; precompute (deterministic inputs) with top-level await of the real async fn.
const inputs = ["", "abc", "frog_abc", "frog_" + "A".repeat(43), "ü€😀", "a".repeat(55), "a".repeat(56), "a".repeat(63), "a".repeat(64), "a".repeat(65), "a".repeat(1000), ...Array.from({ length: 120 }, (_, i) => "frog_" + "x".repeat(i) + i)];
const rows = await Promise.all(inputs.map(async (s) => ({ input: s, output: await hashToken(s) })));
export default () => ({ hashToken: rows });
