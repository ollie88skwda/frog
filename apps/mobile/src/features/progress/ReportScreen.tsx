import { useRouter } from "expo-router";
import { CaretLeft } from "phosphor-react-native";
import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../theme";
import { IconButton, Text } from "../../ui";

export function ReportScreen({ title, testID, backID, children }: { title: string; testID: string; backID: string; children: ReactNode }) {
  const { c } = useTheme();
  const { top } = useSafeAreaInsets();
  const router = useRouter();
  return (
    <ScrollView testID={`${testID}-scroll`} style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ paddingTop: top + 8, paddingHorizontal: 20, paddingBottom: 40, gap: 16 }}>
      <View testID={testID} style={{ gap: 16 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginLeft: -8 }}>
          <IconButton testID={backID} icon={CaretLeft} label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/progress"))} />
          <Text variant="title" accessibilityRole="header" style={{ flex: 1 }} numberOfLines={1}>{title}</Text>
        </View>
        {children}
      </View>
    </ScrollView>
  );
}
