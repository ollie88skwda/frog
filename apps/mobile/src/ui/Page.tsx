"use no memo";
import { type Href, useRouter } from "expo-router";
import type { ComponentRef, ReactNode, Ref } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { gutter, useTheme } from "../theme";
import { Header } from "./Header";

/**
 * The one shell for a pushed screen: Back, title, actions, scrolling body, optional pinned footer for the main button.
 * `fallback` is where Back goes when the screen was opened from a link. Test ids: testID, testID-back, testID-scroll.
 * Without a footer the list itself makes room for the keyboard, which also scrolls the field being typed in into view.
 * Editors: add `useUnsavedGuard(dirty)`.
 */
export function Page({
  title,
  subtitle,
  testID,
  backID,
  fallback,
  onBack,
  right,
  footer,
  scroll = true,
  scrollRef,
  children,
}: {
  title: string;
  subtitle?: string;
  testID: string /** only when it is not testID-back */;
  backID?: string;
  fallback: Href /** replaces the normal Back, e.g. one wizard step back */;
  onBack?: () => void;
  right?: ReactNode;
  footer?: ReactNode;
  scroll?: boolean;
  scrollRef?: Ref<ComponentRef<typeof ScrollView>>;
  children?: ReactNode;
}) {
  const { c } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const router = useRouter();
  return (
    <KeyboardAvoidingView
      enabled={!scroll || !!footer}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: c.bg }}
      testID={testID}
    >
      <Header
        title={title}
        subtitle={subtitle}
        backID={backID ?? `${testID}-back`}
        right={right}
        onBack={() =>
          onBack
            ? onBack()
            : router.canGoBack()
              ? router.back()
              : router.replace(fallback)
        }
      />
      {scroll ? (
        <ScrollView
          ref={scrollRef}
          testID={`${testID}-scroll`}
          style={{ flex: 1 }}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets={!footer}
          contentContainerStyle={{
            paddingHorizontal: gutter,
            paddingTop: 8,
            paddingBottom: 40,
            gap: 16,
          }}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{children}</View>
      )}
      {footer ? (
        <View
          style={{
            paddingHorizontal: gutter,
            paddingTop: 8,
            paddingBottom: bottom + 8,
          }}
        >
          {footer}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}
