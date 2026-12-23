import type { Finding, FindingsView } from "../../engine/types";

/** The month a report link asked for. With none, the last finished month (Today announces that one), else the newest. */
export const pickMonth = (
  asked: string | undefined,
  months: string[],
  current: string,
) =>
  asked === "latest"
    ? months[0]
    : asked && /^\d{4}-\d{2}$/.test(asked)
      ? asked
      : (months.find((m) => m < current) ?? months[0]);

/** `list` is newest first. Where the arrows go from `sel`; undefined hides that arrow. */
export function neighbours<T extends string | number>(
  list: T[],
  sel: T,
): { older?: T; newer?: T } {
  return {
    older: list.find((x) => x < sel),
    newer: [...list].reverse().find((x) => x > sel),
  };
}

/** Findings is about sleep, food and stress. Trend verdicts live on All exercises; their advice keeps the exercise name. */
export function splitFindings(v: FindingsView) {
  const by = new Map<string, Finding>(v.findings.map((x) => [x.id, x]));
  return {
    conditions: v.findings.filter((x) => x.kind === "condition"),
    waiting: v.findings.filter((x) => x.kind === "condition_countdown"),
    ideas: v.recommendations.flatMap((r) => {
      const f = by.get(r.findingId);
      if (!f?.exerciseId) return [];
      return [
        {
          id: r.id,
          exerciseId: f.exerciseId,
          name: f.title.replace(/ (e1RM|estimated max)$/, ""),
          text: r.text,
        },
      ];
    }),
  };
}

// The engine cannot take a dismissal back (coach events are append-only), so it is saved after the undo window.
const pending = new Set<string>();
export const isDismissing = (id: string) => pending.has(id);
/** Saves `commit` after `ms`; the returned function cancels it. */
export function dismissLater(
  ids: string[],
  commit: () => void,
  ms = 6500,
): () => void {
  for (const id of ids) pending.add(id);
  const done = () => {
    for (const id of ids) pending.delete(id);
  };
  const timer = setTimeout(() => {
    done();
    commit();
  }, ms);
  return () => {
    clearTimeout(timer);
    done();
  };
}
