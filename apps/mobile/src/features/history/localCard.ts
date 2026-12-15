import type { HistoryDetailView, ShareCard } from "../../engine/types";
import { fmtDuration, fmtVolume, fmtDate, setLine } from "./format";

export function localCard(d: HistoryDetailView): ShareCard {
  const u = d.units.weight;
  return {
    kind: "session",
    title: d.session.title || "Workout",
    stats: [
      { label: "Time", value: fmtDuration(d.totals.durationMs) },
      { label: "Sets", value: String(d.totals.setCount) },
      { label: "Volume", value: fmtVolume(d.totals.volumeKg, u) },
      { label: "Records", value: String(d.totals.prCount) },
    ],
    lines: [fmtDate(d.session.startedAt), ...d.blocks.map((b) => {
      const top = b.sets.filter((s) => s.setType !== "warmup").sort((a, c) => (c.weightKg ?? 0) - (a.weightKg ?? 0))[0];
      return top ? `${b.exercise.name}  ${setLine(top, u)}` : b.exercise.name;
    })],
  };
}
