"use no memo";
import { count } from "../history/format";
import { type ReactNode, useMemo, useState } from "react";
import { CheckSquare, Square } from "phosphor-react-native";
import { Pressable, View } from "react-native";
import { type ExerciseListItem, type ImportedSession as EngineSession, type ImportResult, useCall } from "../../engine";
import { radius, useTheme } from "../../theme";
import { Button, Card, Page, Segmented, Text, useUnsavedGuard } from "../../ui";
import { draftStats, draftToImportedSessions, type ImportDraft, type ImportDraftSession, setDraftUnit, type WeightUnit } from "./core/draft";
import { isConfidentMatch, matchExerciseName } from "./core/match-exercise";
import { alreadyInHistory } from "./already";
import { setText } from "./set-text";

export type ReviewSummary = { sessions: ImportResult; routines: number };

const norm = (s: string) => s.toLowerCase().trim();
const dateText = (ms: number | null) => (ms == null ? "No date (saved as today)" : new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }));

export function Review({ draft, top, onDraftChange, onBack, onDone }: {
  draft: ImportDraft; top?: ReactNode; onDraftChange: (d: ImportDraft) => void; onBack: () => void; onDone: (s: ReviewSummary) => void;
}) {
  const { c } = useTheme();
  const call = useCall();
  useUnsavedGuard(true); // the edge swipe asks before dropping what was read; header Back only returns to the file step
  const exercises = useMemo<ExerciseListItem[]>(() => { try { return call("exercise.list", {}); } catch { return []; } }, []);
  const [picked, setPicked] = useState<Map<string, boolean>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matched = useMemo(() => {
    const m = new Map<string, string | null>();
    const names = [...draft.sessions.flatMap((s) => s.exercises.map((e) => e.rawName)), ...draft.routines.flatMap((r) => r.exercises.map((e) => e.rawName))];
    for (const n of names) {
      const k = norm(n);
      if (m.has(k)) continue;
      const hit = matchExerciseName(n, exercises);
      m.set(k, hit && hit.tied.length === 1 && isConfidentMatch(hit) ? hit.name : null);
    }
    return m;
  }, [draft.sessions, draft.routines, exercises]);

  // Nothing was read under it, so importing it would only leave an empty workout in History.
  const empty = (s: ImportDraftSession) => !s.exercises.some((e) => e.sets.length > 0);
  const nameFor = (raw: string) => matched.get(norm(raw)) ?? raw.trim();
  // Same workout imported before without a date: left out unless he ticks it. Both workouts may be real.
  // biome-ignore lint/correctness/useExhaustiveDependencies: nameFor only reads `matched`; `call` and `empty` never change
  const saved = useMemo(() => {
    const undated = draft.sessions.filter((s) => s.startedAt == null && !empty(s));
    const payload = draftToImportedSessions({ ...draft, sessions: undated.map((s) => ({ ...s, startedAt: 1 })) }, nameFor);
    const hits = alreadyInHistory(payload, (cursor) => call("history.page", { cursor, limit: 200 }), (sessionId) => call("history.detail", { sessionId }));
    return new Map([...hits].map(([i, at]) => [undated[i]!.id, at]));
  }, [draft, matched]);
  const included = (s: ImportDraftSession) => !empty(s) && (picked.get(s.id) ?? !saved.has(s.id));
  const chosen = draft.sessions.filter(included);
  const stats = draftStats({ ...draft, sessions: chosen });
  const names = new Set<string>();
  for (const e of [...chosen.flatMap((s) => s.exercises), ...draft.routines.flatMap((r) => r.exercises)]) names.add(norm(e.rawName));
  let matchedN = 0;
  for (const n of names) if (matched.get(n)) matchedN++;
  const newN = names.size - matchedN;
  const total = chosen.length + draft.routines.length;

  const toggle = (s: ImportDraftSession) => setPicked((p) => new Map(p).set(s.id, !included(s)));

  function confirm() {
    setBusy(true); setError(null);
    try {
      const now = Date.now();
      let n = 0;
      const dated: ImportDraft = { ...draft, sessions: draft.sessions.map((s) => (s.startedAt == null ? { ...s, startedAt: now - 60_000 * n++ } : s)) };
      const payload = draftToImportedSessions(dated, nameFor, included);
      const sessions: EngineSession[] = payload.map((s) => ({
        title: s.title, startedAt: s.startedAt, endedAt: s.endedAt,
        exercises: s.exercises.map((e) => ({
          name: e.name,
          sets: e.sets.map((x) => ({
            weightKg: x.weightKg, reps: x.reps, rir: x.rir, rpe: x.rpe ?? null, note: x.note,
            setType: (x.setType ?? "normal") as "normal" | "warmup" | "failure" | "drop",
            durationSec: x.durationSec ?? null, distanceM: x.distanceM ?? null, side: x.side ?? null,
          })),
        })),
      }));
      const result: ImportResult = sessions.length > 0
        ? call("import.sessions", { sessions })
        : { sessionsImported: 0, sessionsSkipped: 0, exercisesCreated: 0, setsImported: 0 };
      onDone({ sessions: result, routines: 0 });
    } catch (e) {
      setError(`Import failed: ${e instanceof Error ? e.message : "unknown error"}`);
      setBusy(false);
    }
  }

  return (
    <Page fallback="/you" title="Import workouts" testID="screen-import" onBack={() => (busy ? undefined : onBack())}
      footer={<Button full label={busy ? "Importing…" : `Import ${count(chosen.length, "workout")}`} disabled={busy || total === 0 || chosen.length === 0} onPress={confirm} testID="review-confirm" />}>
    {top}
    <View testID="import-review" style={{ gap: 12 }}>
      <Card style={{ gap: 8 }}>
        <Text variant="heading">Review before importing</Text>
        <Text tone="secondary" testID="review-counts">{`${count(stats.sessions, "workout")} · ${count(stats.sets, "set")} · ${matchedN} matched · ${count(newN, "new exercise")}`}</Text>
        <Text variant="label" tone="secondary">Nothing is saved until you tap Import. New exercises are added to your library.</Text>
        {draft.unitDetected ? (
          <Text variant="label" tone="secondary">{`Weights in ${draft.unit} · read from ${draft.source === "text" ? "text" : "file"}`}</Text>
        ) : (
          <View style={{ gap: 8 }}>
            <Text variant="label" tone="secondary">Weights are in (guessed)</Text>
            <Segmented value={draft.unit} onChange={(u: WeightUnit) => onDraftChange(setDraftUnit(draft, u))} options={[{ value: "kg", label: "kg" }, { value: "lb", label: "lb" }]} />
          </View>
        )}
        {draft.notes.map((n) => <Text key={n} variant="label" tone="attn">{n}</Text>)}
      </Card>

      {draft.sessions.map((s) => {
        const on = included(s);
        return (
          <Pressable key={s.id} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: empty(s) }} disabled={empty(s)} accessibilityLabel={`Include ${s.title || dateText(s.startedAt)}`}
            onPress={() => toggle(s)} testID="review-session-include"
            style={{ minHeight: 56, padding: 12, borderRadius: radius.lg, backgroundColor: c.subtle, opacity: on || empty(s) || saved.has(s.id) ? 1 : 0.55, gap: 4 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              {on ? <CheckSquare size={24} color={c.accentText} weight="fill" /> : <Square size={24} color={c.text2} />}
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" numberOfLines={2}>{s.title || dateText(s.startedAt)}</Text>
                {s.title ? <Text variant="label" tone="secondary">{dateText(s.startedAt)}</Text> : null}
              </View>
            </View>
            {s.exercises.map((e) => {
              const m = matched.get(norm(e.rawName));
              return (
                <View key={e.id} style={{ marginTop: 4 }}>
                  <Text variant="label">
                    {`${e.rawName} · `}
                    <Text variant="label" tone={m ? "accent" : "attn"}>{m ? "Matched" : "New"}</Text>
                  </Text>
                  {e.sets.length > 0 ? <Text testID="review-sets" variant="label" weight="regular" tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>{e.sets.map((x) => setText(x, draft.unit).replace(/ /g, "\u00a0")).join("  ·  ")}</Text> : null}
                </View>
              );
            })}
            {saved.has(s.id) ? <Text testID="review-already" variant="label" tone="attn">{`Already in History, saved ${dateText(saved.get(s.id)!)}. Tick it to add it again.`}</Text> : null}
            {empty(s) ? <Text testID="review-no-sets" variant="label" tone="attn">No sets found, so this will not be imported. Put each set on its own line, like 100 kg x 8.</Text> : null}
            {!empty(s) && s.flags.length > 0 ? <Text variant="label" tone="attn">{s.flags.join(" · ")}</Text> : null}
          </Pressable>
        );
      })}

      {draft.routines.length > 0 ? <Text variant="label" tone="attn">{`${draft.routines.length} routine(s) found in the text are not imported on this version.`}</Text> : null}
      {draft.unparsed.length > 0 ? (
        <Card style={{ gap: 4 }}>
          <Text testID="review-unparsed" variant="bodyStrong">{`Couldn't read ${count(draft.unparsed.length, "line")}`}</Text>
          <Text variant="label" tone="attn">{draft.unparsed.length === 1 ? "It will not be imported." : "They will not be imported."}</Text>
          {/* biome-ignore lint/suspicious/noArrayIndexKey: a fixed list, and the same line can be in it twice */}
          {draft.unparsed.map((l, i) => <Text key={i} tone="secondary">{l}</Text>)}
        </Card>
      ) : null}
      {draft.sessions.length === 0 ? <Text tone="secondary">Nothing readable in there. Try the paste box with one workout, or check the file.</Text> : null}
      {error ? <Text testID="review-error" tone="danger" variant="label">{error}</Text> : null}

    </View>
    </Page>
  );
}
