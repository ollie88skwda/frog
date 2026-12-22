import type { LiftVerdict } from "../../engine/types";

export type LiftGroup = "up" | "holding" | "stuck" | "unsure";

/** Which way a lift is going, from the engine's own verdict. A thin history goes by its best guess; none at all is "unsure". */
export function liftGroup(v: LiftVerdict | undefined): LiftGroup {
  if (
    !v ||
    v.kind !== "status" ||
    v.state === "restart" ||
    (v.rough && v.scorePct == null)
  )
    return "unsure";
  const k = v.rough ? v.claim : v.state;
  if (k === "up" || k === "progressing") return "up";
  if (k === "flat" || k === "holding") return "holding";
  if (k === "down" || k === "drop" || k === "stalled" || k === "dropped")
    return "stuck";
  return "unsure";
}

export function groupLifts<T extends { verdict?: LiftVerdict }>(
  lifts: T[],
): Record<LiftGroup, T[]> {
  const out: Record<LiftGroup, T[]> = {
    up: [],
    holding: [],
    stuck: [],
    unsure: [],
  };
  for (const l of lifts) out[liftGroup(l.verdict)].push(l);
  for (const k of ["up", "stuck"] as const)
    out[k].sort(
      (a, b) => (b.verdict?.scorePct ?? 0) - (a.verdict?.scorePct ?? 0),
    );
  return out;
}
