import { useState } from "react";
import { View } from "react-native";
import Svg, { Rect } from "react-native-svg";
import { useTheme } from "../../theme";
import { Text } from "../../ui";

export type Bar = { key: string; v: number; label?: string };
export function BarChart({ bars, height = 140, format, testID, label, summary }: { bars: Bar[]; height?: number; format: (v: number) => string; testID?: string; label: string; /** headline while no bar is touched */ summary?: { value: string; label: string } }) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const max = Math.max(1e-9, ...bars.map((b) => b.v));
  const n = bars.length;
  const gap = n > 40 ? 1 : 4;
  const bw = n ? Math.max(1, (w - gap * (n - 1)) / n) : 0;
  const cur = sel != null ? bars[sel] : bars[n - 1];
  return (
    <View testID={testID} accessible accessibilityLabel={`${label}: ${n} bars, latest ${cur ? format(cur.v) : "none"}`} style={{ gap: 4 }}>
      {cur ? (
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
          <Text variant="num">{sel == null && summary ? summary.value : format(cur.v)}</Text>
          <Text variant="caption" tone="secondary">{sel == null && summary ? summary.label : (cur.label ?? "")}</Text>
        </View>
      ) : null}
      <View style={{ height }} onLayout={(e) => setW(e.nativeEvent.layout.width)} onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => setSel(Math.min(n - 1, Math.max(0, Math.floor(e.nativeEvent.locationX / (bw + gap)))))}
        onResponderMove={(e) => setSel(Math.min(n - 1, Math.max(0, Math.floor(e.nativeEvent.locationX / (bw + gap)))))} onResponderRelease={() => setSel(null)} onResponderTerminate={() => setSel(null)}>
        {w > 0 ? (
          <Svg width={w} height={height}>
            {bars.map((b, i) => {
              const h = Math.max(b.v > 0 ? 2 : 0, (b.v / max) * (height - 4));
              return <Rect key={b.key} x={i * (bw + gap)} y={height - h} width={bw} height={h} rx={Math.min(3, bw / 2)} fill={i === (sel ?? n - 1) ? c.chartMark : c.chart[1]} />;
            })}
          </Svg>
        ) : null}
      </View>
      {n > 1 ? (
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
          <Text variant="caption" tone="secondary">{bars[0]!.label ?? ""}</Text>
          <Text variant="caption" tone="secondary" style={{ textAlign: "right" }}>{bars[n - 1]!.label ?? ""}</Text>
        </View>
      ) : null}
    </View>
  );
}
