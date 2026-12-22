import { useRouter } from "expo-router";
import { CaretDown, CaretRight, CalendarBlank, ClockCounterClockwise, Flame, Play, Plus } from "phosphor-react-native";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCall, useEngine, useSyncStatus, type EngineError, type Json } from "../../engine";
import { TAB_BAR_CLEAR, radius, useTheme } from "../../theme";
import { Button, Card, EmptyState, SectionHeader, Skeleton, Text } from "../../ui";
import { daysAgo, fmtDate, fmtLongDate, fmtTime, fmtWeight } from "../history/format";
import { openSession } from "../history/nav";
import { MuscleMeter } from "./MuscleMeter";
import { Readiness, type ReadinessValues } from "./Readiness";
import { SyncStatusCard } from "./SyncStatusCard";
import { CoachNote, FindingsTeaser, ReportPromo } from "./Extras";
import { ImportLink } from "../history/ImportLink";

const errText = (e: unknown) => (e as EngineError | undefined)?.message ?? "Something went wrong. Try again.";

export function TodayScreen() {
  const { c } = useTheme();
  const { top } = useSafeAreaInsets();
  const router = useRouter();
  const call = useCall();
  const { data: t } = useEngine("today.get", {});
  const sync = useSyncStatus();
  const [picked, setPicked] = useState<string | null>(null);
  const [showLifts, setShowLifts] = useState(false);
  const [values, setValues] = useState<ReadinessValues>({});
  const [skipped, setSkipped] = useState(false);
  const [busy, setBusy] = useState<"routine" | "empty" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selected = useMemo(() => {
    if (!t) return null;
    return t.routines.find((r) => r.id === (picked ?? t.suggestion?.routineId)) ?? null;
  }, [t, picked]);
  const rows = t?.suggestion && selected && selected.id === t.suggestion.routineId ? t.suggestion.rows : [];
  const snapshotting = sync != null && (sync.state === "snapshot" || !sync.snapshot.done);

  function start(kind: "routine" | "empty") {
    if (busy) return;
    setBusy(kind); setError(null);
    const conditionValues = skipped ? undefined : (Object.keys(values).length ? (values as Record<string, Json>) : undefined);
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
          <Text variant="label" tone="secondary">SESSION IN PROGRESS</Text>
          <Text variant="title" numberOfLines={1}>{t.activeSession.title ?? "Workout"}</Text>
          <Text tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>started {fmtTime(t.activeSession.startedAt)} · {t.activeSession.setCount} set{t.activeSession.setCount === 1 ? "" : "s"} · {t.activeSession.blockCount} lift{t.activeSession.blockCount === 1 ? "" : "s"}</Text>
          <Button testID="today-resume" full label="Resume session" kind="fern" icon={<Play size={20} color={c.onAccent} weight="fill" />} onPress={() => openSession(router, t.activeSession!.id)} style={{ marginTop: 12 }} />
        </Card>
      ) : t.routines.length === 0 ? (
        snapshotting && t.sessionCount === 0 ? <Skeleton height={140} /> : (
          <Card style={{ gap: 8 }}>
            <Text variant="title">Pick how you train</Text>
            <Text tone="secondary">Takes a minute.</Text>
            <Button testID="today-build" full label="Build my program" kind="fern" icon={<Plus size={20} color={c.onAccent} />} onPress={() => router.push("/plan")} style={{ marginTop: 8 }} />
            <Button testID="today-start-empty" full label={busy === "empty" ? "Starting…" : "Start empty workout"} kind="ghost" onPress={() => start("empty")} />
          </Card>
        )
      ) : (
        <>
          {t.suggestion?.restartGapDays != null ? (
            <View testID="restart-banner" accessible style={{ backgroundColor: c.attnSoft, borderRadius: radius.md, padding: 16 }}>
              <Text style={{ color: c.attn }}><Text weight="bold" style={{ color: c.attn }}>{t.suggestion.restartGapDays} days</Text> since your last session. Consider restarting near 80-90% of your previous loads and rebuilding.</Text>
            </View>
          ) : null}
          <Readiness defs={t.readiness} values={values} onChange={setValues} skipped={skipped} onSkip={() => setSkipped((s) => !s)} />
          <Card padded={false}>
            <View style={{ backgroundColor: c.accentSoft, paddingHorizontal: 16, paddingVertical: 8 }}>
              <Text variant="caption" weight="semibold" tone="accent" style={{ letterSpacing: 1.3 }}>{selected?.id === t.suggestion?.routineId ? (t.suggestion?.reason ?? "Today's session").toUpperCase() : "YOUR PICK"}</Text>
            </View>
            <View style={{ padding: 16, gap: 4 }}>
              <Text variant="display" numberOfLines={1} testID="today-plan-name">{selected?.name ?? "Workout"}</Text>
              <Text tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>
                {selected && selected.id === t.suggestion?.routineId ? `~${t.suggestion.estMinutes} min · ` : ""}{selected?.exerciseCount ?? 0} lift{selected?.exerciseCount === 1 ? "" : "s"} · {selected?.lastPerformedAt == null ? "never run" : `last ${daysAgo(selected.lastPerformedAt, t.now)}`}
              </Text>
              {rows.length > 0 ? (
                <Pressable testID="today-lifts-toggle" accessibilityRole="button" accessibilityState={{ expanded: showLifts }} accessibilityLabel={showLifts ? "Hide lifts" : "See lifts"} onPress={() => setShowLifts((v) => !v)}
                  style={{ minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: c.subtle, marginTop: 8 }}>
                  <Text variant="label">{showLifts ? "Hide lifts" : "See lifts"}</Text>
                  <CaretDown size={20} color={c.text2} style={{ transform: [{ rotate: showLifts ? "180deg" : "0deg" }] }} />
                </Pressable>
              ) : null}
              {showLifts ? rows.map((p) => (
                <View key={p.exerciseId} testID="prescription-row" style={{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <Text style={{ flex: 1 }} numberOfLines={1}>{p.exerciseName}</Text>
                  <Text tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>{p.loadKg != null ? `${fmtWeight(p.loadKg, t.units.weight)} ` : ""}{p.sets ?? "–"}{p.reps ? ` × ${p.reps}` : " sets"}{p.rir ? ` RIR ${p.rir}` : ""}</Text>
                </View>
              )) : null}
              <Button testID="today-start-routine-0" full kind="fern" disabled={!selected || busy != null} label={busy === "routine" ? "Starting…" : `Start ${selected?.name ?? ""}`} icon={<Play size={20} color={c.onAccent} weight="fill" />} onPress={() => start("routine")} style={{ marginTop: 12 }} />
              {error ? <Text variant="label" tone="danger" accessibilityRole="alert">{error}</Text> : null}
            </View>
            <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 8 }}>
              <Text variant="caption" weight="semibold" tone="secondary" style={{ letterSpacing: 1.3 }}>OR RUN</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} style={{ marginHorizontal: -16 }}>
                {t.routines.map((r, i) => {
                  const on = r.id === selected?.id;
                  return (
                    <View key={r.id} testID={`today-pick-${i}`}>
                      <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={r.name} onPress={() => setPicked(r.id)}
                        style={{ width: 144, minHeight: 52, padding: 8, borderRadius: radius.sm, justifyContent: "center", backgroundColor: on ? c.accentSoft : c.subtle }}>
                        <Text variant="label" numberOfLines={1}>{r.name}</Text>
                        <Text variant="caption" tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>{r.lastPerformedAt == null ? "never run" : daysAgo(r.lastPerformedAt, t.now)}</Text>
                      </Pressable>
                    </View>
                  );
                })}
              </ScrollView>
            </View>
          </Card>
          <Button testID="today-start-empty" full kind="ghost" label={busy === "empty" ? "Starting…" : "Start empty workout"} icon={<Plus size={20} color={c.text} />} disabled={busy != null} onPress={() => start("empty")} />
        </>
      )}
      {t.activeSession && error ? <Text variant="label" tone="danger">{error}</Text> : null}

      {t.coachCards.map((cc) => <CoachNote key={cc.id} card={cc} />)}
      <ReportPromo now={t.now} />

      <Card style={{ gap: 0 }}>
        <SectionHeader title="This week" action={<Pressable testID="today-all-muscles" accessibilityRole="button" accessibilityLabel="All muscles" onPress={() => router.push("/progress")} style={{ minHeight: 44, justifyContent: "center" }}><Text variant="label" tone="accent">All muscles</Text></Pressable>} />
        {t.weekMuscles.length === 0 ? <Text tone="secondary" style={{ paddingBottom: 8 }}>Hard sets per muscle show up here after your first logged session.</Text>
          : t.weekMuscles.map((m) => <MuscleMeter key={m.muscle} label={m.label} sets={m.sets} />)}
      </Card>

      <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }} >
        <Flame size={28} color={c.accentText} weight="fill" />
        <View style={{ flex: 1 }} testID="today-streak" accessible accessibilityLabel={`Streak ${t.streakWeeks} weeks`}>
          <Text variant="num">{t.streakWeeks} {t.streakWeeks === 1 ? "week" : "weeks"}</Text>
          <Text variant="label" tone="secondary">{t.streakWeeks > 0 ? "in a row" : "Log a workout this week to start a streak."}</Text>
        </View>
      </Card>

      {t.lastSession ? (
        <NavRow testID="today-last-session" title={`Last: ${t.lastSession.title ?? "Workout"}`} right={fmtDate(t.lastSession.startedAt)} onPress={() => router.push({ pathname: "/history/[id]", params: { id: t.lastSession!.id } })} />
      ) : null}
      <NavRow testID="today-history" title="History" icon={<ClockCounterClockwise size={24} color={c.text2} />} right={`${t.sessionCount}`} onPress={() => router.push("/history")} />
      <NavRow testID="today-calendar" title="Calendar" icon={<CalendarBlank size={24} color={c.text2} />} onPress={() => router.push("/calendar")} />
      <FindingsTeaser />
      {t.sessionCount === 0 && !snapshotting ? <EmptyState title="No sessions yet." body="Start one above and it will show up here." /> : null}
      {t.sessionCount === 0 ? <ImportLink /> : null}
    </>
  );

  return (
    <View testID="screen-today" style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView testID="screen-today-scroll" style={{ flex: 1 }} contentContainerStyle={{ paddingTop: top + 16, paddingHorizontal: 20, paddingBottom: 32 + TAB_BAR_CLEAR, gap: 16 }}>
        <View>
          <Text variant="title" accessibilityRole="header">Today</Text>
          <Text tone="secondary">{fmtLongDate(t?.now ?? Date.now())}</Text>
        </View>
        <SyncStatusCard status={sync} />
        {body}
      </ScrollView>
    </View>
  );
}

function NavRow({ title, right, icon, onPress, testID }: { title: string; right?: string; icon?: React.ReactNode; onPress: () => void; testID: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={right ? `${title}, ${right}` : title} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, borderRadius: radius.lg, backgroundColor: pressed ? c.hover : c.surface })}>
      {icon}
      <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>{title}</Text>
      {right ? <Text tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>{right}</Text> : null}
      <CaretRight size={20} color={c.text2} />
    </Pressable>
  );
}
