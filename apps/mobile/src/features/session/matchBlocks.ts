type Block = { id: string; name: string };

const FILLER = new Set(["barbell", "dumbbell", "db", "bb", "the", "a"]);
const toks = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);

/** Score blocks against a spoken name; returns best-scoring blocks (all ties). Empty = no match. */
export function matchBlocks(name: string, blocks: Block[]): Block[] {
  const q = toks(name);
  const qc = q.filter((t) => !FILLER.has(t));
  const core = qc.length ? qc : q;
  if (!core.length) return [];
  let best = 0;
  let out: Block[] = [];
  for (const b of blocks) {
    const bt = toks(b.name);
    const bc = bt.filter((t) => !FILLER.has(t));
    const full = bc.length ? bc : bt;
    let hit = 0;
    for (const t of core) if (full.some((x) => x === t || x.startsWith(t) || (t.length > 3 && t.startsWith(x)))) hit++;
    if (hit === 0) continue;
    let score = hit / core.length * 10 + hit / full.length * 5;
    if (hit === core.length && hit === full.length) score += 20; // exact
    if (q.join(" ") === bt.join(" ")) score += 5; // filler included exactly
    if (score > best + 1e-9) { best = score; out = [b]; } else if (Math.abs(score - best) < 1e-9) out.push(b);
  }
  return out;
}

