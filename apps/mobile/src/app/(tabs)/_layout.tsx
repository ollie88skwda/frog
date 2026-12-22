import { Tabs } from "expo-router/js-tabs";
import { useTheme } from "../../theme";
import { TabBar } from "../../ui/TabBar";

/** Web-style tab bar (ui/TabBar). testIDs/labels per e2e/test-ids.md. */
export default function TabsLayout() {
  const { c } = useTheme();
  return (
    <Tabs tabBar={(p) => <TabBar {...p} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="plan" />
      <Tabs.Screen name="progress" />
      <Tabs.Screen name="you" />
    </Tabs>
  );
}
