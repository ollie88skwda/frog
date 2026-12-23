import { Check } from "phosphor-react-native";
import { useContext } from "react";
import { Pressable, View } from "react-native";
import { edge, useTheme } from "../theme";
import { InGroup } from "./NavList";
import { Text } from "./Text";

/** On/off. On: Fern with a check. Off: hollow with a small knob. So it reads without telling colours apart. */
export function Switch2({
  label,
  value,
  onChange,
  testID,
  sub,
  first,
}: {
  /** first in its card: no line above. Not needed inside a NavGroup. */ first?: boolean;
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  testID?: string;
  sub?: string;
}) {
  const { c } = useTheme();
  const grouped = useContext(InGroup);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={sub}
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      style={[
        { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12 },
        grouped
          ? { paddingHorizontal: 16, paddingVertical: 8 }
          : {
              paddingTop: first ? 0 : 12,
              borderTopWidth: first ? 0 : edge,
              borderColor: c.border,
            },
      ]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong">{label}</Text>
        {sub ? (
          <Text variant="label" weight="regular" tone="secondary">
            {sub}
          </Text>
        ) : null}
      </View>
      <View
        style={{
          width: 52,
          height: 32,
          borderRadius: 16,
          borderWidth: 2,
          paddingHorizontal: value ? 2 : 6,
          justifyContent: "center",
          borderColor: value ? c.accent : c.field,
          backgroundColor: value ? c.accent : c.surface,
          alignItems: value ? "flex-end" : "flex-start",
        }}
      >
        {value ? (
          <View
            style={{
              width: 24,
              height: 24,
              borderRadius: 12,
              backgroundColor: c.onAccent,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Check size={16} color={c.accent} weight="bold" />
          </View>
        ) : (
          <View
            style={{
              width: 16,
              height: 16,
              borderRadius: 8,
              backgroundColor: c.field,
            }}
          />
        )}
      </View>
    </Pressable>
  );
}
