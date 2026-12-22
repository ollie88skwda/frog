import type { BottomTabBarProps } from "expo-router/js-tabs";
import { Barbell, ChartLineUp, ClipboardText, User, type Icon } from "phosphor-react-native";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { radius, useTheme } from "../theme";
import { Text } from "./Text";

const TABS: Record<string, { id: string; label: string; icon: Icon }> = {
  index: { id: "tab-today", label: "Today", icon: Barbell },
  plan: { id: "tab-plan", label: "Plan", icon: ClipboardText },
  progress: { id: "tab-progress", label: "Progress", icon: ChartLineUp },
  you: { id: "tab-you", label: "You", icon: User },
};

/** The web app's floating tab bar: solid raised surface, Fern fill on the active tab. */
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const { c } = useTheme();
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: c.bg, alignItems: "center", paddingTop: 6, paddingBottom: Math.max(bottom - 8, 8) }}>
      <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 8, padding: 8, borderRadius: radius.lg, backgroundColor: c.surface, shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }}>
        {state.routes.map((route, i) => {
          const tab = TABS[route.name];
          if (!tab) return null;
          const on = state.index === i;
          const color = on ? c.accentText : c.text2;
          return (
            <Pressable key={route.key} testID={tab.id} accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{ selected: on }}
              onPress={() => {
                const e = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                if (!on && !e.defaultPrevented) navigateToTab(route.key);
              }}
              style={{ minWidth: 76, minHeight: 48, paddingHorizontal: 6, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", gap: 2, backgroundColor: on ? c.accentSoft : "transparent" }}>
              <tab.icon size={22} color={color} />
              <Text variant="caption" weight="medium" maxFontSizeMultiplier={1.3} style={{ color }}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
