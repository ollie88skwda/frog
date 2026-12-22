import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { useTheme } from "../../theme";
import { Header } from "../../ui";

export function ReportScreen({ title, testID, backID, right, children }: { title: string; testID: string; backID: string; right?: ReactNode; children: ReactNode }) {
  const { c } = useTheme();
  const router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={title} backID={backID} right={right} onBack={() => (router.canGoBack() ? router.back() : router.replace("/progress"))} />
      <ScrollView testID={`${testID}-scroll`} style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 8, paddingHorizontal: 20, paddingBottom: 40, gap: 16 }} keyboardShouldPersistTaps="handled">
        <View testID={testID} style={{ gap: 16 }}>{children}</View>
      </ScrollView>
    </View>
  );
}
