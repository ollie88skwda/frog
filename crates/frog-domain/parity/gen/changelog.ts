import { parseDecisionsLog } from "../../../../packages/core/src/domain/changelog";
import type { Rng } from "../rng";
export default (r: Rng) => {
  const out: { input: unknown; output: unknown }[] = [];
  const add = (md: string) => out.push({ input: md, output: parseDecisionsLog(md) });
  add("# DECISIONS.md\n\n## Product\n\n- **2026-01-01** — First decision.\n");
  add("## Design\n\n- **2026-02-03 (rest stopwatch)** — Narrows the trigger.\n");
  add(["## Product", "", "- **2026-03-01 (custom exercise adder)** — Users can create exercises.", "  **Extend `exercises`, no new table.** Nullable columns.", "  **Muscle role, not just array order.** Second detail.", "- **2026-03-02** — Next entry starts a fresh bullet."].join("\n"));
  add(["## Product", "- **2026-01-01** — Real decision.", "## Backlog — lesson content", "- [ ] `rpe` — ______ (some placeholder line)", "- [ ] `rest-between-sets` — ______"].join("\n"));
  add(["## Product", "- **2026-01-01** — Oldest.", "- **2026-03-01** — Newest.", "- **2026-02-01** — Middle.", "- **2026-02-01 (same day, second)** — Middle, second entry."].join("\n"));
  add(["## Product", "- **2026-07-30 (session-page cleanup)** — First pass.", "- **2026-07-30 (session-page cleanup)** — Second pass."].join("\n"));
  add("# DECISIONS.md\n\nJust prose, no bullets.\n"); add("");
  const d = () => `${r.pick([2025, 2026])}-${r.pick(["01", "02", "11", "12"])}-${r.pick(["01", "15", "30"])}`;
  const pool = [
    () => `## ${r.pick(["Product", " Design ", "Backlog — x", "A", ""])}`, () => "##", () => "## ", () => "#  Title",
    () => `- **${d()}** — ${r.pick(["Body", "  padded  ", "", "with — dash", "x"])}`,
    () => `- **${d()} (${r.pick(["title", "a b", ""])})** — ${r.pick(["B", "C d"])}`,
    () => `- **${d()}  (spaced)** — body`, () => `- **${d()}(tight)**— body`, () => `- **${d()}** -- hyphen`, () => `- **${d()}**—nospace`,
    () => `- **${d()} (a)(b)** — body`, () => `- **${d()} (unclosed** — body`, () => `- **26-01-01** — short`, () => `  - **${d()}** — indented`,
    () => "", () => "   ", () => "  continuation line", () => "\tTabbed  cont ", () => "plain text", () => "- [ ] todo — x", () => "- **2026-01-01** — crlf\r", () => "## head\r",
  ];
  for (let i = 0; i < 250; i++) add(Array.from({ length: r.int(0, 14) }, () => r.pick(pool)()).join(r.chance(0.9) ? "\n" : "\r\n"));
  return { parseDecisionsLog: out };
};
