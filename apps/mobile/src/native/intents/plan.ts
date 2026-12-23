// WP11: builds widget-plan.json (shape = targets/FrogWidget/_shared/FrogWidgetShared.swift WidgetPlan)
// from the engine's SessionView. M7: the app writes it after each change; the extension only reads it.
import type { SessionView, WeightUnit } from "../../engine/types";
import { swappedAway } from "../../features/session/model";

/** RIR range shared with the Swift AdjustSetIntent (clamp 0...5). */
export const WIDGET_RIR_MAX = 5;
const rirInt = (r: number | null | undefined): number | null => (r == null ? null : Math.min(WIDGET_RIR_MAX, Math.max(0, Math.round(r))));

export type WidgetSlot = {
  seId: string; exercise: string; setNo: number; setIndex: number; setCount: number;
  weight: number | null; reps: number | null; rir: number | null;
  hasWeight: boolean; hasReps: boolean; supported: boolean; setType: "normal" | "warmup"; last: string | null;
};
export type WidgetPlan = {
  v: 1; sessionId: string | null; unit: WeightUnit; enabled: boolean; slots: WidgetSlot[]; cursor: number;
  loggedCount: number; restStartedAt: number | null; updatedAt: number; startedAt: number | null;
  idle: { title: string; detail?: string } | null;
};

const KG_PER_LB = 0.45359237;
const round2 = (n: number) => Math.round(n * 100) / 100;
const fmt = (n: number) => String(round2(n));

export function toDisplay(kg: number | null, unit: WeightUnit): number | null {
  return kg == null ? null : round2(unit === "lb" ? kg / KG_PER_LB : kg);
}

/** One slot per remaining planned set of every block, in block order; cursor = first unlogged. */
export function buildWidgetPlan(view: SessionView, opts: { enabled: boolean; now?: number }): WidgetPlan {
  const unit = view.units.weight;
  const slots: WidgetSlot[] = [];
  let logged = 0;
  let lastLoggedAt: number | null = null;
  for (const [k, b] of view.blocks.entries()) {
    const type = b.exercise.exerciseType;
    const hasReps = type !== "duration" && type !== "distance";
    const hasWeight = type === "weight_reps" || type === "weighted_bodyweight" || type === "assisted";
    const timed = type === "duration" || type === "distance" || type.includes("duration") || type.includes("distance");
    const supported = !timed && b.exercise.laterality !== "unilateral";
    const done = b.sets.length;
    logged += done;
    for (const s of b.sets) if (lastLoggedAt == null || s.createdAt > lastLoggedAt) lastLoggedAt = s.createdAt;
    const total = swappedAway(view.blocks, k) ? done : Math.max(b.prefill.of ?? 0, b.planned.length, done + 1);
    let work = b.sets.filter((s) => s.setType !== "warmup").length;
    for (let i = done; i < total; i++) {
      const pre = i === done ? b.prefill : null;
      const planned = b.planned[i];
      const setType = (pre?.setType ?? planned?.setType) === "warmup" ? "warmup" : "normal";
      // last time's matching set; the routine's own numbers only for a warm-up or with no last time
      const g = setType === "warmup" || !b.ghost.length ? undefined : b.ghost[Math.min(work++, b.ghost.length - 1)];
      const lastW = toDisplay(g?.weightKg ?? null, unit);
      const w = toDisplay(pre?.weightKg ?? (g ? g.weightKg : planned?.weightKg) ?? null, unit);
      const r = pre?.reps ?? g?.reps ?? planned?.repsMax ?? planned?.repsMin ?? null;
      slots.push({
        seId: b.id, exercise: b.exercise.name, setNo: i, setIndex: i + 1, setCount: total,
        weight: w, reps: r, rir: rirInt(pre?.rir ?? g?.rir ?? planned?.rirMin ?? b.prefill.rir ?? null), hasWeight, hasReps, supported,
        setType,
        last: g ? [lastW != null ? fmt(lastW) : null, g.reps != null ? String(g.reps) : null].filter(Boolean).join(" × ") || null : null,
      });
    }
  }
  return {
    v: 1, sessionId: view.session.id, unit, enabled: opts.enabled, slots, cursor: 0, loggedCount: logged,
    restStartedAt: lastLoggedAt, updatedAt: opts.now ?? Date.now(), startedAt: view.session.startedAt, idle: null,
  };
}

export function idleWidgetPlan(title: string, detail?: string, now = Date.now()): WidgetPlan {
  return { v: 1, sessionId: null, unit: "kg", enabled: true, slots: [], cursor: 0, loggedCount: 0, restStartedAt: null, updatedAt: now, startedAt: null, idle: { title, detail } };
}
