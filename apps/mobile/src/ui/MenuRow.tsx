import { Check, type Icon } from "phosphor-react-native";
import { useContext } from "react";
import { Pressable, View } from "react-native";
import { edge, radius, useTheme } from "../theme";
import { InGroup } from "./NavList";
import { Text } from "./Text";

/** A row that does something (a row that goes somewhere is NavItem). Flat inside a NavGroup; on its own it draws its own edge. */
export function MenuRow({
  label,
  value,
  sub,
  icon: I,
  onPress,
  selected,
  danger,
  disabled,
  testID,
}: {
  label: string;
  value?: string;
  sub?: string;
  icon?: Icon;
  onPress: () => void;
  selected?: boolean;
  danger?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const { c } = useTheme();
  const grouped = useContext(InGroup);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      accessibilityState={{ disabled: !!disabled, selected: !!selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: 56,
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          paddingVertical: 8,
          paddingHorizontal: 16,
          opacity: disabled ? 0.45 : 1,
          backgroundColor: pressed
            ? c.hover
            : selected
              ? c.accentSoft
              : c.surface,
        },
        !grouped && {
          borderRadius: radius.lg,
          borderWidth: edge,
          borderColor: selected ? c.accentText : c.border,
        },
      ]}
    >
      {I ? <I size={22} color={danger ? c.danger : c.text} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="bodyStrong" tone={danger ? "danger" : "primary"}>
          {label}
        </Text>
        {sub ? (
          <Text variant="label" weight="regular" tone="secondary">
            {sub}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text
          variant="label"
          tone="secondary"
          weight="regular"
          numberOfLines={2}
          style={{ maxWidth: "50%", textAlign: "right" }}
        >
          {value}
        </Text>
      ) : null}
      {selected ? <Check size={22} color={c.accentText} weight="bold" /> : null}
    </Pressable>
  );
}
