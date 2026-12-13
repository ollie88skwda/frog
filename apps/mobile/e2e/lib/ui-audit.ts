// UI audit over the iOS accessibility tree (axe describe-ui). One function per rule, no overlap:
//   targets: every enabled interactive element frame >= 44x44 pt
//   overflow: no element frame extends beyond 0..width horizontally; width must be 390 on the reference device
//   fit: given testIDs are fully inside the viewport (0..height), not overlapping each other, and the screen exposes no scroll container with offscreen content
// Text size is NOT in the accessibility tree: it is audited statically (static-type-audit.ts) from source.
import { spawnSync } from "node:child_process";

export type El = { type?: string; role?: string; AXUniqueId?: string | null; AXLabel?: string | null; enabled?: boolean; frame: { x: number; y: number; width: number; height: number }; children?: El[]; traits?: string[] };
export const REF = { width: 390, height: 844 };

export function describe(udid: string): El[] {
  const r = spawnSync("axe", ["describe-ui", "--udid", udid, "--minimal-keys"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`AXE_FAILED: ${r.stderr.slice(0, 300)}. Next: axe list-simulators; boot the sim.`);
  return JSON.parse(r.stdout);
}
export function flatten(els: El[], out: El[] = []): El[] { for (const e of els) { out.push(e); if (e.children) flatten(e.children, out); } return out; }
const interactive = (e: El) => /Button|Switch|TextField|Slider|Link|Tab|Cell|Key/i.test(`${e.type ?? ""} ${e.role ?? ""}`) && e.enabled !== false;
const named = (e: El) => e.AXUniqueId || e.AXLabel || "(unnamed)";
export function viewport(tree: El[]) { const a = tree.find((e) => /Application/.test(`${e.type}${e.role}`)); return a?.frame ?? { x: 0, y: 0, ...REF }; }

export function targets(all: El[], vp = viewport(all)): string[] {
  return all.filter(interactive).filter((e) => e.frame.width > 0 && e.frame.y < vp.height && e.frame.y + e.frame.height > 0)
    .filter((e) => e.frame.width < 43.99 || e.frame.height < 43.99)
    .map((e) => `${named(e)} ${e.frame.width.toFixed(0)}x${e.frame.height.toFixed(0)} @(${e.frame.x.toFixed(0)},${e.frame.y.toFixed(0)})`);
}
export function overflow(all: El[], vp = viewport(all)): string[] {
  const bad = all.filter((e) => e.frame.width > 0 && (e.frame.x < -0.5 || e.frame.x + e.frame.width > vp.width + 0.5) && e.frame.x < vp.width)
    .map((e) => `${named(e)} x ${e.frame.x.toFixed(0)}..${(e.frame.x + e.frame.width).toFixed(0)} (viewport ${vp.width})`);
  if (Math.abs(vp.width - REF.width) > 0.5) bad.push(`viewport width ${vp.width} != reference ${REF.width} (run on iPhone 13 / 390x844)`);
  return bad;
}
export function fit(all: El[], ids: string[], vp = viewport(all)): string[] {
  const out: string[] = []; const found = ids.map((id) => ({ id, e: all.find((x) => x.AXUniqueId === id) }));
  for (const f of found) {
    if (!f.e) { out.push(`${f.id}: not on screen`); continue; }
    const { x, y, width: w, height: h } = f.e.frame;
    if (y < 0 || y + h > vp.height + 0.5 || x < 0 || x + w > vp.width + 0.5) out.push(`${f.id}: outside viewport (${x.toFixed(0)},${y.toFixed(0)} ${w.toFixed(0)}x${h.toFixed(0)})`);
  }
  const els = found.filter((f) => f.e).map((f) => f as { id: string; e: El });
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { const a = els[i].e.frame, b = els[j].e.frame;
    if (a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1) out.push(`${els[i].id} overlaps ${els[j].id}`); }
  const scroll = all.filter((e) => /ScrollView|Scroll/i.test(`${e.type}${e.role}`) && /^screen-session/.test(e.AXUniqueId ?? ""));
  for (const s of scroll) { const kids = flatten(s.children ?? []); if (kids.some((k) => k.frame.y + k.frame.height > vp.height + 0.5)) out.push(`${s.AXUniqueId}: scroll container has offscreen content (page scrolls with pad up)`); }
  return out;
}
