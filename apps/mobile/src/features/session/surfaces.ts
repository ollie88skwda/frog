// Session-bound device surfaces: rest reminder notification, keep-awake, widget plan + Live Activity.
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as Notifications from "expo-notifications";
import { useEffect, useRef } from "react";
import { writeWidgetPlan } from "../../engine/native";
import type { SessionView } from "../../engine/types";
import { buildWidgetPlan, idleWidgetPlan } from "../../native/intents/plan";
import { PREF, getPref } from "../settings/device-prefs";
import { restReminderSeconds } from "./logic";

const TAG = "frog-session";
export function useKeepAwakePref(on: boolean) {
  useEffect(() => {
    if (!on) return;
    activateKeepAwakeAsync(TAG).catch(() => {});
    return () => { deactivateKeepAwake(TAG).catch(() => {}); };
  }, [on]);
}

let restNotif: string | null = null;
export async function cancelRestReminder() {
  const id = restNotif; restNotif = null;
  if (id) { try { await Notifications.cancelScheduledNotificationAsync(id); } catch {} }
}
/** Picking a time for one exercise is the moment to ask, or the choice would do nothing. */
export async function askRestPermission() {
  try { return (await Notifications.requestPermissionsAsync()).granted; } catch { return false; }
}
/** Local notification when rest is over: the exercise's own time, else the Settings one (0 = off). Never prompts. */
export async function scheduleRestReminder(exercise: string, exerciseSec?: number | null) {
  const sec = restReminderSeconds(exerciseSec, Number(getPref(PREF.restReminderSec) ?? "0"));
  await cancelRestReminder();
  if (!(sec > 0)) return;
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return;
    restNotif = await Notifications.scheduleNotificationAsync({
      content: { title: "Rest is over", body: `Ready for the next set of ${exercise}.`, sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: sec },
    });
  } catch {}
}

const widgetOn = () => (getPref(PREF.widgetLogging) ?? "1") === "1";
/** M7: the app writes widget-plan.json on every set/exercise change; the native module mirrors it to the Live Activity. */
export function useWidgetPlan(view: SessionView | undefined, restStartedAt: number | null) {
  const last = useRef("");
  useEffect(() => {
    if (!view) return;
    const sig = JSON.stringify([view.session.id, view.blocks.map((b) => [b.id, b.sets.length, b.exercise.id, b.prefill.weightKg, b.prefill.reps, b.prefill.rir]), restStartedAt]);
    if (sig === last.current) return;
    last.current = sig;
    try {
      const plan = buildWidgetPlan(view, { enabled: widgetOn() });
      if (restStartedAt) plan.restStartedAt = restStartedAt;
      writeWidgetPlan(JSON.stringify(plan));
    } catch {}
  }, [view, restStartedAt]);
}
export function endWidgetPlan(title = "Workout done") {
  try { writeWidgetPlan(JSON.stringify(idleWidgetPlan(title))); } catch {}
}
