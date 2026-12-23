"use no memo";
import { useRouter } from "expo-router";
import type { ComponentRef, ReactNode, Ref } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../theme";
import { Header } from "../../ui";

/** Pushed-screen shell: shared header with Back, scrolling body, optional fixed footer.
 * Without a footer the list itself makes room for the keyboard, which also scrolls the field being typed in into view. */
export function Page({ title, testID, right, children, footer, scroll = true, onBack, scrollRef }: {
  scrollRef?: Ref<ComponentRef<typeof ScrollView>>;
  title: string; onBack?: () => void; testID: string; right?: ReactNode; children: ReactNode; footer?: ReactNode; scroll?: boolean;
}) {
  const { c } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const router = useRouter();
  return (
    <KeyboardAvoidingView enabled={!scroll || !!footer} behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: c.bg }} testID={testID}>
      <Header title={title} backID={`${testID}-back`} onBack={() => (onBack ? onBack() : router.canGoBack() ? router.back() : router.replace("/plan"))} right={right} />
      {scroll ? (
        <ScrollView ref={scrollRef} keyboardDismissMode="on-drag" testID={`${testID}-scroll`} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={!footer} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 32, gap: 16 }}>{children}</ScrollView>
      ) : <View style={{ flex: 1 }}>{children}</View>}
      {footer ? <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: bottom + 8 }}>{footer}</View> : null}
    </KeyboardAvoidingView>
  );
}
