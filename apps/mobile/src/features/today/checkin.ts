// Today's check-in, held until a workout starts: any Start button takes it, then it is cleared.
// It only counts on the day it was filled in, so yesterday's sleep is never saved again.
import { useSyncExternalStore } from "react";
import type { Json } from "../../engine/types";

export type ReadinessValues = Record<string, Json>;

const NONE: ReadinessValues = {};
const listeners = new Set<() => void>();
let held = { day: "", values: NONE };
const today = () => new Date().toDateString();

export const checkin = () => (held.day === today() ? held.values : NONE);
export function setCheckin(values: ReadinessValues) {
  held = { day: today(), values };
  for (const f of listeners) f();
}
export const useCheckin = () =>
  useSyncExternalStore(
    (f: () => void) => {
      listeners.add(f);
      return () => void listeners.delete(f);
    },
    checkin,
  );
