import { CaretLeft, CaretRight, Flame, GridFour, Plus } from "phosphor-react-native";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { useCall, useEngine, type EngineError } from "../../engine";
import { radius, useTheme } from "../../theme";
import { Button, Card, IconButton, Row, Sheet, Text } from "../../ui";
import { fmtDate, fmtTime, localDateKey, monthKey, noonOf } from "./format";
import { openHistory, openSession } from "./nav";
import { Page } from "./Page";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"]; // FIRST_WEEKDAY = 0 (Sunday)
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const monthName = (y: number, m0: number) => new Date(y, m0, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });

export function CalendarScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const call = useCall();
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [view, setView] = useState<"month" | "year">("month");
  const [day, setDay] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data: cal } = useEngine("history.calendar", { month: monthKey(ym.y, ym.m) });
  const { data: today } = useEngine("today.get", {});
  const todayKey = localDateKey(Date.now());

  const byDay = useMemo(() => new Map((cal?.days ?? []).map((d) => [d.date, d])), [cal]);
  const cells = useMemo(() => {
    const lead = new Date(ym.y, ym.m, 1).getDay();
    const n = new Date(ym.y, ym.m + 1, 0).getDate();
    return [...Array(lead).fill(null), ...Array.from({ length: n }, (_, i) => `${monthKey(ym.y, ym.m)}-${String(i + 1).padStart(2, "0")}`)] as (string | null)[];
  }, [ym]);
  const step = (d: number) => view === "year" ? setYm(({ y, m }) => ({ y: y + d, m })) : setYm(({ y, m }) => { const t = new Date(y, m + d, 1); return { y: t.getFullYear(), m: t.getMonth() }; });

  function retroLog(key: string) {
    try {
      const s = call("session.start", { startedAt: noonOf(key) });
      setDay(null);
      openSession(router, s.id);
    } catch (e) { setError((e as EngineError).message ?? "Could not start a workout."); }
  }

  const weeks = today?.streakWeeks ?? 0;
  const daySessions = day ? (byDay.get(day)?.sessionIds ?? []) : [];

  return (
    <Page id="screen-calendar" title="Calendar" back>
      {error ? <Text tone="danger" accessibilityRole="alert">{error}</Text> : null}
      <View testID="streak-card"><Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Flame size={28} color={c.accentText} weight="fill" />
        <View style={{ flex: 1 }}>
          {today?.lastSession ? <Text variant="num" testID="streak-weeks">{weeks} {weeks === 1 ? "week" : "weeks"} in a row</Text> : null}
          <Text variant="label" tone="secondary">{today?.lastSession ? `Last workout ${fmtDate(today.lastSession.startedAt)}` : "No workouts yet"}</Text>
        </View>
      </Card></View>

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <IconButton testID="cal-prev" icon={CaretLeft} label={view === "year" ? "Previous year" : "Previous month"} onPress={() => step(-1)} />
        <Pressable testID="cal-zoom" accessibilityRole="button" accessibilityLabel={view === "month" ? "Zoom to year" : "Back to month"} onPress={() => setView((v) => (v === "month" ? "year" : "month"))}
          style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12 }}>
          <GridFour size={20} color={c.text2} />
          <Text variant="bodyStrong" testID="cal-title">{view === "month" ? monthName(ym.y, ym.m) : String(ym.y)}</Text>
        </Pressable>
        <IconButton testID="cal-next" icon={CaretRight} label={view === "year" ? "Next year" : "Next month"} onPress={() => step(1)} />
      </View>

      {view === "month" ? (
        <View>
          <View style={{ flexDirection: "row" }}>
            {WEEKDAYS.map((w, i) => <View key={i} style={{ flex: 1, alignItems: "center", minHeight: 28, justifyContent: "center" }} accessibilityLabel={WEEKDAY_NAMES[i]}><Text variant="label" tone="secondary">{w}</Text></View>)}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {cells.map((key, i) => {
              if (!key) return <View key={`b${i}`} style={{ width: `${100 / 7}%`, height: 52 }} />;
              const d = byDay.get(key);
              const n = d?.sessionIds.length ?? 0;
              const num = Number(key.slice(8));
              const isToday = key === todayKey;
              return (
                <View key={key} style={{ width: `${100 / 7}%`, height: 52, padding: 2 }}>
                  <Pressable testID={`calendar-day-${key}`} accessibilityRole="button"
                    accessibilityLabel={`${fmtDate(noonOf(key))}, ${n === 0 ? "no workouts" : `${n} workout${n === 1 ? "" : "s"}${d?.label ? `, ${d.label}` : ""}`}`}
                    onPress={() => setDay(key)}
                    style={({ pressed }) => ({ flex: 1, alignItems: "center", justifyContent: "center", borderRadius: radius.md, backgroundColor: n > 0 ? c.accent : pressed ? c.hover : "transparent", borderWidth: isToday ? 2 : 0, borderColor: c.focus })}>
                    <Text variant="bodyStrong" style={{ color: n > 0 ? c.onAccent : c.text, fontVariant: ["tabular-nums"] }}>{num}</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      ) : (
        <YearGrid year={ym.y} onPick={(m) => { setYm({ y: ym.y, m }); setView("month"); }} />
      )}

      <Sheet visible={day != null} onClose={() => setDay(null)} title={day ? fmtDate(noonOf(day)) : undefined}>
        {daySessions.length === 0 ? <Text tone="secondary">No workouts logged this day.</Text> : (
          <View>
            {daySessions.map((id) => <SessionRow key={id} id={id} onPress={() => { setDay(null); openHistory(router, id); }} />)}
          </View>
        )}
        <Button testID="cal-log-workout" full kind="fern" icon={<Plus size={20} color={c.onAction} />} label={daySessions.length > 0 ? "Log another workout" : "Log a workout"} onPress={() => day && retroLog(day)} />
      </Sheet>
    </Page>
  );
}

function SessionRow({ id, onPress }: { id: string; onPress: () => void }) {
  const { c } = useTheme();
  const { data } = useEngine("history.detail", { sessionId: id });
  return <Row title={data?.session.title ?? "Workout"} sub={data ? `${fmtTime(data.session.startedAt)} · ${data.session.endedAt != null ? "Done" : "In progress"}` : ""} onPress={onPress} right={<CaretRight size={20} color={c.text2} />} />;
}

function YearGrid({ year, onPick }: { year: number; onPick: (m0: number) => void }) {
  const { c } = useTheme();
  const call = useCall();
  const months = useMemo(() => Array.from({ length: 12 }, (_, m) => { try { return call("history.calendar", { month: monthKey(year, m) }); } catch { return null; } }), [year, call]);
  const total = months.reduce((n, m) => n + (m?.days.reduce((a, d) => a + d.sessionIds.length, 0) ?? 0), 0);
  return (
    <View style={{ gap: 12 }}>
      <Text tone="secondary" testID="cal-year-total">{total} {total === 1 ? "workout" : "workouts"} in {year}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {months.map((m, i) => {
          const count = m?.days.reduce((a, d) => a + d.sessionIds.length, 0) ?? 0;
          return (
            <Pressable key={i} testID={`cal-year-month-${i}`} accessibilityRole="button" accessibilityLabel={`${monthName(year, i)}, ${count} workouts`} onPress={() => onPick(i)}
              style={{ width: "31.5%", minHeight: 88, padding: 12, borderRadius: radius.lg, backgroundColor: count > 0 ? c.accentSoft : c.subtle, gap: 4 }}>
              <Text variant="label" tone="secondary">{new Date(year, i, 1).toLocaleDateString("en-US", { month: "short" })}</Text>
              <Text variant="num" tone={count > 0 ? "accent" : "secondary"}>{count}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
