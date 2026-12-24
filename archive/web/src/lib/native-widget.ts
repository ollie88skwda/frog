// JS side of the iOS widget / Live Activity (FrogWidgetPlugin.swift,
// docs/ios-widget.md). Capability-guarded like lib/native.ts: on the web
// every call is a quiet no-op.
import { registerPlugin } from "@capacitor/core";
import type { LoggedSet } from "@frog/core";
import { isNative } from "@/lib/native";
import { registerUserScopedReset } from "@/lib/user-scoped-state";
import type { PendingWidgetLog, WidgetPlan } from "@/lib/widget-plan";

type Listener = { remove: () => Promise<void> };

interface FrogWidgetPlugin {
  setPlan(opts: { plan: WidgetPlan }): Promise<void>;
  getState(): Promise<{
    plan: WidgetPlan | null;
    pending: PendingWidgetLog[] | null;
  }>;
  ackPending(opts: { ids: string[] }): Promise<void>;
  clear(): Promise<void>;
  addListener(event: "changed", cb: () => void): Promise<Listener>;
}

const FrogWidget = registerPlugin<FrogWidgetPlugin>("FrogWidget");

const PREF = "frog.widget.enabled";

/** "Log from the lock screen" (Settings > Workouts). On unless turned off. */
export function widgetLoggingEnabled(): boolean {
  try {
    return localStorage.getItem(PREF) !== "0";
  } catch {
    return true;
  }
}

export function setWidgetLoggingEnabled(on: boolean): void {
  try {
    localStorage.setItem(PREF, on ? "1" : "0");
  } catch {
    /* storage unavailable: stays on */
  }
  window.dispatchEvent(new Event(WIDGET_REFRESH));
}

/** Ask the global sync (components/widget-sync.tsx) to republish now. */
export const WIDGET_REFRESH = "frog:widget-refresh";
/** Sets the widget logged were written to Convex (read widgetLogsFor). */
export const WIDGET_LOGGED = "frog:widget-logged";

export function requestWidgetRefresh(): void {
  if (isNative()) window.dispatchEvent(new Event(WIDGET_REFRESH));
}

export async function publishWidgetPlan(plan: WidgetPlan): Promise<void> {
  if (!isNative()) return;
  await FrogWidget.setPlan({ plan });
}

export async function clearWidget(): Promise<void> {
  if (!isNative()) return;
  await FrogWidget.clear();
}

export async function readWidgetState(): Promise<{
  plan: WidgetPlan | null;
  pending: PendingWidgetLog[];
}> {
  if (!isNative()) return { plan: null, pending: [] };
  const s = await FrogWidget.getState();
  return { plan: s.plan ?? null, pending: s.pending ?? [] };
}

export async function ackWidgetPending(ids: string[]): Promise<void> {
  if (!isNative() || ids.length === 0) return;
  await FrogWidget.ackPending({ ids });
}

export async function onWidgetChanged(cb: () => void): Promise<() => void> {
  if (!isNative()) return () => undefined;
  const sub = await FrogWidget.addListener("changed", cb);
  return () => void sub.remove();
}

// Sets the widget logged that this app run already wrote to Convex. The
// session screen merges them (by id, idempotent) whenever its blocks load or
// WIDGET_LOGGED fires, so a set logged from the lock screen shows up even
// when the session screen mounted after the replay finished.
export type WidgetLoggedSet = { seId: string; set: LoggedSet };
const replayed: WidgetLoggedSet[] = [];

export function rememberWidgetLogs(rows: WidgetLoggedSet[]): void {
  replayed.push(...rows);
  window.dispatchEvent(new Event(WIDGET_LOGGED));
}

export function widgetLogsFor(seIds: Set<string>): WidgetLoggedSet[] {
  return replayed.filter((r) => seIds.has(r.seId));
}

registerUserScopedReset(() => {
  replayed.length = 0;
});
