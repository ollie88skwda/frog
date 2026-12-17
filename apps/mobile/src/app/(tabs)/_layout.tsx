import { isLiquidGlassAvailable } from "expo-glass-effect";
import { NativeTabs } from "expo-router/native-tabs";
import { fontFamily, useTheme } from "../../theme";

/**
 * Native iOS tab bar: iOS 26 draws the floating Liquid Glass bar itself; below 26 it is the system translucent bar.
 * Tint = brand fern (accentText), idle = text2. testIDs/labels per e2e/test-ids.md.
 */
const glass = isLiquidGlassAvailable();
const TABS = [
  { name: "index", id: "tab-today", label: "Today", sf: { default: "figure.strengthtraining.traditional", selected: "figure.strengthtraining.traditional" } },
  { name: "plan", id: "tab-plan", label: "Plan", sf: { default: "calendar", selected: "calendar" } },
  { name: "progress", id: "tab-progress", label: "Progress", sf: { default: "chart.line.uptrend.xyaxis", selected: "chart.line.uptrend.xyaxis" } },
  { name: "you", id: "tab-you", label: "You", sf: { default: "person.crop.circle", selected: "person.crop.circle.fill" } },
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
          <NativeTabs.Trigger.Icon sf={t.sf} />
          <NativeTabs.Trigger.Label>{t.label}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
