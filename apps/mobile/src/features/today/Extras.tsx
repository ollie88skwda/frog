import { useRouter } from "expo-router";
import { CalendarDots, Sparkle, X } from "phosphor-react-native";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { useEngine } from "../../engine";
import { radius, useTheme } from "../../theme";
import { Text } from "../../ui";
import { getPref, setPref } from "../settings/device-prefs";
import { MONTHS } from "../progress/format";

const pad = (n: number) => String(n).padStart(2, "0");

/** One dismissible line: last month's report in the first week of a month, the year in review in December. */
export function ReportPromo({ now }: { now: number }) {
  const router = useRouter();
  const { c } = useTheme();
  const [, force] = useState(0);
  const d = new Date(now);
  const prev = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  const prevKey = `${prev.getFullYear()}-${pad(prev.getMonth() + 1)}`;
  const monthlyDismiss = `promo:monthly:${prevKey}`;
  const yearDismiss = `promo:year:${d.getFullYear()}`;
  const inWindow = d.getDate() <= 7;
  const monthly = useEngine("report.monthly", { month: prevKey });
  const year = useEngine("report.year", { year: d.getFullYear() });
  const showMonthly = inWindow && getPref(monthlyDismiss) !== "1" && (monthly.data?.sessions ?? 0) > 0;
  const showYear = d.getMonth() === 11 && getPref(yearDismiss) !== "1" && (year.data?.sessions ?? 0) > 0;
  const items = useMemo(() => [
    showMonthly ? { id: "promo-monthly", icon: <Sparkle size={22} color={c.accentText} />, label: `Your ${MONTHS[prev.getMonth()]} report is ready`, to: { pathname: "/reports/monthly", params: { month: prevKey } }, key: monthlyDismiss } : null,
    showYear ? { id: "promo-year", icon: <CalendarDots size={22} color={c.accentText} />, label: `Your ${d.getFullYear()} in review`, to: "/reports/year", key: yearDismiss } : null,
  ].filter((x): x is NonNullable<typeof x> => x != null), [showMonthly, showYear]); // eslint-disable-line react-hooks/exhaustive-deps
  if (items.length === 0) return null;
  return (
    <View style={{ gap: 8 }}>
      {items.map((p) => (
        <View key={p.id} testID={p.id} style={{ flexDirection: "row", alignItems: "center", backgroundColor: c.accentSoft, borderRadius: radius.lg, paddingLeft: 16 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={p.label} onPress={() => router.push(p.to as never)} style={{ flex: 1, minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12 }}>
            {p.icon}
            <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{p.label}</Text>
          </Pressable>
          <Pressable testID={`${p.id}-dismiss`} accessibilityRole="button" accessibilityLabel="Dismiss" onPress={() => { setPref(p.key, "1"); force((n) => n + 1); }} style={{ width: 48, height: 56, alignItems: "center", justifyContent: "center" }}>
            <X size={20} color={c.text2} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}
