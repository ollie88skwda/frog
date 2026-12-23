// Unlogged values per session/slot, persisted so killing the app keeps them (B-DRAFT).
// Also the queued warm-ups and added sets, so closing the workout view does not lose them.
// Device-local UI state lives in the synchronous SecureStore (no engine op needed).
import * as SecureStore from "expo-secure-store";
import type { LoggerValues } from "../logger/types";
import type { WarmSet } from "./model";

export type Draft = LoggerValues & { note?: string };
export type Drafts = Record<string, Draft>;
export type QueuedSets = { warm: Record<string, WarmSet[]>; extra: Record<string, number> };
const k = (sessionId: string) => `frog.draft.${sessionId}`;
const q = (sessionId: string) => `frog.queue.${sessionId}`;
const read = <T>(key: string, empty: T): T => { try { const v = SecureStore.getItem(key); return v ? (JSON.parse(v) as T) : empty; } catch { return empty; } };
const write = (key: string, v: unknown) => { try { SecureStore.setItem(key, JSON.stringify(v)); } catch { /* lost only if the app is killed */ } };
export const loadDrafts = (id: string) => read<Drafts>(k(id), {});
export const saveDrafts = (id: string, d: Drafts) => write(k(id), d);
export const loadQueue = (id: string) => read<QueuedSets>(q(id), { warm: {}, extra: {} });
export const saveQueue = (id: string, v: QueuedSets) => write(q(id), v);
export const clearDrafts = (id: string) => { saveDrafts(id, {}); saveQueue(id, { warm: {}, extra: {} }); };
export const loadPausedAt = (id: string): number | null => { try { const v = SecureStore.getItem(`frog.paused.${id}`); return v ? Number(v) || null : null; } catch { return null; } };
export const savePausedAt = (id: string, v: number | null) => { try { SecureStore.setItem(`frog.paused.${id}`, v ? String(v) : ""); } catch { /* ignore */ } };
