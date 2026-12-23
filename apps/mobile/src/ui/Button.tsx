import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { hit, radius, useTheme } from "../theme";
import { Text } from "./Text";

/** fern = the one main action, ghost = everything else, danger = destroys something (quiet: the solid red is the system confirm). */
export type ButtonKind = "fern" | "ghost" | "danger";

export function Button({ label, onPress, kind = "fern", size = "regular", icon, loading, disabled, full, style, testID, accessibilityLabel }: {
  label: string; onPress?: () => void; kind?: ButtonKind; /** large (52) only for Log and a wizard's Next */ size?: "regular" | "large"; icon?: ReactNode; loading?: boolean; disabled?: boolean; full?: boolean; style?: StyleProp<ViewStyle>; testID?: string; /** spoken name when the label alone is not enough */ accessibilityLabel?: string;
}) {
  const { c } = useTheme();
  const look = {
    fern: { bg: c.accent, fg: c.onAccent, press: c.accentSelected },
    ghost: { bg: c.secondary, fg: c.text, press: c.active },
    danger: { bg: c.dangerSoft, fg: c.danger, press: c.dangerSoft },
  }[kind];
  const off = disabled || loading;
  return (
    <Pressable
      testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off} onPress={onPress}
      style={({ pressed }) => [{
        minHeight: size === "large" ? 52 : 48, minWidth: hit, paddingHorizontal: 16, paddingVertical: 8, borderRadius: radius.md, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8,
        backgroundColor: look.bg, opacity: off ? 0.45 : pressed ? 0.8 : 1, alignSelf: full ? "stretch" : "flex-start",
      }, style]}
    >
      {loading ? <ActivityIndicator color={look.fg} /> : <>{icon ? <View>{icon}</View> : null}<Text variant="bodyStrong" style={{ color: look.fg, flexShrink: 1, textAlign: "center" }}>{label}</Text></>}
    </Pressable>
  );
}
