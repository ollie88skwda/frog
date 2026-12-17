import { Pressable, View } from "react-native";
import { radius, useTheme } from "../theme";
import { Glass, glassOn } from "./Glass";
import { Text } from "./Text";

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const { c } = useTheme();
  return (
    <Glass tone="surface" solid={c.hover} accessibilityRole="tablist" style={{ flexDirection: "row", borderRadius: radius.md, padding: 3 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o.value)}
            style={{ flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.md - 3, backgroundColor: on ? c.surface : "transparent" }}>
            <Text variant="label" weight={on ? "semibold" : "medium"} tone={on ? "primary" : "secondary"}>{o.label}</Text>
          </Pressable>
        );
      })}
    </Glass>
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

/** Pill for scrolling segment rows (Progress). Selected = brand-tinted Liquid Glass on iOS 26, solid fern-soft elsewhere. */
export function Pill({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={onPress}
      style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: radius.full, justifyContent: "center", overflow: "hidden", backgroundColor: on && glassOn ? "transparent" : on ? c.accentSelected : c.hover }}>
      {on && glassOn ? <Glass tone="accent" interactive style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} /> : null}
      <Text variant="label" weight={on ? "semibold" : "medium"} tone={on ? "accent" : "primary"} style={on && glassOn ? { color: c.text } : undefined}>{label}</Text>
    </Pressable>
  );
}
