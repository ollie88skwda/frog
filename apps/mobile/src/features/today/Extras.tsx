import { useRouter } from "expo-router";
import { CalendarDots, Flask, Sparkle, X } from "phosphor-react-native";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { useCall, useEngine, type CoachCard } from "../../engine";
import { radius, useTheme } from "../../theme";
import { Card, Text } from "../../ui";
import { getPref, setPref } from "../settings/device-prefs";
import { MONTHS } from "../progress/format";

/** Compact coach suggestion (tap for the reason); both record a coach event, so a dismissed card stays away. */
export function CoachNote({ card }: { card: CoachCard }) {
  const call = useCall();
  const { c } = useTheme();
  const [gone, setGone] = useState(false);
  const [open, setOpen] = useState(false);
  if (gone) return null;
  const rec = (state: "applied" | "dismissed") => {
    try { call("coach.record", { input: { suggestionId: card.id, ruleId: card.ruleId, exerciseId: card.exerciseId, state, scope: state === "dismissed" ? "once" : null, payload: state === "applied" && card.loadKg != null ? { loadKg: card.loadKg } : null } }); } catch {}
    setGone(true);
  };
  const act = (kind: "apply" | "dismiss", label: string, state: "applied" | "dismissed") => (
    <Pressable testID={`coach-${kind}-${card.id}`} accessibilityRole="button" accessibilityLabel={`${label} suggestion`} onPress={() => rec(state)}
      style={{ minHeight: 44, minWidth: 80, paddingHorizontal: 14, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", backgroundColor: kind === "apply" ? c.accentSoft : c.secondary }}>
      <Text variant="label" tone={kind === "apply" ? "accent" : "primary"}>{label}</Text>
    </Pressable>
  );
  return (
    <Card style={{ padding: 12, gap: 8 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={card.title} accessibilityHint={open ? "Shows less" : "Shows the reason"} onPress={() => setOpen((v) => !v)} style={{ minHeight: 44, justifyContent: "center", gap: 4 }}>
        <Text variant="label" numberOfLines={open ? undefined : 2}>{card.title}</Text>
        {open ? <Text variant="label" weight="regular" tone="secondary">{card.body}</Text> : null}
        {open && card.evidence ? <Text variant="caption" tone="secondary">{card.evidence}</Text> : null}
      </Pressable>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {card.loadKg != null ? act("apply", "Apply", "applied") : null}
        {act("dismiss", "Dismiss", "dismissed")}
      </View>
    </Card>
  );
}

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
    showMonthly ? { id: "promo-monthly", icon: <Sparkle size={22} color={c.accentText} />, label: `Your ${MONTHS[prev.getMonth()]} report is ready`, to: "/reports/monthly", key: monthlyDismiss } : null,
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

/** Findings teaser: one calm line that opens the Lab. */
export function FindingsTeaser() {
  const router = useRouter();
  const { c } = useTheme();
  const f = useEngine("findings.get", {}).data;
  if (!f) return null;
  const top = f.findings[0];
  const text = top ? `${top.title}: ${top.body}` : `${Math.max(0, f.minSessions - f.sessionCount)} more sessions of any lift for your first finding`;
  return (
    <Pressable testID="train-findings-card" accessibilityRole="button" accessibilityLabel={`Findings. ${text}`} onPress={() => router.push({ pathname: "/progress", params: { s: "lab" } })}
      style={({ pressed }) => ({ minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderRadius: radius.lg, backgroundColor: pressed ? c.hover : c.surface })}>
      <Flask size={24} color={c.text2} />
      <Text tone="secondary" style={{ flex: 1 }} numberOfLines={2}>{text}</Text>
    </Pressable>
  );
}
