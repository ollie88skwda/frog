"use no memo";
import { useRouter } from "expo-router";
import { CaretLeft } from "phosphor-react-native";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../theme";
import { IconButton, Text } from "../../ui";

/** Pushed-screen shell: fixed header with back button, scrolling body. */
export function Page({ title, testID, right, children, footer, scroll = true, onBack }: {
  title: string; onBack?: () => void; testID: string; right?: ReactNode; children: ReactNode; footer?: ReactNode; scroll?: boolean;
}) {
  const { c } = useTheme();
  const { top, bottom } = useSafeAreaInsets();
  const router = useRouter();
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: c.bg }} testID={testID}>
      <View style={{ paddingTop: top + 4, paddingHorizontal: 8, flexDirection: "row", alignItems: "center", gap: 4, minHeight: 56 + top }}>
        <IconButton icon={CaretLeft} label="Back" onPress={() => (onBack ? onBack() : router.canGoBack() ? router.back() : router.replace("/plan"))} testID={`${testID}-back`} />
        <Text variant="heading" accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }}>{title}</Text>
        {right}
      </View>
      {scroll ? (
        <ScrollView testID={`${testID}-scroll`} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 32, gap: 16 }}>{children}</ScrollView>
      ) : <View style={{ flex: 1 }}>{children}</View>}
      {footer ? <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: bottom + 8 }}>{footer}</View> : null}
    </KeyboardAvoidingView>
  );
}
