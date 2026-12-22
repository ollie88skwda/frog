"use no memo";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { radius, useTheme } from "../../theme";
import { Text } from "../../ui";

export { Switch2 } from "../plan/parts";
export { SegBar } from "../plan/SegBar";

/** Surface card (accepts testID, unlike plan/parts Block). */
export function Block({ children, style, testID }: { children: ReactNode; style?: import("react-native").StyleProp<import("react-native").ViewStyle>; testID?: string }) {
  const { c } = useTheme();
  return <View testID={testID} style={[{ backgroundColor: c.surface, borderRadius: radius.lg, padding: 16, gap: 12 }, style]}>{children}</View>;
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
export function Section({ title, hint, children, testID }: { title: string; hint?: string; children: ReactNode; testID?: string }) {
  return (
    <Block style={{ gap: 12 }}>
      <View testID={testID} style={{ gap: 2 }}>
        <Text variant="bodyStrong" accessibilityRole="header">{title}</Text>
        {hint ? <Text variant="label" tone="secondary">{hint}</Text> : null}
      </View>
      {children}
    </Block>
  );
}

/** Label (+ hint) above a control. */
export function Field({ label, hint, note, children }: { label: string; hint?: string; note?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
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
      style={({ pressed }) => ({ minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingHorizontal: 14, borderRadius: radius.md, backgroundColor: pressed ? c.active : c.secondary })}>
      <Text variant="bodyStrong" tone={tone === "danger" ? "danger" : "primary"}>{label}</Text>
      {right}
    </Pressable>
  );
}

import { useRouter } from "expo-router";
import { CaretLeft } from "phosphor-react-native";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IconButton } from "../../ui";

/** Pushed-screen shell with back button; falls back to the You tab when there is no history. */
export function SubPage({ title, testID, children, right }: { title: string; testID: string; children: ReactNode; right?: ReactNode }) {
  const { c } = useTheme();
  const { top } = useSafeAreaInsets();
  const router = useRouter();
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: c.bg }} testID={testID}>
      <View style={{ paddingTop: top + 4, paddingHorizontal: 8, flexDirection: "row", alignItems: "center", gap: 4, minHeight: 56 + top }}>
        <IconButton icon={CaretLeft} label="Back" testID={`${testID}-back`} onPress={() => (router.canGoBack() ? router.back() : router.replace("/you" as never))} />
        <Text variant="heading" accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }}>{title}</Text>
        {right}
      </View>
      <ScrollView testID={`${testID}-scroll`} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 48, gap: 16 }}>{children}</ScrollView>
    </KeyboardAvoidingView>
  );
}
