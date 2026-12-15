// Paste-workout parser (port of packages/core generator/parse-routine.ts, simplified): one exercise per line,
// "Bench press 3x8", "Squat 4 x 5-8", "Curl 3 sets of 10". Lines without sets x reps are returned as `unparsed`.
export type PastedLine = { name: string; sets: number; reps: number; repsMax: number | null };
export const MAX_PASTE_EXERCISES = 50;
export const MAX_PASTE_SETS = 20;

export function parsePasted(text: string): { lines: PastedLine[]; unparsed: string[]; overflow: boolean } {
  const lines: PastedLine[] = [];
  const unparsed: string[] = [];
  let overflow = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^[\s\-*•\d.)]+(?=[A-Za-z])/, "").trim();
    if (!raw.trim()) continue;
    const m = line.match(/^(.*?)[\s:,-]*(\d{1,2})\s*(?:x|×|sets?\s*(?:of|x)?)\s*(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\s*(?:reps?)?\s*$/i);
    if (!m || !m[1]!.trim()) { unparsed.push(raw.trim()); continue; }
    if (lines.length >= MAX_PASTE_EXERCISES) { overflow = true; continue; }
    const reps = Number(m[3]);
    const max = m[4] ? Number(m[4]) : null;
    lines.push({ name: m[1]!.trim(), sets: Math.min(MAX_PASTE_SETS, Number(m[2])), reps, repsMax: max && max > reps ? max : null });
  }
  return { lines, unparsed, overflow };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
/** Confident unique match: exact normalized name or alias, else a single exercise whose name contains all words. */
export function matchName<T extends { id: string; name: string }>(name: string, lib: T[]): T | null {
  const n = norm(name);
  const exact = lib.filter((e) => norm(e.name) === n);
  if (exact.length === 1) return exact[0]!;
  const words = n.split(" ").filter(Boolean);
  if (!words.length) return null;
  const hits = lib.filter((e) => { const en = norm(e.name); return words.every((w) => en.includes(w)); });
  return hits.length === 1 ? hits[0]! : null;
}
