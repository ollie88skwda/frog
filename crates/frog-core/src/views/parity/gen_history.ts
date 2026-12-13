import { writeFileSync } from "node:fs";
import { computeRecords, countSets, e1rmOfSet, localDateKey, roundE1rmDisplay, sessionE1rm, sessionVolumeKg } from "@frog/core";
import { summarizeSessions } from "../../../../../apps/web/src/components/progress/derive";
import { blocksOf, exById, historyOf, loadTables, setsOfBlock } from "./gen_common";

const tz = process.env.TZ ?? "UTC";
const t = loadTables(tz);
const ex = exById(t);
const hist = historyOf(t);
const rirMax = 4;
const summary = summarizeSessions(hist, rirMax);
const events = computeRecords(hist, { includeWarmups: false }).events;
const bw = [...t.measurements].filter((m: any) => m.bodyweightKg != null).sort((a: any, b: any) => (a.measuredOn < b.measuredOn ? 1 : -1))[0]?.bodyweightKg ?? null;
const rows: any[] = [];
for (const s of t.sessions) {
  const blocks = blocksOf(t, s.id);
  const vb = blocks.map((b: any) => ({ exerciseType: ex.get(b.exerciseId).exerciseType, sets: setsOfBlock(t, b.id) }));
  const sm = summary.get(s.id)!;
  rows.push({
    id: s.id, startedAt: s.startedAt, durationMs: s.endedAt == null ? 0 : Math.max(0, s.endedAt - s.startedAt - s.pausedMs),
    exerciseNames: blocks.map((b: any) => ex.get(b.exerciseId).name),
    setCount: vb.reduce((n: number, b: any) => n + countSets(b.sets, { includeWarmups: false }), 0),
    volumeKg: sessionVolumeKg(vb, bw, { includeWarmups: false }),
    prCount: events.filter((e) => e.sessionId === s.id).length,
    hardSets: sm.hardSets, rirAvg: sm.rirAvg,
    headlineExerciseId: sm.headline?.exerciseId ?? null, headlineE1rm: sm.headline?.e1rm ?? null, headlineDeltaPct: sm.headline?.deltaPct ?? null,
  });
}
rows.sort((a, b) => b.startedAt - a.startedAt || (a.id < b.id ? 1 : -1));
const detail: any[] = [];
for (const s of t.sessions.slice(0, 200)) {
  const blocks = blocksOf(t, s.id).map((b: any) => {
    const sets = setsOfBlock(t, b.id);
    const es = sets.filter((x: any) => x.setType !== "warmup").map((x: any) => e1rmOfSet(x));
    const top = sessionE1rm(es);
    return { id: b.id, bestE1rmKg: top == null ? null : roundE1rmDisplay(top),
      prs: events.filter((e) => e.sessionId === s.id && e.exerciseId === b.exerciseId).map((e) => ({ type: e.type, value: e.value, previous: e.previous })) };
  });
  detail.push({ id: s.id, blocks });
}
const cal: Record<string, string[]> = {};
for (const s of t.sessions) (cal[localDateKey(s.startedAt)] ??= []).push(s.id);
writeFileSync(new URL(`./fixtures/history.${tz.replace("/", "_")}.json`, import.meta.url), JSON.stringify({ rows, detail, calendar: cal, evCount: events.length }));
console.log("history", rows.length, detail.length, Object.keys(cal).length, events.length);
