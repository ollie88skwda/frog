import type { ReactNode } from "react";
import { ScrollView, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { Text } from "./Text";

/** Scrolling screen with large title and safe-area padding. */
export function Screen({ title, children, contentStyle }: { title: string; children?: ReactNode; contentStyle?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const { top } = useSafeAreaInsets();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[{ paddingTop: top + 16, paddingHorizontal: 20, paddingBottom: 32, gap: 16 }, contentStyle]}>
      <Text variant="title" accessibilityRole="header">{title}</Text>
      {children}
    </ScrollView>
  );
}
