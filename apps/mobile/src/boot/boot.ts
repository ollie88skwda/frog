// B2: synchronous engine boot from the local store. Never touches Clerk or the network.
import { createFakeEngine } from "../engine/fake";
import { createNativeEngine, nativeDbDir } from "../engine/native";
import type { BootInfo, Engine } from "../engine/types";

export type BootResult = { engine: Engine; info: BootInfo; bootMs: number };

let cached: BootResult | null = null;

/** Weeks start on Sunday everywhere in Frog (packages/core FIRST_WEEKDAY), whatever the phone's region says. */
export const FIRST_WEEKDAY = 0;

/** Idempotent process singleton; safe to call from module scope or render. */
export function bootEngine(): BootResult {
  if (cached) return cached;
  const t0 = performance.now();
  const useFake = process.env.EXPO_PUBLIC_FROG_FAKE === "1";
  const engine = useFake ? createFakeEngine() : createNativeEngine();
  const info = engine.boot({
    dbDir: useFake ? "" : nativeDbDir(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    firstWeekday: FIRST_WEEKDAY,
  });
  cached = { engine, info, bootMs: performance.now() - t0 };
  return cached;
}
