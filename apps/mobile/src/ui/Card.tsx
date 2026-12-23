import type { ReactNode } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { edge, radius, useTheme } from "../theme";
import { Text } from "./Text";

/** Surface with a thin edge. Pressable when onPress is set. */
export function Card({ children, onPress, style, padded = true, label }: { children: ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle>; padded?: boolean; label?: string }) {
  const { c } = useTheme();
  const base: ViewStyle = { backgroundColor: c.surface, borderRadius: radius.lg, padding: padded ? 16 : 0, overflow: "hidden", borderWidth: edge, borderColor: c.border };
  if (onPress) return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [base, { minHeight: 44 }, pressed && { backgroundColor: c.hover }, style]}>{children}</Pressable>;
  return <View style={[base, style]}>{children}</View>;
}

export function SectionHeader({ title, action, first }: { title: string; action?: ReactNode; first?: boolean }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 8, alignItems: "center", justifyContent: "space-between", minHeight: 44, marginTop: first ? 0 : 8 }}>
      <Text variant="label" tone="secondary" accessibilityRole="header">{title}</Text>
      {action}
    </View>
  );
}
