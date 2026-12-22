import { Pressable, View } from "react-native";
import { radius, useTheme } from "../theme";
import { Text } from "./Text";

/** Web tab chips: separate squares, Fern when selected. */
export function Segmented<T extends string>({ options, value, onChange, prefix }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; prefix?: string }) {
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {options.map((o) => <Pill key={o.value} testID={prefix ? `${prefix}-${o.value}` : undefined} label={o.label} on={o.value === value} onPress={() => onChange(o.value)} />)}
    </View>
  );
}

export function Chip({ label, selected, onPress, icon }: { label: string; selected?: boolean; onPress?: () => void; icon?: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!selected }} accessibilityLabel={label} onPress={onPress}
      style={{ minHeight: 44, minWidth: 44, paddingHorizontal: 14, borderRadius: radius.sm, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: selected ? c.accentSoft : c.secondary }}>
      {icon}
      <Text variant="label" tone={selected ? "accent" : "primary"}>{label}</Text>
    </Pressable>
  );
}

/** One tab chip in a segment row (Plan, Progress). */
export function Pill({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={onPress}
      style={{ minHeight: 44, minWidth: 52, paddingHorizontal: 14, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.accentSoft : c.secondary }}>
      <Text variant="label" tone={on ? "accent" : "primary"}>{label}</Text>
    </Pressable>
  );
}
