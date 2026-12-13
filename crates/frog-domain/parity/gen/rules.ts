import { EVIDENCE_RULES, EVIDENCE_TIER_LABELS, evidenceRule, weakestTier } from "../../../../packages/core/src/evidence/rules";
import type { Rng } from "../rng";

export default (r: Rng) => {
  const f = { tables: [] as any[], evidenceRule: [] as any[], weakestTier: [] as any[] };
  const add = (k: keyof typeof f, input: unknown, output: unknown) => f[k].push({ input, output });
  add("tables", null, { EVIDENCE_RULES, EVIDENCE_TIER_LABELS });
  const ids = [...EVIDENCE_RULES.map((x) => x.id), "R99", "", "r1", "C0"];
  for (const id of ids) add("evidenceRule", id, evidenceRule(id) ?? null);
  add("weakestTier", ["R1", "R4"], weakestTier(["R1", "R4"]));
  add("weakestTier", ["R1", "R8b"], weakestTier(["R1", "R8b"]));
  add("weakestTier", [], weakestTier([]));
  for (let i = 0; i < 300; i++) {
    const xs = Array.from({ length: r.int(0, 5) }, () => r.pick(ids));
    add("weakestTier", xs, weakestTier(xs));
  }
  return f;
};
