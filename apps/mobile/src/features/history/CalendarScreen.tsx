import { CaretLeft, CaretRight, Flame, Plus } from "phosphor-react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState, useEffect } from "react";
import { Pressable, View } from "react-native";
import { useCall, useEngine, type EngineError } from "../../engine";
import { radius, useTheme } from "../../theme";
import { Button, Card, IconButton, Row, Segmented, Sheet, Text, Page } from "../../ui";
import { BarChart } from "../charts/BarChart";
import { count, fmtDate, fmtTime, localDateKey, monthKey, noonOf } from "./format";
import { canLogOn, monthParam, retroStart, rowTarget } from "./logic";
import { AFTER_SHEET_MS, openHistory, openSession } from "./nav";
import { useStartWorkout } from "../session/start";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"]; // FIRST_WEEKDAY = 0 (Sunday)
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const monthName = (y: number, m0: number) => new Date(y, m0, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });

export function CalendarScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const call = useCall();
  const startWorkout = useStartWorkout();
  const { month } = useLocalSearchParams<{ month?: string }>();
  const [ym, setYm] = useState(() => monthParam(month, Date.now()));
  const [view, setView] = useState<"month" | "year">("month");
  useEffect(() => { if (month) { setYm(monthParam(month, Date.now())); setView("month"); } }, [month]);
  const [day, setDay] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data: cal } = useEngine("history.calendar", { month: monthKey(ym.y, ym.m) });
  const { data: today } = useEngine("today.get", {});
  const todayKey = localDateKey(Date.now());
  const { data: stats } = useEngine("stats.get", { weekOffset: 0 });
  const { data: recent } = useEngine("history.page", { limit: 30 });
  const inDays = (from: number, to: number) => (recent?.rows ?? []).filter((r) => r.startedAt > Date.now() - from * 86_400_000 && r.startedAt <= Date.now() - to * 86_400_000).length;
  const perWeek = stats?.consistency.length ? Math.round((stats.consistency.reduce((a, w) => a + w.sessions, 0) / stats.consistency.length) * 10) / 10 : 0;

  const byDay = useMemo(() => new Map((cal?.days ?? []).map((d) => [d.date, d])), [cal]);
  const cells = useMemo(() => {
    const lead = new Date(ym.y, ym.m, 1).getDay();
    const n = new Date(ym.y, ym.m + 1, 0).getDate();
    return [...Array(lead).fill(null), ...Array.from({ length: n }, (_, i) => `${monthKey(ym.y, ym.m)}-${String(i + 1).padStart(2, "0")}`)] as (string | null)[];
  }, [ym]);
  const step = (d: number) => view === "year" ? setYm(({ y, m }) => ({ y: y + d, m })) : setYm(({ y, m }) => { const t = new Date(y, m + d, 1); return { y: t.getFullYear(), m: t.getMonth() }; });

  const closeDay = () => setDay(null);
  function retroLog(key: string) {
    closeDay();
    // after the day sheet has closed: iOS cannot present the workout while a sheet is still closing
    setTimeout(() => {
      try { startWorkout(() => call("session.start", { startedAt: retroStart(key, Date.now()) })); }
      catch (e) { setError((e as EngineError).message ?? "Could not start a workout."); }
    }, AFTER_SHEET_MS);
  }

  const weeks = today?.streakWeeks ?? 0;
  const daySessions = day ? (byDay.get(day)?.sessionIds ?? []) : [];

  return (
    <Page fallback="/you" testID="screen-calendar" title="Calendar">
      {error ? <Text tone="danger" accessibilityRole="alert">{error}</Text> : null}
      <View testID="cal-zoom">
        <Segmented prefix="cal-view" value={view} onChange={setView} options={[{ value: "month", label: "Month" }, { value: "year", label: "Year" }]} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <IconButton testID="cal-prev" icon={CaretLeft} label={view === "year" ? "Previous year" : "Previous month"} onPress={() => step(-1)} />
        <Text variant="bodyStrong" testID="cal-title" style={{ flexShrink: 1, textAlign: "center" }}>{view === "month" ? monthName(ym.y, ym.m) : String(ym.y)}</Text>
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

      <View testID="streak-card" style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Flame size={28} color={c.accentText} weight="fill" />
        <View style={{ flex: 1 }}>
          {today?.lastSession ? <Text variant="bodyStrong" testID="streak-weeks">{weeks} {weeks === 1 ? "week" : "weeks"} in a row</Text> : null}
          <Text variant="label" tone="secondary">{today?.lastSession ? `Last workout ${fmtDate(today.lastSession.startedAt)}` : "No workouts yet"}</Text>
        </View>
      </View>

      {stats?.consistency.some((w) => w.sessions > 0) ? (
        <Card style={{ gap: 12 }}>
          <Text variant="bodyStrong" accessibilityRole="header">Workouts per week</Text>
          <Text variant="label" tone="secondary" testID="workouts-7d">{`${count(inDays(7, 0), "workout")} in the last 7 days, ${inDays(14, 7)} the 7 days before · ${perWeek} a week over ${stats.consistency.length} weeks`}</Text>
          <BarChart testID="calendar-weeks" label="Workouts per week" bars={stats.consistency.map((w) => ({ key: String(w.weekStart), v: w.sessions, label: `Week of ${fmtDate(w.weekStart)}` }))} format={(v) => count(v, "workout")} height={100} />
        </Card>
      ) : null}

      <Sheet visible={day != null} onClose={closeDay} title={day ? fmtDate(noonOf(day)) : undefined}
        footer={day && canLogOn(day, Date.now()) ? <Button testID="cal-log-workout" full kind="fern" icon={<Plus size={20} color={c.onAccent} />} label={daySessions.length > 0 ? "Log another workout" : "Log a workout"} onPress={() => retroLog(day)} /> : undefined}>
        {day && !canLogOn(day, Date.now()) ? <Text tone="secondary" testID="cal-future">That day has not happened yet.</Text> : daySessions.length === 0 ? <Text tone="secondary">No workouts logged this day.</Text> : (
          <View>
            {daySessions.map((id) => <SessionRow key={id} id={id} onPress={(open) => {
              closeDay();
              if (open) setTimeout(() => openSession(router, id), AFTER_SHEET_MS);
              else openHistory(router, id);
            }} />)}
          </View>
        )}
      </Sheet>
    </Page>
  );
}

function SessionRow({ id, onPress }: { id: string; onPress: (open: boolean) => void }) {
  const { c } = useTheme();
  const { data } = useEngine("history.detail", { sessionId: id });
  const open = !!data && rowTarget(data.session) === "session";
  return <Row title={data?.session.title ?? "Workout"} sub={data ? `${fmtTime(data.session.startedAt)} · ${open ? "In progress · Continue" : "Done"}` : ""} onPress={() => onPress(open)} right={<CaretRight size={20} color={c.text2} />} />;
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
              style={{ flexGrow: 1, width: "30%", minHeight: 88, padding: 12, borderRadius: radius.lg, backgroundColor: count > 0 ? c.accentSoft : c.subtle, gap: 4 }}>
              <Text variant="label" tone="secondary">{new Date(year, i, 1).toLocaleDateString("en-US", { month: "short" })}</Text>
              <Text variant="num" tone={count > 0 ? "accent" : "secondary"}>{count}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
