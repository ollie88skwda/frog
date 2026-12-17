// Device-local prefs (not synced), mirrors apps/web/src/lib/{theme,voice,workout-prefs,warmup-method,changelog-prefs}.ts.
// Backed by expo-sqlite kv-store (sync API) so first paint never waits.
import Storage from "expo-sqlite/kv-store";
import { useCallback, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

export function getPref(key: string): string | null {
  try { return Storage.getItemSync(`pref:${key}`); } catch { return null; }
}
export function setPref(key: string, value: string | null) {
  try { if (value == null) Storage.removeItemSync(`pref:${key}`); else Storage.setItemSync(`pref:${key}`, value); } catch {}
  emit();
}

/** String pref hook with a fallback (re-renders on change). */
export function usePref(key: string, fallback: string): [string, (v: string) => void] {
  const v = useSyncExternalStore(subscribe, () => getPref(key) ?? fallback);
  return [v, useCallback((n: string) => setPref(key, n), [key])];
}
export function useBoolPref(key: string, dflt: boolean): [boolean, (v: boolean) => void] {
  const [v, set] = usePref(key, dflt ? "1" : "0");
  return [v === "1", useCallback((n: boolean) => set(n ? "1" : "0"), [set])];
}

/** Keys shared with other work packages (session screen reads these). */
export const PREF = {
  mode: "mode", // device | day | night
  register: "voiceRegister", // human | frog | ultra
  restReminderSec: "restReminderSec", // 0 | 90 | 120 | 180
  widgetLogging: "widgetLogging", // "1" default on
  smartSupersetScroll: "smartSupersetScroll", // default on
  livePrBanner: "livePrBanner", // default on
  keepAwake: "keepAwake", // default off
  warmupMethod: "warmupMethod", // JSON [{pct,reps}]
  changelogLastSeen: "changelogLastSeen",
  firstSide: "firstSide", // left | right (default left), which side a one-sided set starts on
} as const;

export type WarmupStep = { pct: number; reps: number };
export const DEFAULT_WARMUP_METHOD: WarmupStep[] = [{ pct: 0.4, reps: 6 }, { pct: 0.8, reps: 3 }];
export function getWarmupMethod(): WarmupStep[] {
  try {
    const p = JSON.parse(getPref(PREF.warmupMethod) ?? "null") as unknown;
    if (Array.isArray(p) && p.length > 0 && p.every((s) => typeof (s as WarmupStep).pct === "number" && typeof (s as WarmupStep).reps === "number")) return p as WarmupStep[];
  } catch {}
  return DEFAULT_WARMUP_METHOD;
}
export function setWarmupMethod(m: WarmupStep[]) { setPref(PREF.warmupMethod, m.length ? JSON.stringify(m) : null); }
export function useWarmupMethod() {
  const raw = useSyncExternalStore(subscribe, () => getPref(PREF.warmupMethod) ?? "");
  void raw;
  return { method: getWarmupMethod(), isCustom: getPref(PREF.warmupMethod) != null, set: setWarmupMethod, reset: () => setWarmupMethod([]) };
}

/** Theme mode persisted across launches (ThemeProvider `initial`). */
export function savedMode(): "device" | "day" | "night" {
  const v = getPref(PREF.mode);
  return v === "day" || v === "night" ? v : "device";
}
