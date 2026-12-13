import { Pressable, View } from "react-native";
import { radius, useTheme } from "../theme";
import { Text } from "./Text";

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const { c } = useTheme();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", backgroundColor: c.hover, borderRadius: radius.md, padding: 3 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o.value)}
            style={{ flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.md - 3, backgroundColor: on ? c.surface : "transparent" }}>
            <Text variant="label" weight={on ? "semibold" : "medium"} tone={on ? "primary" : "secondary"}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({ label, selected, onPress, icon }: { label: string; selected?: boolean; onPress?: () => void; icon?: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!selected }} accessibilityLabel={label} onPress={onPress}
      style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: radius.full, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: selected ? c.accentSelected : c.hover }}>
      {icon}
      <Text variant="label" tone={selected ? "accent" : "primary"}>{label}</Text>
    </Pressable>
  );
}
