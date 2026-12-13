import * as U from "../../../../packages/core/src/domain/units";
import type { Rng } from "../rng";

const unit = (r: Rng) => r.pick(["kg", "lb"] as const);
const n = (r: Rng) => r.pick([0, -0.1, -2.5, 0.25, 45.359237, 100, 82.55, 1234.5, 99999.99, 1234567.891, 0.4999, 12345.6, r.float(-50, 5000), r.float(0, 1e7), r.int(0, 400) / 4]);

export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = {};
  const add = (k: string, input: unknown, output: unknown) => (f[k] ||= []).push({ input, output });
  // TS test inputs verbatim
  add("lbToKg", 100, U.lbToKg(100)); add("kgToLb", U.lbToKg(225), U.kgToLb(U.lbToKg(225)));
  add("toDisplayWeight", [45.359237, "lb"], U.toDisplayWeight(45.359237, "lb"));
  add("formatWeight", [82.55, "kg"], U.formatWeight(82.55, "kg"));
  for (let i = 0; i < 150; i++) {
    const x = n(r), u = unit(r);
    add("lbToKg", x, U.lbToKg(x)); add("kgToLb", x, U.kgToLb(x));
    add("toDisplayWeight", [x, u], U.toDisplayWeight(x, u));
    add("unitLabel", u, U.unitLabel(u));
    add("formatWeight", [x, u], U.formatWeight(x, u));
    add("formatVolumeNumber", [x, u], U.formatVolumeNumber(x, u));
    add("formatVolume", [x, u], U.formatVolume(x, u));
    add("miToM", x, U.miToM(x)); add("kmToM", x, U.kmToM(x)); add("inToCm", x, U.inToCm(x));
    const du = r.pick(["km", "mi"] as const), lu = r.pick(["cm", "in"] as const);
    const m = r.pick([0, 1609.344, 5000, 42195, r.float(0, 50000), x * 10]);
    add("toDisplayDistance", [m, du], U.toDisplayDistance(m, du));
    add("formatDistance", [m, du], U.formatDistance(m, du));
    const cm = r.pick([0, 2.54, 91.44, r.float(0, 200), x]);
    add("toDisplayLength", [cm, lu], U.toDisplayLength(cm, lu));
    add("formatLength", [cm, lu], U.formatLength(cm, lu));
  }
  return f;
};
