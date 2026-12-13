import { requireNativeModule } from "expo-modules-core";
import type { RawBridge } from "../../../src/engine/types";

/** Raw native module: JSON strings in and out (frozen wire shape, API.md §1). Screens never import this. */
type Native = {
  dbDir(): string;
  perfLog(line: string): void;
  processStartMs(): number;
  boot(argsJson: string): string;
  call(method: string, argsJson: string): string;
  callAsync(method: string, argsJson: string): Promise<string>;
  syncRun(jwt: string): Promise<string>;
  writeWidgetPlan(json: string): string;
  addListener(event: "onChange" | "onSyncStatus", cb: (e: { json: string }) => void): { remove(): void };
};

export const FrogCore = requireNativeModule<Native>("FrogCore");

export const rawBridge: RawBridge = {
  boot: (a) => FrogCore.boot(a),
  call: (m, a) => FrogCore.call(m, a),
  callAsync: (m, a) => FrogCore.callAsync(m, a),
  syncRun: (jwt) => FrogCore.syncRun(jwt),
  addListener: (event, cb) => FrogCore.addListener(event, (e) => cb(e.json)),
};
