import { isLiquidGlassAvailable } from "expo-glass-effect";
import { NativeTabs } from "expo-router/native-tabs";
import { fontFamily, useTheme } from "../../theme";

/**
 * Native iOS tab bar: iOS 26 draws the floating Liquid Glass bar itself; below 26 it is the system translucent bar.
 * Icons are the web app's Phosphor set as template images; tint = brand fern (accentText), idle = text2.
 */
const glass = isLiquidGlassAvailable();
const TABS = [
  { name: "index", id: "tab-today", label: "Today", icon: require("../../../assets/images/tabs/today.png") },
  { name: "plan", id: "tab-plan", label: "Plan", icon: require("../../../assets/images/tabs/plan.png") },
  { name: "progress", id: "tab-progress", label: "Progress", icon: require("../../../assets/images/tabs/progress.png") },
  { name: "you", id: "tab-you", label: "You", icon: require("../../../assets/images/tabs/you.png") },
] as const;

export default function TabsLayout() {
  const { c, mode } = useTheme();
  return (
    <NativeTabs
      tintColor={c.accentText}
      iconColor={{ default: c.text2, selected: c.accentText }}
      labelStyle={{ default: { fontFamily: fontFamily.medium, fontSize: 11, color: c.text2 }, selected: { fontFamily: fontFamily.semibold, fontSize: 11, color: c.accentText } }}
      {...(glass ? {} : { blurEffect: mode === "night" ? "systemChromeMaterialDark" : "systemChromeMaterialLight", backgroundColor: undefined, shadowColor: "transparent" })}
    >
      {TABS.map((t) => (
        <NativeTabs.Trigger key={t.name} name={t.name} testID={t.id} accessibilityLabel={t.label} contentStyle={{ backgroundColor: c.bg }}>
          <NativeTabs.Trigger.Icon src={t.icon} renderingMode="template" />
          <NativeTabs.Trigger.Label>{t.label}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
