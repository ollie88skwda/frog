"use no memo";
import { Pressable, View } from "react-native";
import { radius, useTheme } from "../../theme";
import { Glass, Text } from "../../ui";

/** Segmented control with per-segment testIDs (`${prefix}-${value}`). Same look as ui/Segmented. */
export function SegBar<T extends string>({ options, value, onChange, prefix }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; prefix: string }) {
  const { c } = useTheme();
  return (
    <Glass tone="surface" solid={c.hover} accessibilityRole="tablist" style={{ flexDirection: "row", borderRadius: radius.md, padding: 3 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} testID={`${prefix}-${o.value}`} accessibilityRole="tab" accessibilityLabel={o.label} accessibilityState={{ selected: on }} onPress={() => onChange(o.value)}
            style={{ flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.md - 3, backgroundColor: on ? c.surface : "transparent" }}>
            <Text variant="label" weight={on ? "semibold" : "medium"} tone={on ? "primary" : "secondary"}>{o.label}</Text>
          </Pressable>
        );
      })}
    </Glass>
  );
}
