import { useRouter } from "expo-router";
import { CaretDown, Play, Plus } from "phosphor-react-native";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { useCall, useEngine, useSyncStatus, type EngineError, type Json } from "../../engine";
import { TAB_BAR_CLEAR, radius, useTheme } from "../../theme";
import { Button, Card, EmptyState, Header, NavGroup, ListName, NavItem, SectionHeader, Skeleton, Text, TitleName } from "../../ui";
import { daysAgo, fmtDate, fmtLongDate, fmtTime, fmtWeight } from "../history/format";
import { openSession } from "../history/nav";
import { MuscleMeter } from "./MuscleMeter";
import { Readiness, type ReadinessValues } from "./Readiness";
import { SyncStatusCard } from "./SyncStatusCard";
import { ReportPromo } from "./Extras";
import { ImportLink } from "../history/ImportLink";

const errText = (e: unknown) => (e as EngineError | undefined)?.message ?? "Something went wrong. Try again.";

export function TodayScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const big = useWindowDimensions().fontScale > 1.3;
  const call = useCall();
  const { data: t } = useEngine("today.get", {});
  const sync = useSyncStatus();
  const [picked, setPicked] = useState<string | null>(null);
  const [showLifts, setShowLifts] = useState(false);
  const [values, setValues] = useState<ReadinessValues>({});
  const [busy, setBusy] = useState<"routine" | "empty" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selected = useMemo(() => {
    if (!t) return null;
    return t.routines.find((r) => r.id === (picked ?? t.suggestion?.routineId)) ?? null;
  }, [t, picked]);
  const rows = t?.suggestion && selected && selected.id === t.suggestion.routineId ? t.suggestion.rows : [];
  // "last done 3 weeks ago" already says he has been away, so the gap shows only on a routine he has never done.
  const gap = selected?.lastPerformedAt == null ? t?.suggestion?.restartGapDays ?? null : null;
  const others = t?.routines.filter((r) => r.id !== selected?.id) ?? [];
  const snapshotting = sync != null && (sync.state === "snapshot" || !sync.snapshot.done);

  function start(kind: "routine" | "empty") {
    if (busy) return;
    setBusy(kind); setError(null);
    const conditionValues = Object.keys(values).length ? (values as Record<string, Json>) : undefined;
    try {
      const s = kind === "routine" && selected ? call("session.startFromRoutine", { routineId: selected.id, conditionValues }) : call("session.start", { conditionValues });
      openSession(router, s.id);
    } catch (e) { setError(errText(e)); }
    setBusy(null);
  }

  const body = !t ? (
    <View style={{ gap: 12 }}><Skeleton height={120} /><Skeleton height={200} /></View>
  ) : (
    <>
      {t.activeSession ? (
        <Card style={{ gap: 4 }}>
          <Text variant="label" tone="secondary">Workout in progress</Text>
          <TitleName from="title" lines={5}>{t.activeSession.title ?? "Workout"}</TitleName>
          <Text tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>started {fmtTime(t.activeSession.startedAt)} · {t.activeSession.setCount} set{t.activeSession.setCount === 1 ? "" : "s"} · {t.activeSession.blockCount} lift{t.activeSession.blockCount === 1 ? "" : "s"}</Text>
          <Button testID="today-resume" full label="Continue workout" kind="fern" icon={<Play size={20} color={c.onAccent} weight="fill" />} onPress={() => openSession(router, t.activeSession!.id)} style={{ marginTop: 12 }} />
        </Card>
      ) : t.routines.length === 0 ? (
        snapshotting && t.sessionCount === 0 ? <Skeleton height={140} /> : (
          <Card style={{ gap: 8 }}>
            <Text variant="title">Pick how you train</Text>
            <Text tone="secondary">Answer a few questions and Frog plans your week.</Text>
            <Button testID="today-build" full label="Build my program" kind="fern" icon={<Plus size={20} color={c.onAccent} />} onPress={() => router.push("/plan")} style={{ marginTop: 8 }} />
            <Button testID="today-start-empty" full label={busy === "empty" ? "Starting…" : "Start empty workout"} kind="ghost" onPress={() => start("empty")} />
          </Card>
        )
      ) : (
        <>
          <Card padded={false}>
            <View style={{ backgroundColor: c.accentSoft, paddingHorizontal: 16, paddingVertical: 8 }}>
              <Text variant="label" tone="accent">{selected?.id === t.suggestion?.routineId ? (t.suggestion?.reason === "next in your program" ? "Next in your program" : "Next workout") : "Your pick"}</Text>
            </View>
            <View style={{ padding: 16, gap: 4 }}>
              <TitleName testID="today-plan-name" lines={5}>{selected?.name ?? "Workout"}</TitleName>
              <Text tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>
                {selected && selected.id === t.suggestion?.routineId ? `About ${t.suggestion.estMinutes} min · ` : ""}{selected?.exerciseCount ?? 0} lift{selected?.exerciseCount === 1 ? "" : "s"} · {selected?.lastPerformedAt == null ? "new to you" : `last done ${daysAgo(selected.lastPerformedAt, t.now)}`}
              </Text>
              {gap != null ? <Text testID="restart-banner" tone="secondary">{gap} days since your last workout.</Text> : null}
              {rows.length > 0 ? (
                <Pressable testID="today-lifts-toggle" accessibilityRole="button" accessibilityState={{ expanded: showLifts }} accessibilityLabel={showLifts ? "Hide lifts" : "See lifts"} onPress={() => setShowLifts((v) => !v)}
                  style={{ minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, borderRadius: radius.md, backgroundColor: c.secondary, marginTop: 8 }}>
                  <Text variant="label">{showLifts ? "Hide lifts" : "See lifts"}</Text>
                  <CaretDown size={20} color={c.text2} style={{ transform: [{ rotate: showLifts ? "180deg" : "0deg" }] }} />
                </Pressable>
              ) : null}
              {showLifts ? rows.map((p) => (
                <View key={p.exerciseId} testID="prescription-row" style={{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <ListName variant="body" style={{ flex: 1 }}>{p.exerciseName}</ListName>
                  <Text tone="secondary" style={{ fontVariant: ["tabular-nums"], textAlign: "right", maxWidth: "45%" }}>{p.loadKg != null ? `${fmtWeight(p.loadKg, t.units.weight)} ` : ""}{p.sets ?? "–"}{p.reps ? ` × ${p.reps}` : " sets"}</Text>
                </View>
              )) : null}
              <Button testID="today-start-routine-0" full kind="fern" accessibilityLabel={`Start ${selected?.name ?? "workout"}`} disabled={!selected || busy != null} label={busy === "routine" ? "Starting…" : "Start"} icon={<Play size={20} color={c.onAccent} weight="fill" />} onPress={() => start("routine")} style={{ marginTop: 12 }} />
              {error ? <Text variant="label" tone="danger" accessibilityRole="alert">{error}</Text> : null}
            </View>
            {others.length ? <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 8 }}>
              <Text variant="label" tone="secondary">Or choose another</Text>
              {/* Large text: full-width rows, so no word is split. */}
              <ScrollView horizontal={!big} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} style={{ marginHorizontal: -16 }}>
                {(big ? others.slice(0, 4) : others).map((r, i) => {
                  return (
                    <View key={r.id} testID={`today-pick-${i}`}>
                      <Pressable accessibilityRole="button" accessibilityLabel={`Choose ${r.name}`} onPress={() => setPicked(r.id)}
                        style={{ width: big ? undefined : 160, flex: big ? undefined : 1, minHeight: 64, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.sm, justifyContent: "center", backgroundColor: c.secondary }}>
                        <ListName variant="label" numberOfLines={6} wordWidth={big ? undefined : 136}>{r.name}</ListName>
                        <Text variant="caption" tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>{r.lastPerformedAt == null ? "new to you" : daysAgo(r.lastPerformedAt, t.now)}</Text>
                      </Pressable>
                    </View>
                  );
                })}
              </ScrollView>
              {big && others.length > 4 ? <Button testID="today-all-routines" full kind="ghost" label="All routines" onPress={() => router.push("/plan")} /> : null}
            </View> : null}
          </Card>
          <Readiness defs={t.readiness} values={values} onChange={setValues} />
          <Button testID="today-start-empty" full kind="ghost" label={busy === "empty" ? "Starting…" : "Start empty workout"} icon={<Plus size={20} color={c.text} />} disabled={busy != null} onPress={() => start("empty")} />
        </>
      )}
      {t.activeSession && error ? <Text variant="label" tone="danger">{error}</Text> : null}

      <ReportPromo now={t.now} />

      {t.weekMuscles.length > 0 ? (
        <Card style={{ gap: 0 }}>
          <SectionHeader first title="This week" action={<Pressable testID="today-all-muscles" accessibilityRole="button" accessibilityLabel="All muscles" onPress={() => router.push({ pathname: "/insights/[s]", params: { s: "volume" } })} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 12, borderRadius: radius.sm, backgroundColor: c.secondary }}><Text variant="label">All muscles</Text></Pressable>} />
          {t.weekMuscles.slice(0, 3).map((m) => <MuscleMeter key={m.muscle} label={m.label} sets={m.sets} />)}
        </Card>
      ) : null}
      {t.sessionCount > 0 ? (
        <NavGroup>
          {t.lastSession ? <NavItem testID="today-last-session" title={t.lastSession.title ?? "Workout"} sub="Last workout" value={fmtDate(t.lastSession.startedAt)} onPress={() => router.push({ pathname: "/history/[id]", params: { id: t.lastSession!.id } })} /> : null}
          <NavItem testID="today-history" title="History" value={String(t.sessionCount)} onPress={() => router.push("/history")} />
        </NavGroup>
      ) : null}
      {t.sessionCount === 0 && !snapshotting ? <EmptyState title="No workouts yet" body="Start one above and it will show up here." /> : null}
      {t.sessionCount === 0 ? <ImportLink /> : null}
    </>
  );

  return (
    <View testID="screen-today" style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title="Today" subtitle={fmtLongDate(t?.now ?? Date.now())} />
      <ScrollView testID="screen-today-scroll" style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 8, paddingHorizontal: 20, paddingBottom: 32 + TAB_BAR_CLEAR, gap: 16 }}>
        <SyncStatusCard status={sync} />
        {body}
      </ScrollView>
    </View>
  );
}
