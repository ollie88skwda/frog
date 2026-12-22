// Pure logic for the iOS widget / Live Activity logger (docs/ios-widget.md):
// which sets the widget offers next, prefilled the way the in-app logger
// prefills them, and how a set queued by the widget becomes a Repo.logSet
// call. No React, no Capacitor: unit-tested in widget-plan.test.ts.
import {
  countSets,
  type ExerciseType,
  type GhostSet,
  ghostForSet,
  groupSetsBySetNo,
  type LoggedSet,
  lbToKg,
  type NewSetInput,
  TYPE_FIELDS,
  toDisplayWeight,
} from "@frog/core";
import { weightStep } from "@/components/session/entry";
import { plannedSetCount } from "@/components/session/log-nav";

export type WidgetSlot = {
  seId: string;
  exercise: string;
  setNo: number;
  setIndex: number;
  setCount: number;
  weight: number | null;
  reps: number | null;
  hasWeight: boolean;
  hasReps: boolean;
  weightStep: number;
  supported: boolean;
  source: "last" | "plan" | "carry";
  setType: "normal" | "warmup";
};

export type WidgetPlan = {
  sessionId: string;
  unit: "kg" | "lb";
  slots: WidgetSlot[];
  cursor: number;
  loggedCount: number;
  updatedAt: number;
};

export type WidgetBlock = {
  seId: string;
  name: string;
  exerciseType: ExerciseType;
  unilateral: boolean;
  committed: LoggedSet[];
  /** Routine / copy-workout seeds (one per planned set). */
  seeds: {
    setType: string;
    weightKg: number | null;
    reps: number | null;
    durationSec?: number | null;
    distanceM?: number | null;
  }[];
  /** Last time's sets for this exercise (the logger's grey placeholders). */
  ghost: GhostSet[];
};

/**
 * The sets still to log, starting at the exercise the user is on, then the
 * ones after it, then any earlier exercise with planned sets left. Each slot
 * is prefilled like the logger's placeholder: last time's set at the same
 * position, else the routine target, else (`carry`) the set before it.
 */
export function buildWidgetPlan(opts: {
  sessionId: string;
  unit: "kg" | "lb";
  blocks: WidgetBlock[];
  activeSeId: string | null;
  now?: number;
}): WidgetPlan {
  const { unit, blocks } = opts;
  const start = Math.max(
    0,
    blocks.findIndex((b) => b.seId === opts.activeSeId),
  );
  const ordered = [...blocks.slice(start), ...blocks.slice(0, start)];
  const slots: WidgetSlot[] = [];
  let loggedCount = 0;
  for (const b of ordered) {
    const done = countSets(b.committed);
    loggedCount += done;
    const planned = plannedSetCount(b.seeds.length);
    const f = TYPE_FIELDS[b.exerciseType] ?? TYPE_FIELDS.weight_reps;
    const supported =
      (f.weight || f.reps) && !f.duration && !f.distance && !b.unilateral;
    let nextSetNo = b.committed.reduce((n, s) => Math.max(n, s.setNo + 1), 0);
    // The previous working set in this session, for "carry" slots.
    const lastWorking = [...b.committed]
      .reverse()
      .find((s) => s.setType !== "warmup" && s.side !== "right");
    let prev: { weight: number | null; reps: number | null } | null =
      lastWorking
        ? {
            weight:
              lastWorking.weightKg != null
                ? toDisplayWeight(lastWorking.weightKg, unit)
                : null,
            reps: lastWorking.reps,
          }
        : null;
    // Kinds of every set before the slot: logged ones, then earlier slots.
    const types: (string | null)[] = groupSetsBySetNo(b.committed).map(
      (rows) => rows[0].setType ?? null,
    );
    for (let i = done; i < planned; i++) {
      const seed = b.seeds[i];
      const g = ghostForSet(b.ghost, types, seed?.setType);
      types.push(seed?.setType ?? "normal");
      let weight: number | null = null;
      let reps: number | null = null;
      let source: WidgetSlot["source"] = "carry";
      if (g.weightKg != null || g.reps != null) {
        weight = g.weightKg != null ? toDisplayWeight(g.weightKg, unit) : null;
        reps = g.reps;
        source = "last";
      } else if (seed && (seed.weightKg != null || seed.reps != null)) {
        weight =
          seed.weightKg != null ? toDisplayWeight(seed.weightKg, unit) : null;
        reps = seed.reps;
        source = "plan";
      } else if (prev) {
        weight = prev.weight;
        reps = prev.reps;
      }
      const setType = seed?.setType === "warmup" ? "warmup" : "normal";
      slots.push({
        seId: b.seId,
        exercise: b.name,
        setNo: nextSetNo++,
        setIndex: i + 1,
        setCount: planned,
        weight: f.weight ? weight : null,
        reps: f.reps ? reps : null,
        hasWeight: f.weight,
        hasReps: f.reps,
        weightStep: weightStep(unit),
        supported,
        source,
        setType,
      });
      if (setType !== "warmup") prev = { weight, reps };
    }
  }
  return {
    sessionId: opts.sessionId,
    unit,
    slots,
    cursor: 0,
    loggedCount,
    updatedAt: opts.now ?? Date.now(),
  };
}

/** A set the widget queued in the App Group (FrogWidgetPlugin.getState). */
export type PendingWidgetLog = {
  id: string;
  sessionId: string;
  seId: string;
  setNo: number;
  weight: number | null;
  reps: number | null;
  unit: "kg" | "lb";
  setType: string;
  loggedAt: number;
};

/** The Repo.logSet input for a queued widget set (weight back to kg). */
export function pendingToSetInput(p: PendingWidgetLog): NewSetInput {
  return {
    weightKg:
      p.weight == null ? null : p.unit === "lb" ? lbToKg(p.weight) : p.weight,
    reps: p.reps,
    setType: p.setType === "warmup" ? "warmup" : "normal",
    side: null,
    restSec: null,
  };
}
