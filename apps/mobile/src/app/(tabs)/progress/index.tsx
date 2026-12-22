import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useEngine, type ProgressRange } from "../../../engine";
import { InfoNote } from "../../../features/lessons/InfoTip";
import { Body, Coach, Effort, Lab, RANGES, Strength, Tiles, Volume } from "../../../features/progress/sections";
import { useTheme } from "../../../theme";
import { Pill, SectionHeader, Text } from "../../../ui";

const SECTIONS = [["coach", "Coach"], ["volume", "Volume"], ["strength", "Strength"], ["effort", "Effort"], ["body", "Body"], ["lab", "Lab"]] as const;
type Sec = (typeof SECTIONS)[number][0];
/** The web's "About <section>" text (screens/progress.tsx). */
const INFO: Partial<Record<Sec, string[]>> = {
  strength: ["e1RM = Brzycki with RIR, sets of 10 or fewer total reps.", "A change under 10% reads as normal swing.", "Every verdict is a best guess with a confidence percentage that rises as you log more sessions of the lift. Tap a lift for what would raise it."],
  volume: ["Fractional hard sets: direct 1, indirect 0.5. The 10-20 band is a starting range, not a target.", "Tap a muscle for its own confidence number and the lifts behind it."],
  effort: ["RIR is an estimate, about ±1 rep.", "Each lift shows the last set's RIR per session, oldest to newest. \"–\" = not logged."],
  lab: ["Correlation, not causation: each finding compares your top sets on high and low days of a condition.", "n = sessions on high days / low days."],
};

function Pills<T extends string>({ items, value, onChange, tid }: { items: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void; tid: string }) {
  const { c } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }} style={{ marginHorizontal: -20, flexGrow: 0 }}>
      {items.map(([k, label]) => (
        <Pill key={k} testID={`${tid}-${k}`} label={label} on={value === k} onPress={() => onChange(k)} />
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
        <SectionHeader title={SECTIONS.find(([k]) => k === sec)![1]} action={INFO[sec] ? <InfoNote testID="progress-section-info" title={`About ${sec}`} lines={INFO[sec]!} /> : undefined} />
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
