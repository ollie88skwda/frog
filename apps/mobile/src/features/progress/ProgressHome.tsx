import { useLocalSearchParams, useRouter } from "expo-router";
import {
  CalendarBlank,
  CaretRight,
  Flask,
  type Icon,
  type IconProps,
  Lightbulb,
  PersonSimple,
  Ruler,
  Star,
  Trophy,
} from "phosphor-react-native";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { useEngine } from "../../engine";
import { radius, TAB_BAR_CLEAR, useTheme } from "../../theme";
import {
  Button,
  Card,
  Header,
  NavGroup,
  NavItem,
  Row,
  SearchField,
  Text,
} from "../../ui";
import { toDisp } from "../measures/defs";
import { fmtNum, fmtWeight } from "./format";
import { type Insight, isInsight } from "./insights";
import { groupLifts } from "./lifts";
import { isDismissing } from "./logic";
import { useProgress } from "./sections";

const SHOWN = 3;
/** Pinned rows: an outline star reads as "not pinned". */
const Pinned = ((p: IconProps) => <Star {...p} weight="fill" />) as Icon;

/** Progress: is he getting stronger, any one exercise by name, his pinned ones. Everything else is one tap down. */
export function ProgressHome() {
  const { c } = useTheme();
  const router = useRouter();
  const p = useLocalSearchParams<{ s?: string }>();
  const [q, setQ] = useState("");
  const big = useWindowDimensions().fontScale > 1.3;
  const query = q.trim();
  const { data } = useProgress("strength", "12w");
  const today = useEngine("today.get", {}).data;
  const units = today?.units;
  const history = useEngine("history.page", { limit: 1 }).data;
  const measures = useEngine("measure.list", {}).data;
  const matches =
    useEngine("exercise.list", { filter: { query, limit: 200 } }).data ?? [];
  const pinned =
    useEngine("exercise.list", { filter: { favoritesOnly: true, limit: 50 } })
      .data ?? [];
  const open = (s: Insight) =>
    router.push({ pathname: "/insights/[s]", params: { s } });
  const lift = (id: string) =>
    router.push({ pathname: "/exercises/[id]", params: { id } });

  // Old links (/progress?s=volume) open that page.
  useEffect(() => {
    if (!isInsight(p.s)) return;
    const s = p.s;
    router.setParams({ s: undefined });
    if (s === "body") router.push("/measures");
    else router.push({ pathname: "/insights/[s]", params: { s } });
  }, [p.s, router]);

  const empty = history != null && history.rows.length === 0;
  const lifts = data?.lifts ?? [];
  const g = groupLifts(lifts);
  // An exercise is on this page once: pinned ones already named under Going up or Stuck keep a star there instead.
  const named = new Set(
    [...g.up.slice(0, SHOWN), ...g.stuck.slice(0, SHOWN)].map(
      (l) => l.exerciseId,
    ),
  );
  const stars = new Set(pinned.map((e) => e.id));
  const pins = pinned.filter((e) => !named.has(e.id));
  const by = new Map(lifts.map((l) => [l.exerciseId, l]));
  // Exercises he trains come before the rest of the library.
  const found = [
    ...matches.filter((e) => by.has(e.id)),
    ...matches.filter((e) => !by.has(e.id)),
  ].slice(0, 20);
  const best = (id: string) => {
    const l = by.get(id);
    return l?.bestE1rmKg != null && units
      ? `${fmtWeight(l.bestE1rmKg, units.weight)} ${units.weight}`
      : undefined;
  };
  const weighed = (measures ?? [])
    .filter((m) => m.deletedAt == null && m.bodyweightKg != null)
    .sort((a, b) => b.measuredOn.localeCompare(a.measuredOn))[0];
  const bodyweight =
    weighed && units
      ? `${fmtNum(toDisp(weighed.bodyweightKg, "weight", units)!)} ${units.weight}`
      : undefined;
  const coach = (today?.coachCards ?? []).filter(
    (x) => !isDismissing(x.id),
  ).length;
  const body = (
    <NavItem
      testID="progress-segment-body"
      icon={Ruler}
      title="Body weight"
      value={bodyweight}
      onPress={() => router.push("/measures")}
    />
  );

  return (
    <View testID="screen-progress" style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title="Progress" />
      <ScrollView
        testID="screen-progress-scroll"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingTop: 8,
          paddingHorizontal: 20,
          paddingBottom: 32 + TAB_BAR_CLEAR,
          gap: 24,
        }}
      >
        {empty ? (
          <>
            <View testID="progress-empty">
              <Card style={{ gap: 12 }}>
                <Text variant="heading">Nothing to show yet</Text>
                <Text tone="secondary">
                  Log a workout and your progress shows up here.
                </Text>
                <Button
                  testID="progress-empty-start"
                  full
                  label="Start a workout"
                  onPress={() => router.navigate("/")}
                />
              </Card>
            </View>
            <NavGroup>{body}</NavGroup>
          </>
        ) : (
          <>
            <SearchField
              testID="progress-search"
              value={q}
              onChangeText={setQ}
              placeholder="Find an exercise"
            />
            {query ? (
              found.length === 0 ? (
                <Text tone="secondary">
                  No exercise called &ldquo;{query}&rdquo;.
                </Text>
              ) : (
                <NavGroup testID="progress-results">
                  {found.map((e) => (
                    <NavItem
                      key={e.id}
                      testID={`progress-result-${e.id}`}
                      title={e.name}
                      value={best(e.id)}
                      onPress={() => lift(e.id)}
                    />
                  ))}
                </NavGroup>
              )
            ) : (
              <>
                {data ? (
                  <View testID="progress-summary">
                    <Card style={{ gap: 12 }}>
                      <Text variant="heading">Am I getting stronger?</Text>
                      {lifts.length === 0 ? (
                        <Text tone="secondary">
                          Log a weighted exercise twice to see its first read.
                        </Text>
                      ) : g.unsure.length === lifts.length ? (
                        <Text testID="progress-summary-early" tone="secondary">
                          Too early to say. A few more workouts of the same
                          exercise and it shows up here.
                        </Text>
                      ) : (
                        <>
                          <Pressable
                            testID="progress-segment-strength"
                            accessibilityRole="button"
                            accessibilityLabel={`${g.up.length} going up, ${g.holding.length} holding, ${g.stuck.length} stuck, last 12 weeks. See all exercises.`}
                            onPress={() => open("strength")}
                            style={{
                              flexDirection: big ? "column" : "row",
                              gap: 8,
                            }}
                          >
                            {(
                              [
                                [
                                  "Going up",
                                  g.up.length,
                                  c.accentSoft,
                                  c.accentText,
                                ],
                                ["Holding", g.holding.length, c.subtle, c.text],
                                ["Stuck", g.stuck.length, c.attnSoft, c.attn],
                              ] as const
                            ).map(([label, n, bg, fg]) => (
                              <View
                                key={label}
                                style={{
                                  flex: big ? undefined : 1,
                                  padding: 12,
                                  borderRadius: radius.md,
                                  backgroundColor: bg,
                                }}
                              >
                                <Text variant="numLg" style={{ color: fg }}>
                                  {n}
                                </Text>
                                <Text variant="label" style={{ color: fg }}>
                                  {label}
                                </Text>
                              </View>
                            ))}
                          </Pressable>
                          <Names
                            title="Going up"
                            rows={g.up}
                            best={best}
                            stars={stars}
                            onPress={lift}
                          />
                          <Names
                            title="Stuck"
                            rows={g.stuck}
                            best={best}
                            stars={stars}
                            onPress={lift}
                          />
                          <Text variant="caption" tone="secondary">
                            Last 12 weeks · estimated max
                          </Text>
                        </>
                      )}
                      <Button
                        testID="progress-all-lifts"
                        kind="ghost"
                        full
                        label="See all exercises"
                        onPress={() => open("strength")}
                      />
                    </Card>
                  </View>
                ) : null}

                {pins.length ? (
                  <NavGroup title="Pinned" testID="progress-pinned">
                    {pins.map((e) => (
                      <NavItem
                        key={e.id}
                        testID={`progress-pin-${e.id}`}
                        icon={Pinned}
                        title={e.name}
                        value={best(e.id)}
                        onPress={() => lift(e.id)}
                      />
                    ))}
                  </NavGroup>
                ) : pinned.length ? null : (
                  <Text testID="progress-pin-hint" tone="secondary">
                    Tap the star on an exercise to pin it here.
                  </Text>
                )}

                <NavGroup>
                  <NavItem
                    testID="progress-segment-volume"
                    icon={PersonSimple}
                    title="Sets per muscle"
                    onPress={() => open("volume")}
                  />
                  {body}
                  <NavItem
                    testID="progress-records"
                    icon={Trophy}
                    title="Records"
                    onPress={() => router.push("/records")}
                  />
                  <NavItem
                    testID="progress-segment-coach"
                    icon={Lightbulb}
                    title="Coach suggestions"
                    value={coach ? String(coach) : undefined}
                    onPress={() => open("coach")}
                  />
                  <NavItem
                    testID="progress-segment-lab"
                    icon={Flask}
                    title="Findings"
                    sub="Sleep, food and stress"
                    onPress={() => open("lab")}
                  />
                  <NavItem
                    testID="progress-monthly"
                    icon={CalendarBlank}
                    title="Reports"
                    sub="Month and year"
                    onPress={() =>
                      router.push({
                        pathname: "/reports/monthly",
                        params: { month: "latest" },
                      })
                    }
                  />
                </NavGroup>
              </>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Names({
  title,
  rows,
  best,
  stars,
  onPress,
}: {
  title: string;
  rows: { exerciseId: string; name: string }[];
  best: (id: string) => string | undefined;
  stars: Set<string>;
  onPress: (id: string) => void;
}) {
  const { c } = useTheme();
  if (!rows.length) return null;
  return (
    <View>
      <Text variant="label" tone="secondary" weight="semibold">
        {title}
      </Text>
      {rows.slice(0, SHOWN).map((l) => (
        <Row
          key={l.exerciseId}
          dense
          title={l.name}
          onPress={() => onPress(l.exerciseId)}
          right={
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
            >
              {stars.has(l.exerciseId) ? (
                <Star size={16} weight="fill" color={c.text2} />
              ) : null}
              <Text
                variant="bodyStrong"
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {best(l.exerciseId) ?? "–"}
              </Text>
              <CaretRight size={18} color={c.text2} />
            </View>
          }
        />
      ))}
    </View>
  );
}
