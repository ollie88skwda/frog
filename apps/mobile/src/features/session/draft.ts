// Unlogged values survive an app kill (inventory §2b #20). Device-local kv store, sync API so first paint never waits.
import Storage from "expo-sqlite/kv-store";
import type { LoggerValues } from "../logger/types";

export type Draft = LoggerValues & { note?: string };
export type Drafts = Record<string, Draft>;
const key = (sid: string) => `frog:session-draft:${sid}`;
export function loadDrafts(sid: string): Drafts {
  try { return JSON.parse(Storage.getItemSync(key(sid)) ?? "{}") as Drafts; } catch { return {}; }
}
export function saveDrafts(sid: string, d: Drafts) {
  try { if (Object.keys(d).length) Storage.setItemSync(key(sid), JSON.stringify(d)); else Storage.removeItemSync(key(sid)); } catch {}
}
export function clearDrafts(sid: string) { try { Storage.removeItemSync(key(sid)); } catch {} }
const pk = (sid: string) => `frog:session-paused:${sid}`;
export const loadPausedAt = (sid: string): number | null => { try { const v = Storage.getItemSync(pk(sid)); return v ? Number(v) : null; } catch { return null; } };
export const savePausedAt = (sid: string, t: number | null) => { try { if (t == null) Storage.removeItemSync(pk(sid)); else Storage.setItemSync(pk(sid), String(t)); } catch {} };
