import { useLocalSearchParams, useRouter } from "expo-router";
import {
  Barbell,
  CalendarBlank,
  CalendarDots,
  CaretRight,
  ChartBar,
  Flask,
  Gauge,
  Lightbulb,
  MagnifyingGlass,
  PersonSimple,
  Ruler,
  Star,
  Trophy,
} from "phosphor-react-native";
import { useEffect, useState } from "react";
import {
  Pressable,
  ScrollView,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useEngine } from "../../engine";
import { fontFamily, radius, TAB_BAR_CLEAR, useTheme } from "../../theme";
import { Card, Header, NavGroup, NavItem, Row, Text } from "../../ui";
import { fmtWeight } from "./format";
import { type Insight, isInsight } from "./insights";
import { groupLifts } from "./lifts";
import { useProgress } from "./sections";

const SHOWN = 3;

/** Progress: is he getting stronger, any one lift by name, his pinned lifts. Everything else is one tap down. */
export function ProgressHome() {
  const { c } = useTheme();
  const router = useRouter();
  const p = useLocalSearchParams<{ s?: string }>();
  const [q, setQ] = useState("");
  const big = useWindowDimensions().fontScale > 1.3;
  const query = q.trim();
  const { data } = useProgress("strength", "12w");
  const units = useEngine("today.get", {}).data?.units;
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
    router.push({ pathname: "/insights/[s]", params: { s } });
  }, [p.s, router]);

  const lifts = data?.lifts ?? [];
  const g = groupLifts(lifts);
  // A lift is on this page once: pinned ones already named under Going up or Stuck keep a star there instead.
  const named = new Set([...g.up.slice(0, SHOWN), ...g.stuck.slice(0, SHOWN)].map((l) => l.exerciseId));
  const stars = new Set(pinned.map((e) => e.id));
  const pins = pinned.filter((e) => !named.has(e.id));
  const by = new Map(lifts.map((l) => [l.exerciseId, l]));
  // Lifts he trains come before the rest of the library.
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
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            minHeight: 48,
            borderRadius: radius.md,
            backgroundColor: c.hover,
            paddingHorizontal: 12,
          }}
        >
          <MagnifyingGlass size={22} color={c.text2} />
          <TextInput
            testID="progress-search"
            accessibilityLabel="Search exercises"
            value={q}
            onChangeText={setQ}
            placeholder="Find an exercise"
            placeholderTextColor={c.text2}
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
            returnKeyType="search"
            selectionColor={c.accentText}
            style={{
              flex: 1,
              minHeight: 48,
              fontSize: 17,
              fontFamily: fontFamily.regular,
              color: c.text,
            }}
          />
        </View>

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
                      Too early to say. A few more workouts of the same lift and
                      it shows up here.
                    </Text>
                  ) : (
                    <>
                      <Pressable
                        testID="progress-segment-strength"
                        accessibilityRole="button"
                        accessibilityLabel={`${g.up.length} going up, ${g.holding.length} holding, ${g.stuck.length} stuck, last 12 weeks. See all lifts.`}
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
                        {g.unsure.length
                          ? `Best guess from the last 12 weeks. Weights are estimated maxes, the most you could probably lift once. ${g.unsure.length} more need${g.unsure.length === 1 ? "s" : ""} a few more workouts.`
                          : "Best guess from the last 12 weeks. Weights are estimated maxes, the most you could probably lift once."}
                      </Text>
                    </>
                  )}
                </Card>
              </View>
            ) : null}

            {pins.length ? (
              <NavGroup title="Pinned" testID="progress-pinned">
                {pins.map((e) => (
                  <NavItem
                    key={e.id}
                    testID={`progress-pin-${e.id}`}
                    icon={Star}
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

            <NavGroup title="Training">
              <NavItem
                testID="progress-all-lifts"
                icon={Barbell}
                title="All lifts"
                value={lifts.length ? String(lifts.length) : undefined}
                onPress={() => open("strength")}
              />
              <NavItem
                testID="progress-segment-volume"
                icon={PersonSimple}
                title="Sets per muscle"
                onPress={() => open("volume")}
              />
              <NavItem
                testID="progress-segment-effort"
                icon={Gauge}
                title="Effort"
                onPress={() => open("effort")}
              />
              <NavItem
                testID="progress-segment-coach"
                icon={Lightbulb}
                title="Coach suggestions"
                onPress={() => open("coach")}
              />
              <NavItem
                testID="progress-records"
                icon={Trophy}
                title="Records"
                onPress={() => router.push("/records")}
              />
            </NavGroup>
            <NavGroup title="Body and habits">
              <NavItem
                testID="progress-segment-body"
                icon={Ruler}
                title="Body weight and size"
                onPress={() => open("body")}
              />
              <NavItem
                testID="progress-segment-lab"
                icon={Flask}
                title="Findings"
                sub="How sleep, food and stress line up with your lifts"
                onPress={() => open("lab")}
              />
            </NavGroup>
            <NavGroup title="Reports">
              <NavItem
                testID="progress-stats"
                icon={ChartBar}
                title="Statistics"
                onPress={() => router.push("/stats")}
              />
              <NavItem
                testID="progress-monthly"
                icon={CalendarBlank}
                title="Monthly report"
                onPress={() => router.push("/reports/monthly")}
              />
              <NavItem
                testID="progress-year"
                icon={CalendarDots}
                title="Year in review"
                onPress={() => router.push("/reports/year")}
              />
            </NavGroup>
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
          right={
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
            >
              {stars.has(l.exerciseId) ? (
                <Star
                  size={16}
                  weight="fill"
                  color={c.accentText}
                />
              ) : null}
              <Text
                variant="label"
                tone="secondary"
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {best(l.exerciseId)}
              </Text>
              <CaretRight size={18} color={c.text2} />
            </View>
          }
          onPress={() => onPress(l.exerciseId)}
        />
      ))}
    </View>
  );
}
