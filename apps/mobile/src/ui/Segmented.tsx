import { Pressable, View } from "react-native";
import { edge, radius, useTheme } from "../theme";
import { Glass, glassOn } from "./Glass";
import { Text } from "./Text";

/** Web tab chips: separate squares, Fern when selected. */
export function Segmented<T extends string>({ options, value, onChange, prefix }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; prefix?: string }) {
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {options.map((o) => <Pill key={o.value} testID={prefix ? `${prefix}-${o.value}` : undefined} label={o.label} on={o.value === value} onPress={() => onChange(o.value)} />)}
    </View>
  );
}

/** Liquid Glass backdrop for a chip on iOS 26; the chip's own solid fill elsewhere. */
function ChipGlass() {
  return glassOn ? <Glass tone="soft" interactive style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: radius.sm }} /> : null;
}

export function Chip({ label, selected, onPress, icon }: { label: string; selected?: boolean; onPress?: () => void; icon?: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!selected }} accessibilityLabel={label} onPress={onPress}
      style={{ minHeight: 44, minWidth: 44, paddingHorizontal: 16, borderRadius: radius.sm, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderWidth: edge, borderColor: selected ? c.accentText : c.border, backgroundColor: selected ? (glassOn ? "transparent" : c.accentSoft) : c.secondary }}>
      {selected ? <ChipGlass /> : null}
      {icon}
      <Text variant="label" tone={selected ? "accent" : "primary"}>{label}</Text>
    </Pressable>
  );
}

/** One tab chip in a segment row (Plan, Progress, You). */
export function Pill({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={onPress}
      style={{ minHeight: 44, minWidth: 52, paddingHorizontal: 16, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", borderWidth: edge, borderColor: on ? c.accentText : c.border, backgroundColor: on ? (glassOn ? "transparent" : c.accentSoft) : c.secondary }}>
      {on ? <ChipGlass /> : null}
      <Text variant="label" tone={on ? "accent" : "primary"}>{label}</Text>
    </Pressable>
  );
}
