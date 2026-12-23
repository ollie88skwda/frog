// Native equivalents of apps/web/src/components/data (Row, SparkRow, StatTile, DeltaChip).
import { ArrowDown, ArrowUp, Minus } from "phosphor-react-native";
import type { ReactNode } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import Svg, { Polyline } from "react-native-svg";
import { edge, radius, useTheme } from "../theme";
import { Figure, ListName, Text } from "./Text";

export type DeltaState = "noise" | "none" | "good" | "attn";
export function deltaState(delta: number, noise: number, good: "up" | "down" | "none" = "up"): DeltaState {
  if (!Number.isFinite(delta)) return "none";
  if (delta === 0 || Math.abs(delta) < noise) return "noise";
  if (good === "none") return "noise";
  return delta > 0 === (good === "up") ? "good" : "attn";
}

export function DeltaChip({ delta, noise = 0, unit, goodDirection = "up", basis, format }: {
  delta: number; noise?: number; unit?: string; goodDirection?: "up" | "down" | "none"; basis: string; format?: (abs: number) => string;
}) {
  const { c } = useTheme();
  const s = deltaState(delta, noise, goodDirection);
  const bg = s === "good" ? c.accentSoft : s === "attn" ? c.attnSoft : c.hover;
  const fg = s === "good" ? c.accentText : s === "attn" ? c.attn : c.text2;
  const I = delta > 0 ? ArrowUp : delta < 0 ? ArrowDown : Minus;
  const abs = Math.abs(delta);
  const text = Number.isFinite(delta) ? (format?.(abs) ?? `${Math.round(abs * 10) / 10}`) : "–";
  const label = s === "none" ? `no data ${basis}` : `${delta > 0 ? "up" : delta < 0 ? "down" : "no change"} ${text}${unit ?? ""} ${basis}${s === "noise" ? ", within normal swing" : ""}`;
  return (
    <View accessible accessibilityLabel={label} style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 24, paddingHorizontal: 8, borderRadius: radius.xs, backgroundColor: bg, alignSelf: "flex-start" }}>
      <I size={13} color={fg} weight="bold" />
      <Text variant="caption" weight="semibold" style={{ color: fg, fontVariant: ["tabular-nums"] }}>{text}{unit}</Text>
    </View>
  );
}

export function Spark({ points, width = 64, height = 28 }: { points: (number | null)[]; width?: number; height?: number }) {
  const { c } = useTheme();
  const v = points.filter((p): p is number => p != null);
  if (v.length < 2) return <View style={{ width, height }} />;
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const pts = points.map((p, i) => (p == null ? null : `${(i / (points.length - 1)) * (width - 4) + 2},${height - 3 - ((p - lo) / span) * (height - 6)}`)).filter(Boolean).join(" ");
  return <Svg width={width} height={height} accessibilityElementsHidden><Polyline points={pts} fill="none" stroke={c.chartMark} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></Svg>;
}

/** Plain list row, >=44pt; pressable when onPress is set. */
export function Row({ title, sub, left, right, onPress, dense }: { title: string; sub?: string; left?: ReactNode; right?: ReactNode; onPress?: () => void; dense?: boolean }) {
  const { c } = useTheme();
  // Large text: the numbers go under the name, so neither is squeezed.
  const big = useWindowDimensions().fontScale > 1.35;
  const body = (
    <>
      {left}
      <View style={{ flex: 1, minWidth: 0 }}>
        <ListName>{title}</ListName>
        {sub ? <Text variant="label" tone="secondary" weight="regular">{sub}</Text> : null}
        {big && right ? <View style={{ alignSelf: "flex-start", paddingTop: 4 }}>{right}</View> : null}
      </View>
      {big ? null : right}
    </>
  );
  const st = { minHeight: dense ? 48 : 56, flexDirection: "row" as const, alignItems: "center" as const, gap: 12, paddingVertical: 8, borderBottomWidth: edge, borderColor: c.border, marginBottom: -edge };
  return onPress
    ? <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({ pressed }) => [st, pressed && { backgroundColor: c.hover }]}>{body}</Pressable>
    : <View style={st}>{body}</View>;
}

export function SparkRow({ title, sub, points, value, delta, glyph, onPress }: { title: string; sub?: string; points?: (number | null)[]; value: ReactNode; delta?: ReactNode; glyph?: ReactNode; onPress?: () => void }) {
  return (
    <Row title={title} sub={sub} onPress={onPress} dense right={
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {glyph}
        {points && !glyph ? <Spark points={points} /> : null}
        <View style={{ alignItems: "flex-end", minWidth: 64, gap: 2 }}>{typeof value === "string" ? <Figure>{value}</Figure> : value}{delta}</View>
      </View>
    } />
  );
}

/** Web stat tile: label, then value with its chip, then the basis line. `info` sits top-right, outside the tile's own press target. */
export function StatTile({ label, value, unit, delta, basis, onPress, info }: { label: string; value: string; unit?: string; delta?: ReactNode; basis?: string; onPress?: () => void; info?: ReactNode }) {
  const { c } = useTheme();
  const inner = (
    <>
      <Text variant="caption" weight="semibold" tone="secondary" style={info ? { paddingRight: 28 } : undefined}>{label}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8, rowGap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
          <Text variant="numLg">{value}</Text>
          {unit ? <Text variant="label" tone="secondary">{unit}</Text> : null}
        </View>
        {delta}
      </View>
      {basis ? <Text variant="caption" tone="secondary">{basis}</Text> : <View />}
    </>
  );
  const st = { flexGrow: 1, minHeight: 112, gap: 8, padding: 16, borderRadius: radius.lg, borderWidth: edge, borderColor: c.border, backgroundColor: c.surface, alignItems: "flex-start" as const, justifyContent: "space-between" as const };
  return (
    <View style={{ flex: 1 }}>
      {onPress
        ? <Pressable accessibilityRole="button" accessibilityLabel={`${label} ${value}${unit ?? ""}`} onPress={onPress} style={({ pressed }) => [st, pressed && { backgroundColor: c.hover }]}>{inner}</Pressable>
        : <View style={st}>{inner}</View>}
      {info ? <View style={{ position: "absolute", top: 2, right: 2 }}>{info}</View> : null}
    </View>
  );
}
