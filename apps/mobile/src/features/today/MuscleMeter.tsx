import { View } from "react-native";
import { radius, useTheme } from "../../theme";
import { Text } from "../../ui";

/** Hard sets per muscle this week; bar caps at `max`. */
export function MuscleMeter({ label, sets, max = 20 }: { label: string; sets: number; max?: number }) {
  const { c } = useTheme();
  const n = Math.round(sets * 10) / 10;
  const cap = label.charAt(0).toUpperCase() + label.slice(1);
  return (
    <View accessible accessibilityLabel={`${cap}, ${n} sets`} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 }}>
      <Text style={{ width: 112 }} numberOfLines={1}>{cap}</Text>
      <View style={{ flex: 1, height: 8, borderRadius: radius.full, backgroundColor: c.hover, overflow: "hidden" }}>
        <View style={{ width: `${Math.min(100, (sets / max) * 100)}%`, height: 8, borderRadius: radius.full, backgroundColor: c.chartMark }} />
      </View>
      <Text variant="bodyStrong" style={{ width: 40, textAlign: "right", fontVariant: ["tabular-nums"] }}>{n}</Text>
    </View>
  );
}
