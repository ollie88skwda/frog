// Horizontal labelled bars (muscle split, top exercises).
import { View } from "react-native";
import { radius, useTheme } from "../../theme";
import { Text } from "../../ui";

export function HBars({ rows, format, testID }: { rows: { key: string; label: string; v: number; sub?: string }[]; format: (v: number) => string; testID?: string }) {
  const { c } = useTheme();
  const max = Math.max(1e-9, ...rows.map((r) => r.v));
  return (
    <View testID={testID} style={{ gap: 12 }}>
      {rows.map((r) => (
        <View key={r.key} accessible accessibilityLabel={`${r.label} ${format(r.v)}${r.sub ? `, ${r.sub}` : ""}`} style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
            <Text style={{ flex: 1 }} numberOfLines={1}>{r.label}</Text>
            <Text variant="bodyStrong" style={{ fontVariant: ["tabular-nums"] }}>{format(r.v)}</Text>
          </View>
          <View style={{ height: 8, borderRadius: radius.full, backgroundColor: c.hover }}>
            <View style={{ height: 8, width: `${Math.max(2, (r.v / max) * 100)}%`, borderRadius: radius.full, backgroundColor: c.chartMark }} />
          </View>
          {r.sub ? <Text variant="caption" tone="secondary">{r.sub}</Text> : null}
        </View>
      ))}
    </View>
  );
}
