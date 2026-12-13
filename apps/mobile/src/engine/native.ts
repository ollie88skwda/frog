import { rawBridge, FrogCore } from "../../modules/frog-core/src";
import {
  ASYNC_METHODS,
  type BootArgs, type BootInfo, type ChangeEvent, type Engine, type EngineError, type Envelope, type RawBridge, type SyncStatus,
} from "./types";

export class EngineException extends Error implements EngineError {
  code: EngineError["code"]; op: string; kind: EngineError["kind"]; retrySafe: boolean;
  detail?: EngineError["detail"]; cause?: string; source?: string; next?: string;
  constructor(e: EngineError) {
    super(`${e.code} ${e.op}: ${e.message}`);
    this.name = "EngineError";
    Object.assign(this, e);
    this.code = e.code; this.op = e.op; this.kind = e.kind; this.retrySafe = e.retrySafe;
  }
}

const asyncSet = new Set<string>(ASYNC_METHODS);

function unwrap<T>(op: string, json: string): T {
  let env: Envelope<T>;
  try {
    env = JSON.parse(json) as Envelope<T>;
  } catch (cause) {
    throw new EngineException({ code: "INTERNAL", op, message: "engine returned non-JSON", kind: "unknown", retrySafe: false, cause: String(cause), next: "report with op name; outcome unknown" });
  }
  if (env.ok) return env.value;
  throw new EngineException(env.error);
}

/** Real Engine over the Expo module (or any RawBridge, for tests). */
export function createNativeEngine(bridge: RawBridge = rawBridge): Engine {
  return {
    boot(args: BootArgs): BootInfo {
      return unwrap<BootInfo>("boot", bridge.boot(JSON.stringify(args)));
    },
    call(method, args) {
      if (asyncSet.has(method)) throw new EngineException({ code: "INVALID_ARGS", op: method, message: "online-only method: use callAsync", kind: "invalid", retrySafe: true });
      return unwrap(method, bridge.call(method, JSON.stringify(args ?? {}))) as never;
    },
    async callAsync(method, args) {
      return unwrap(method, await bridge.callAsync(method, JSON.stringify(args ?? {}))) as never;
    },
    async syncRun(jwt) {
      return unwrap<SyncStatus>("sync.run", await bridge.syncRun(jwt));
    },
    subscribe(cb) {
      const s = bridge.addListener("onChange", (j) => cb(JSON.parse(j) as ChangeEvent));
      return () => s.remove();
    },
    subscribeSync(cb) {
      const s = bridge.addListener("onSyncStatus", (j) => cb(JSON.parse(j) as SyncStatus));
      return () => s.remove();
    },
  };
}

export const nativeDbDir = () => FrogCore.dbDir();
export const writeWidgetPlan = (json: string) => FrogCore.writeWidgetPlan(json);
/** Wall-clock ms the process started (perf checks C-P1/C-P2). */
export const processStartMs = () => FrogCore.processStartMs();
export const perfLog = (line: string) => FrogCore.perfLog(line);
