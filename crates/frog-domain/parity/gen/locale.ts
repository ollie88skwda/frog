// localeCompare parity (ICU) over names that occur: ASCII, accents, punctuation, digits, ids.
import type { Rng } from "../rng";
export default (r: Rng) => {
  const names = ["Ångström", "Angstrom", "Zebra", "Éclair", "Eclair", "eclair", "Über row", "Uber row", "zürich", "Ñandú", "Row-1", "Row 1", "Row_1", "row", "Row", "10 kg", "9 kg", "Straße", "Strasse", "Çalışma", "Cable fly (high)", "Cable fly - high", "Äb", "Az", "C2c-stall", "C2c-overshoot", "C2c-progress", "C11", "C1", "C9b", "C9d", "ß", "ss", "", " ", "a", "A", "B", "b", "Squat", "squat", "SQUAT", "Bench Press", "bench-press", "Bench 2", "Bench 10", "Curl 1", "Zottman", "Ab wheel", "ab-wheel", "Hängende Beinheber", "Kniebeuge", "Développé couché", "Soulevé de terre", "Élévations latérales", "Tirage à la poulie", "Sentadilla", "Peso muerto", "Press de banca", "ベンチプレス", "スクワット", "深蹲", "Bænkpres", "Øvelse", "Œuvre", "æ", "ae", "Ž", "Z", "z", "İstanbul", "Istanbul", "ı", "i", "I", "x²", "x2", "½ squat", "1/2 squat", "😀", "a😀", "Bar\u200Bbell", "Barbell", "e\u0301", "é", "Éa", "Ea"];
  const out: { input: unknown; output: unknown }[] = [];
  for (const a of names) for (const b of names) if (a <= b || r.chance(0.15)) out.push({ input: [a, b], output: Math.sign(a.localeCompare(b)) });
  return { localeCompare: out };
};
