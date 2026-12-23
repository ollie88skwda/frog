"use no memo";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { edge, radius, useTheme } from "../../theme";
import { Text } from "../../ui";

export { Switch2 } from "../plan/parts";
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

/** Full-width secondary action (>=48pt). */
export function LinkButton({ label, onPress, testID, tone = "secondary", right }: { label: string; onPress: () => void; testID?: string; tone?: "secondary" | "danger"; right?: ReactNode }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingHorizontal: 16, borderRadius: radius.md, backgroundColor: pressed ? c.active : c.secondary })}>
      <Text variant="bodyStrong" tone={tone === "danger" ? "danger" : "primary"}>{label}</Text>
      {right}
    </Pressable>
  );
}

import { useRouter } from "expo-router";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { Header } from "../../ui";

/** Pushed-screen shell with back button; falls back to the You tab when there is no history. */
export function SubPage({ title, testID, children, right }: { title: string; testID: string; children: ReactNode; right?: ReactNode }) {
  const { c } = useTheme();
  const router = useRouter();
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: c.bg }} testID={testID}>
      <Header title={title} backID={`${testID}-back`} right={right} onBack={() => (router.canGoBack() ? router.back() : router.replace("/you" as never))} />
      <ScrollView testID={`${testID}-scroll`} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 48, gap: 16 }}>{children}</ScrollView>
    </KeyboardAvoidingView>
  );
}
