import { useRouter } from "expo-router";
import { CaretLeft } from "phosphor-react-native";
import type { ReactNode } from "react";
import { ScrollView, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../theme";
import { IconButton, Text } from "../../ui";

/** Scrolling page with a large title, optional back button and right slot; exposes screen-<name> + screen-<name>-scroll ids. */
export function Page({ id, title, back, right, children, contentStyle, subtitle, footer }: {
  id: string; title: string; subtitle?: string; back?: boolean; right?: ReactNode; children?: ReactNode; contentStyle?: StyleProp<ViewStyle>; footer?: ReactNode;
}) {
  const { c } = useTheme();
  const { top } = useSafeAreaInsets();
  const router = useRouter();
  return (
    <View testID={id} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView testID={`${id}-scroll`} style={{ flex: 1 }} contentContainerStyle={[{ paddingTop: top + (back ? 4 : 16), paddingHorizontal: 20, paddingBottom: 32, gap: 16 }, contentStyle]}>
        {back ? <View style={{ marginLeft: -12 }}><IconButton testID={`${id}-back`} icon={CaretLeft} label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} /></View> : null}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="title" accessibilityRole="header" numberOfLines={2}>{title}</Text>
            {subtitle ? <Text variant="label" tone="secondary">{subtitle}</Text> : null}
          </View>
          {right}
        </View>
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}
