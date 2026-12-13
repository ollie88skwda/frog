// Boot info access. The engine instance + data hooks live in ../engine (single implementation).
import type { BootResult } from "./boot";
import { bootEngine } from "./boot";
export { EngineProvider, useEngine, useEngineInstance, useSyncStatus } from "../engine";

/** Boot result (engine, BootInfo, bootMs). bootEngine() is an idempotent process singleton. */
export function useBoot(): BootResult {
  return bootEngine();
}
