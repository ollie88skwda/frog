import { numericInputMode, sanitizeNumeric } from "../../../../packages/core/src/domain/numeric";
import type { Rng } from "../rng";
export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = { sanitizeNumeric: [], numericInputMode: [] };
  const add = (k: string, input: unknown, output: unknown) => f[k].push({ input, output });
  const tv: [string, any?][] = [["12"], ["1a2b"], ["-5"], ["8.5"], ["1 2e3"], [""], [" 80 kg ", { decimal: true }], ["+1e5", { decimal: true }], ["abc"], ["82.5", { decimal: true }], ["1.2.3", { decimal: true }], ["..5", { decimal: true }], ["7.", { decimal: true }], ["82,5", { decimal: true }], ["82.5,1", { decimal: true }], ["1.2345", { decimal: true }], ["1.2345", { decimal: true, maxDecimals: 1 }]];
  for (const [s, o] of tv) add("sanitizeNumeric", [s, o ?? null], sanitizeNumeric(s, o));
  const pool = "0123456789..,,  -+eabkg\u0663\u00e9".split("");
  for (let i = 0; i < 400; i++) {
    const s = Array.from({ length: r.int(0, 12) }, () => r.pick(pool)).join("");
    const o = r.pick([null, {}, { decimal: false }, { decimal: true }, { decimal: true, maxDecimals: r.int(0, 4) }, { decimal: true, maxDecimals: 0 }, { decimal: true, maxDecimals: -1 }]);
    add("sanitizeNumeric", [s, o], sanitizeNumeric(s, o ?? undefined));
  }
  add("numericInputMode", true, numericInputMode(true)); add("numericInputMode", false, numericInputMode(false));
  return f;
};
