// Voice registers: Human / Frog / Ultrafrog. Port of apps/web/src/lib/voice.ts (text transform only; numbers never change).
import { useCallback } from "react";
import { PREF, getPref, usePref } from "./device-prefs";

export type Register = "human" | "frog" | "ultra";
const norm = (s: string | null): Register => (s === "human" || s === "ultra" ? s : "frog");

const UNITS = new Set(["kg", "lb", "lbs", "rir", "e1rm", "n", "s", "sec", "min", "hr", "hrs", "h", "reps", "rep", "set", "sets", "bw", "r", "p", "ci", "x", "km", "mi", "cm", "in"]);
function matchCase(core: string): string {
  if (core === core.toUpperCase() && core !== core.toLowerCase()) return "RIBBIT";
  if (core[0] === core[0].toUpperCase() && core[0] !== core[0].toLowerCase()) return "Ribbit";
  return "ribbit";
}
export function ribbit(text: string): string {
  return text.split(/(\s+)/).map((tok) => {
    if (/^\s*$/.test(tok)) return tok;
    const m = tok.match(/^([^0-9A-Za-zÀ-ɏ]*)([\s\S]*?)([^0-9A-Za-zÀ-ɏ]*)$/);
    if (!m) return tok;
    const [, lead, core, trail] = m;
    if (core === "" || /[0-9]/.test(core) || UNITS.has(core.toLowerCase())) return tok;
    return lead + matchCase(core) + trail;
  }).join("");
}
const speak = (r: Register, human: string, frog?: string) => (r === "human" ? human : r === "ultra" ? ribbit(frog ?? human) : (frog ?? human));

export function useVoice() {
  const [raw, setRaw] = usePref(PREF.register, "frog");
  const register = norm(raw);
  const t = useCallback((human: string, frog?: string) => speak(register, human, frog), [register]);
  return { register, setRegister: setRaw as (r: Register) => void, t };
}
export const voice = (human: string, frog?: string) => speak(norm(getPref(PREF.register)), human, frog);
