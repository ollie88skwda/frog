import type { HistoryDetailView, HistoryPage } from "../../engine";
import type { ImportedSession } from "./core/types";

type Row = {
  weightKg?: number | null;
  reps?: number | null;
  rir?: number | null;
  durationSec?: number | null;
  distanceM?: number | null;
  side?: string | null;
  setType?: string | null;
};
const n = (v: number | null | undefined) =>
  v == null ? "" : String(Math.round(v * 100) / 100);
const row = (s: Row) =>
  [
    n(s.weightKg),
    n(s.reps),
    n(s.rir),
    n(s.durationSec),
    n(s.distanceM),
    s.side ?? "",
    s.setType ?? "normal",
  ].join("|");
const lift = (name: string, sets: Row[]) =>
  `${name.trim().toLowerCase()}:${sets.map(row).sort().join(",")}`;
const names = (l: string[]) =>
  [...new Set(l.map((x) => x.trim().toLowerCase()))].sort().join("\n");

/**
 * A workout with no date is saved as today, so the engine's "same start time" check never sees a second import.
 * Compare what is in it instead: same exercises, same sets. Returns when each one was saved, by its place in `sessions`.
 */
export function alreadyInHistory(
  sessions: ImportedSession[],
  page: (cursor: string | null) => HistoryPage,
  detail: (sessionId: string) => HistoryDetailView | null,
): Map<number, number> {
  const out = new Map<number, number>();
  if (sessions.length === 0) return out;
  const wanted = sessions.map((s) => ({
    names: names(s.exercises.map((e) => e.name)),
    key: s.exercises.map((e) => lift(e.name, e.sets)).join("\n"),
  }));
  let cursor: string | null = null;
  do {
    const p = page(cursor);
    for (const h of p.rows) {
      const k = names(h.exerciseNames);
      if (!wanted.some((w, i) => !out.has(i) && w.names === k)) continue;
      const key = detail(h.id)
        ?.blocks.map((b) => lift(b.exercise.name, b.sets))
        .join("\n");
      wanted.forEach((w, i) => {
        if (!out.has(i) && w.key === key) out.set(i, h.startedAt);
      });
    }
    cursor = p.nextCursor;
  } while (cursor && out.size < sessions.length);
  return out;
}
