// Pure history rules (no React).
import type { Ms, WeightUnit } from "../../engine/types";
import { distToM, mToDist, rirOf } from "../session/model";
import { kgToUnit, unitToKg } from "../session/units";
import { localDateKey, noonOf } from "./format";

/** A moved workout keeps its length, and never ends in the future. */
export function movedTimes(
  s: { startedAt: Ms; endedAt: Ms | null },
  startedAt: Ms,
  now: Ms,
): { startedAt: Ms; endedAt?: Ms } {
  if (s.endedAt == null) return { startedAt: Math.min(startedAt, now) };
  const len = Math.max(0, s.endedAt - s.startedAt);
  const start = Math.min(startedAt, now - len);
  return { startedAt: start, endedAt: start + len };
}

/** Today starts now, like any workout; an earlier day starts at its noon. */
export const retroStart = (day: string, now: Ms): Ms =>
  day === localDateKey(now) ? now : noonOf(day);
export const canLogOn = (day: string, now: Ms) => day <= localDateKey(now);

/** An open workout is continued, not read. */
export const rowTarget = (row: { endedAt: Ms | null }): "detail" | "session" =>
  row.endedAt == null ? "session" : "detail";

type Editable = {
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
  rirMin: number | null;
  rirMax: number | null;
  durationSec: number | null;
  distanceM: number | null;
};
type Values = {
  weight?: number | null;
  reps?: number | null;
  rir?: number | null;
  time?: number | null;
  distance?: number | null;
};

/** Only what was changed, so an untouched value keeps exactly what is stored. A field not in `v` was not on screen. */
export function setPatch(
  was: Editable,
  v: Values,
  u: WeightUnit,
  du: "km" | "mi",
): Partial<Editable> {
  const p: Partial<Editable> = {};
  if (v.weight !== undefined && v.weight !== kgToUnit(was.weightKg, u))
    p.weightKg = unitToKg(v.weight, u);
  if (v.reps !== undefined && v.reps !== was.reps) p.reps = v.reps;
  if (v.time !== undefined && v.time !== was.durationSec)
    p.durationSec = v.time;
  if (v.distance !== undefined && v.distance !== mToDist(was.distanceM, du))
    p.distanceM = distToM(v.distance, du);
  // a changed RIR replaces a stored range
  if (v.rir !== undefined && v.rir !== rirOf(was))
    Object.assign(
      p,
      { rir: v.rir },
      was.rirMin != null || was.rirMax != null
        ? { rirMin: null, rirMax: null }
        : {},
    );
  return p;
}

/** `?month=YYYY-MM` from a link; anything else opens this month. */
export function monthParam(value: unknown, now: Ms): { y: number; m: number } {
  const hit =
    typeof value === "string" ? /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value) : null;
  const d = new Date(now);
  return hit
    ? { y: Number(hit[1]), m: Number(hit[2]) - 1 }
    : { y: d.getFullYear(), m: d.getMonth() };
}

/** Break a share card title into at most two lines of `max` characters. */
export function wrapTitle(title: string, max = 18): string[] {
  const clip = (s: string) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
  if (title.length <= max) return [title];
  const cut = title.lastIndexOf(" ", max);
  return cut > 0
    ? [title.slice(0, cut), clip(title.slice(cut + 1))]
    : [`${title.slice(0, max - 1)}-`, clip(title.slice(max - 1))];
}

/** Font size at which the longest title line fits `width`. Capitals are wider than small letters. */
export function titleSize(lines: string[], width: number, max = 104): number {
  const ems = Math.max(
    ...lines.map((l) =>
      [...l].reduce((n, ch) => n + (/[A-Z—…]/.test(ch) ? 0.78 : 0.56), 0),
    ),
    1,
  );
  return Math.min(max, Math.floor(width / ems));
}

/** A share card line that fits the image: the name is shortened, never the number after it. */
export function fitLine(line: string, max = 40): string {
  if (line.length <= max) return line;
  const cut = Math.max(
    ...[" · ", ": ", "  "].map((sep) => line.lastIndexOf(sep)),
  );
  const value = cut > 0 ? line.slice(cut) : "";
  const room = max - value.length - 1;
  return room >= 6
    ? `${line.slice(0, room).trimEnd()}…${value}`
    : `${line.slice(0, max - 1)}…`;
}
