import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { ScrollView, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../../theme";
import { Header } from "../../ui";

/** Scrolling page under the shared header; exposes screen-<name> + screen-<name>-scroll ids. */
export function Page({ id, title, back, right, children, contentStyle, subtitle, footer }: {
  id: string; title: string; subtitle?: string; back?: boolean; right?: ReactNode; children?: ReactNode; contentStyle?: StyleProp<ViewStyle>; footer?: ReactNode;
}) {
  const { c } = useTheme();
  const router = useRouter();
  return (
    <View testID={id} style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={title} subtitle={subtitle} right={right} backID={`${id}-back`} onBack={back ? () => (router.canGoBack() ? router.back() : router.replace("/")) : undefined} />
      <ScrollView testID={`${id}-scroll`} style={{ flex: 1 }} contentContainerStyle={[{ paddingTop: 8, paddingHorizontal: 20, paddingBottom: 32, gap: 16 }, contentStyle]}>
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}
