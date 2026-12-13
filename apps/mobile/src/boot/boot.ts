// B2: synchronous engine boot from the local store. Never touches Clerk or the network.
import { createFakeEngine } from "../engine/fake";
import { createNativeEngine, nativeDbDir } from "../engine/native";
import type { BootInfo, Engine } from "../engine/types";

export type BootResult = { engine: Engine; info: BootInfo; bootMs: number };

let cached: BootResult | null = null;

function firstWeekday(): number {
  try {
    const wi = (new Intl.Locale(Intl.DateTimeFormat().resolvedOptions().locale) as unknown as { weekInfo?: { firstDay: number } }).weekInfo;
    if (wi) return wi.firstDay % 7; // Intl: 1=Mon..7=Sun -> 0=Sun..6=Sat
  } catch {}
  return 1;
}

/** Idempotent process singleton; safe to call from module scope or render. */
export function bootEngine(): BootResult {
  if (cached) return cached;
  const t0 = performance.now();
  const useFake = process.env.EXPO_PUBLIC_FROG_FAKE === "1";
  const engine = useFake ? createFakeEngine() : createNativeEngine();
  const info = engine.boot({
    dbDir: useFake ? "" : nativeDbDir(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    firstWeekday: firstWeekday(),
  });
  cached = { engine, info, bootMs: performance.now() - t0 };
  return cached;
}
