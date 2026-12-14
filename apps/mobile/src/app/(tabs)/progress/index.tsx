import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useEngine, type ProgressRange } from "../../../engine";
import { Body, Coach, Effort, Lab, RANGES, Strength, Tiles, Volume } from "../../../features/progress/sections";
import { radius, useTheme } from "../../../theme";
import { SectionHeader, Text } from "../../../ui";

const SECTIONS = [["strength", "Strength"], ["volume", "Volume"], ["effort", "Effort"], ["body", "Body"], ["coach", "Coach"], ["lab", "Lab"]] as const;
type Sec = (typeof SECTIONS)[number][0];

function Pills<T extends string>({ items, value, onChange, tid }: { items: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void; tid: string }) {
  const { c } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }} style={{ marginHorizontal: -20, flexGrow: 0 }}>
      {items.map(([k, label]) => (
        <Pressable key={k} testID={`${tid}-${k}`} accessibilityRole="tab" accessibilityState={{ selected: value === k }} onPress={() => onChange(k)}
          style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: radius.full, justifyContent: "center", backgroundColor: value === k ? c.accentSelected : c.hover }}>
          <Text variant="label" weight={value === k ? "semibold" : "medium"} tone={value === k ? "accent" : "primary"}>{label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export default function ProgressScreen() {
  const { c } = useTheme();
  const { top } = useSafeAreaInsets();
  const p = useLocalSearchParams<{ s?: string }>();
  const router = useRouter();
  const [range, setRange] = useState<ProgressRange>("12w");
  const sec: Sec = SECTIONS.find(([k]) => k === p.s)?.[0] ?? "strength";
  const set = (s: Sec) => router.setParams({ s });
  const units = useEngine("today.get", {}).data?.units;
  return (
    <ScrollView testID="screen-progress-scroll" style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ paddingTop: top + 16, paddingHorizontal: 20, paddingBottom: 32, gap: 16 }}>
      <View testID="screen-progress" style={{ gap: 16 }}>
        <Text variant="title" accessibilityRole="header">Progress</Text>
        <Pills items={RANGES.map((r) => [r.value, r.label] as const)} value={range} onChange={setRange} tid="progress-range" />
        <Tiles range={range} go={(s) => set(s as Sec)} />
        <Pills items={SECTIONS} value={sec} onChange={set} tid="progress-segment" />
        <SectionHeader title={SECTIONS.find(([k]) => k === sec)![1]} />
        {sec === "strength" && <Strength range={range} />}
        {sec === "volume" && <Volume range={range} />}
        {sec === "effort" && <Effort range={range} />}
        {sec === "body" && units && <Body units={units} />}
        {sec === "coach" && <Coach />}
        {sec === "lab" && <Lab />}
      </View>
    </ScrollView>
  );
}
