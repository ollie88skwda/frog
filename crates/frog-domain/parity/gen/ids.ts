import type { Rng } from "../rng";
// ids.ts only exports random newId (skipped). The ids.test.ts shape regex is the oracle for is_v4_uuid.
const RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export default (r: Rng) => {
  const out: { input: unknown; output: unknown }[] = [];
  const hex = (k: number, set = "0123456789abcdefABCDEF") => Array.from({ length: k }, () => set[r.int(0, set.length - 1)]).join("");
  for (let i = 0; i < 300; i++) {
    let s = [hex(8), hex(4), "4" + hex(3), r.pick("89abAB89".split("")) + hex(3), hex(12)].join("-");
    if (r.chance(0.5)) {
      const k = r.int(0, 3);
      if (k === 0) s = s.slice(0, r.int(0, 35));
      else if (k === 1) { const p = r.int(0, 35); s = s.slice(0, p) + r.pick(["g", "-", "4", "z", "c", "1"]) + s.slice(p + 1); }
      else if (k === 2) s += r.pick(["", "\n", "0"]);
      else s = hex(36, "0123456789abcdef-");
    }
    out.push({ input: s, output: RE.test(s) });
  }
  out.push({ input: "00000000-0000-4000-8000-0000000000a1", output: true }, { input: "", output: false });
  return { isV4Uuid: out };
};
