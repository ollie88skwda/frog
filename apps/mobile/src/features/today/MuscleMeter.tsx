import { useWindowDimensions, View } from "react-native";
import { radius, useTheme } from "../../theme";
import { Text } from "../../ui";

/** Hard sets per muscle this week; bar caps at `max`. */
export function MuscleMeter({ label, sets, max = 20 }: { label: string; sets: number; max?: number }) {
  const { c } = useTheme();
  const big = useWindowDimensions().fontScale > 1.3;
  const n = Math.round(sets * 10) / 10;
  const cap = label.charAt(0).toUpperCase() + label.slice(1);
  const name = <Text style={big ? { flex: 1 } : { width: 112 }} numberOfLines={big ? 2 : 1}>{cap}</Text>;
  const count = <Text variant="bodyStrong" numberOfLines={1} style={{ minWidth: 40, textAlign: "right", fontVariant: ["tabular-nums"] }}>{n}</Text>;
  const bar = (
    <View style={{ flex: big ? undefined : 1, height: 8, borderRadius: radius.full, backgroundColor: c.hover, overflow: "hidden" }}>
      <View style={{ width: `${Math.min(100, (sets / max) * 100)}%`, height: 8, borderRadius: radius.full, backgroundColor: c.chartMark }} />
    </View>
  );
  // Large text: the bar goes under the name, so the number never breaks over two lines.
  if (big) return <View accessible accessibilityLabel={`${cap}, ${n} sets`} style={{ gap: 4, paddingVertical: 8 }}><View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>{name}{count}</View>{bar}</View>;
  return <View accessible accessibilityLabel={`${cap}, ${n} sets`} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 }}>{name}{bar}{count}</View>;
}
