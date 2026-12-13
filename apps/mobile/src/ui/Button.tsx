import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { hit, radius, useTheme } from "../theme";
import { Text } from "./Text";

export type ButtonKind = "ink" | "fern" | "ghost" | "danger";

export function Button({ label, onPress, kind = "ink", icon, loading, disabled, full, style, testID }: {
  label: string; onPress?: () => void; kind?: ButtonKind; icon?: ReactNode; loading?: boolean; disabled?: boolean; full?: boolean; style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const { c } = useTheme();
  const look = {
    ink: { bg: c.action, fg: c.onAction, press: c.focus },
    fern: { bg: c.accent, fg: c.onAccent, press: c.accentSelected },
    ghost: { bg: "transparent", fg: c.text, press: c.hover },
    danger: { bg: c.danger, fg: c.onDanger, press: c.danger },
  }[kind];
  const off = disabled || loading;
  return (
    <Pressable
      testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off} onPress={onPress}
      style={({ pressed }) => [{
        minHeight: 48, minWidth: hit, paddingHorizontal: 20, borderRadius: radius.md, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8,
        backgroundColor: look.bg, opacity: off ? 0.45 : pressed ? 0.8 : 1, alignSelf: full ? "stretch" : "flex-start",
      }, style]}
    >
      {loading ? <ActivityIndicator color={look.fg} /> : <>{icon ? <View>{icon}</View> : null}<Text variant="bodyStrong" style={{ color: look.fg }}>{label}</Text></>}
    </Pressable>
  );
}
