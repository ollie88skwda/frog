import { Tabs } from "expo-router";
import { ChartLineUp, Barbell, CalendarBlank, UserCircle } from "phosphor-react-native";
import { fontFamily, useTheme } from "../../theme";

const tab = (title: string, Icon: typeof Barbell) => ({
  title,
  tabBarIcon: ({ color, focused, size }: { color: unknown; focused: boolean; size: number }) => <Icon size={size} color={String(color)} weight={focused ? "fill" : "regular"} />,
});

export default function TabsLayout() {
  const { c } = useTheme();
  return (
    <Tabs screenOptions={{
      headerShown: false, tabBarShowLabel: true,
      tabBarActiveTintColor: c.accentText, tabBarInactiveTintColor: c.text2,
      tabBarLabelStyle: { fontFamily: fontFamily.medium, fontSize: 13 },
      tabBarStyle: { backgroundColor: c.bg, borderTopWidth: 0, elevation: 0, minHeight: 56 },
      sceneStyle: { backgroundColor: c.bg },
    }}>
      <Tabs.Screen name="index" options={tab("Today", Barbell)} />
      <Tabs.Screen name="plan" options={tab("Plan", CalendarBlank)} />
      <Tabs.Screen name="progress" options={tab("Progress", ChartLineUp)} />
      <Tabs.Screen name="you" options={tab("You", UserCircle)} />
    </Tabs>
  );
}
