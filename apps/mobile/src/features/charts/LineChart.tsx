// Hand-rolled react-native-svg line chart (theme tokens only). Touch to read a point.
import { useMemo, useState } from "react";
import { View, type GestureResponderEvent } from "react-native";
import Svg, { Circle, Line, Path } from "react-native-svg";
import type { SeriesPoint } from "../../engine";
import { useTheme } from "../../theme";
import { Text } from "../../ui";
import { chartDate } from "./dates";

const PAD = 8;
export function LineChart({ points, height = 160, format, testID, label }: {
  points: SeriesPoint[]; height?: number; format: (v: number) => string; testID?: string; label: string;
}) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const g = useMemo(() => {
    if (!points.length) return null;
    const t0 = points[0]!.t, t1 = points[points.length - 1]!.t, tSpan = t1 - t0 || 1;
    let lo = Infinity, hi = -Infinity;
    for (const p of points) { if (p.v < lo) lo = p.v; if (p.v > hi) hi = p.v; }
    const span = hi - lo || 1;
    return { t0, tSpan, lo, hi, span };
  }, [points]);
  if (!g || points.length < 2) return <View testID={testID} style={{ height: 48, justifyContent: "center" }}><Text tone="secondary">Not enough points yet.</Text></View>;
  const x = (t: number) => PAD + ((t - g.t0) / g.tSpan) * Math.max(1, w - PAD * 2);
  const y = (v: number) => PAD + (1 - (v - g.lo) / g.span) * (height - PAD * 2);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const pick = (e: GestureResponderEvent) => {
    const px = e.nativeEvent.locationX;
    let best = 0, bd = Infinity;
    for (let i = 0; i < points.length; i++) { const dd = Math.abs(x(points[i]!.t) - px); if (dd < bd) { bd = dd; best = i; } }
    setSel(best);
  };
  const s = sel != null ? points[sel] : points[points.length - 1]!;
  return (
    <View testID={testID} accessible accessibilityLabel={`${label}: latest ${format(points[points.length - 1]!.v)}, low ${format(g.lo)}, high ${format(g.hi)}`} style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
        <Text variant="num">{format(s.v)}</Text>
        <Text variant="caption" tone="secondary">{chartDate(s.t)}</Text>
      </View>
      <View style={{ height }} onLayout={(e) => setW(e.nativeEvent.layout.width)} onStartShouldSetResponder={() => true} onResponderGrant={pick} onResponderMove={pick} onResponderRelease={() => setSel(null)} onResponderTerminate={() => setSel(null)}>
        {w > 0 ? (
          <Svg width={w} height={height}>
            <Line x1={PAD} x2={w - PAD} y1={y(g.lo)} y2={y(g.lo)} stroke={c.chartTick} strokeOpacity={0.3} strokeWidth={1} />
            <Line x1={PAD} x2={w - PAD} y1={y(g.hi)} y2={y(g.hi)} stroke={c.chartTick} strokeOpacity={0.3} strokeWidth={1} />
            <Path d={d} fill="none" stroke={c.chartMark} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
            {sel != null ? <Line x1={x(s.t)} x2={x(s.t)} y1={PAD} y2={height - PAD} stroke={c.chartTick} strokeWidth={1} /> : null}
            <Circle cx={x(s.t)} cy={y(s.v)} r={5} fill={c.chartMark} />
          </Svg>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text variant="caption" tone="secondary">{chartDate(g.t0)}</Text>
        <Text variant="caption" tone="secondary">{chartDate(points[points.length - 1]!.t)}</Text>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text variant="caption" tone="secondary">{format(g.lo)} low</Text>
        <Text variant="caption" tone="secondary">{format(g.hi)} high</Text>
      </View>
    </View>
  );
}
