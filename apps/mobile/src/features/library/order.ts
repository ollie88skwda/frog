/** Search results: the exact name, then lifts he has done (newest first), then names that start with it. The rest keeps its order. */
export function bestFirst<
  T extends { name: string; recentRank: number | null },
>(list: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  const tier = (e: T) => {
    const n = e.name.toLowerCase();
    return n === q ? 0 : e.recentRank != null ? 1 : n.startsWith(q) ? 2 : 3;
  };
  return [...list].sort(
    (a, b) =>
      tier(a) - tier(b) || (tier(a) === 1 ? a.recentRank! - b.recentRank! : 0),
  );
}
