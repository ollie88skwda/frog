"use no memo";
import type { ReactNode } from "react";
import { View } from "react-native";
import { edge, radius, useTheme } from "../../theme";
import { Text } from "../../ui";

export { SegBar } from "../plan/SegBar";

/** Surface card (accepts testID, unlike plan/parts Block). */
export function Block({ children, style, testID }: { children: ReactNode; style?: import("react-native").StyleProp<import("react-native").ViewStyle>; testID?: string }) {
  const { c } = useTheme();
  return <View testID={testID} style={[{ backgroundColor: c.surface, borderRadius: radius.lg, padding: 16, gap: 12, borderWidth: edge, borderColor: c.border }, style]}>{children}</View>;
}

/** Settings group header (Training / Coach / Data / Account). */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 12 }}>
      <Text variant="heading" accessibilityRole="header" style={{ marginTop: 8 }}>{title}</Text>
      {children}
    </View>
  );
}

/** Titled card with optional hint. */
export function Section({ title, hint, children, testID }: { title?: string; hint?: string; children: ReactNode; testID?: string }) {
  return (
    <Block style={{ gap: 12 }}>
      {title || hint || testID ? <View testID={testID} style={{ gap: 4 }}>
        {title ? <Text variant="bodyStrong" accessibilityRole="header">{title}</Text> : null}
        {hint ? <Text variant="label" weight="regular" tone="secondary">{hint}</Text> : null}
      </View> : null}
      {children}
    </Block>
  );
}

/** Label (+ hint) above a control. */
export function Field({ label, hint, note, children }: { label: string; hint?: string; note?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text variant="label" weight="semibold">{label}</Text>
      {hint ? <Text variant="caption" tone="secondary">{hint}</Text> : null}
      {children}
      {note ? <Text variant="caption" tone="attn">{note}</Text> : null}
    </View>
  );
}
