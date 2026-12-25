import { useRouter } from "expo-router";
import { CalendarBlank, CaretRight, Camera, Plus, Trophy, UploadSimple } from "phosphor-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useEngine } from "../../engine";
import { radius, useTheme, edge } from "../../theme";
import { Button, EmptyState, IconButton, Text, ListName, NavGroup, NavItem, Page } from "../../ui";
import { fmtDate, fmtDuration, fmtVolume } from "./format";
import { ImportLink } from "./ImportLink";
import { LogPastSheet } from "./LogPastSheet";
import { rowTarget } from "./logic";
import { openHistory, openSession } from "./nav";

const PAGE = 30;

export function HistoryScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const [limit, setLimit] = useState(PAGE);
  const [logPast, setLogPast] = useState(false);
  const { data } = useEngine("history.page", { limit });
  const { data: today } = useEngine("today.get", {});
  const unit = today?.units.weight ?? "kg";
  const rows = data?.rows ?? [];
  return (
    <Page fallback="/you" testID="screen-history" title="History" right={<>
      <IconButton testID="history-log-past" icon={Plus} label="Log a past workout" onPress={() => setLogPast(true)} />
      <IconButton testID="history-calendar" icon={CalendarBlank} label="Calendar" onPress={() => router.push("/calendar")} />
    </>}>
      {data && rows.length === 0 ? (
        <View>
          <EmptyState title="No workouts yet" action="Start a workout" onAction={() => router.navigate("/")} />
          <ImportLink full />
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {rows.length ? <NavGroup><NavItem testID="import-workouts-link" icon={UploadSimple} title="Import workouts" onPress={() => router.push("/settings/import")} /></NavGroup> : null}
          {rows.map((s) => {
            const title = s.title ?? fmtDate(s.startedAt);
            const open = rowTarget(s) === "session";
            const sub = [s.title != null ? fmtDate(s.startedAt) : null, `${s.setCount} ${s.setCount === 1 ? "set" : "sets"}`, s.volumeKg > 0 ? fmtVolume(s.volumeKg, unit) : null, open ? null : fmtDuration(s.durationMs)].filter(Boolean).join(" · ");
            return (
              <Pressable key={s.id} testID={`history-row-${s.id}`} accessibilityRole="button"
                accessibilityLabel={`${title}, ${fmtDate(s.startedAt)}, ${s.setCount} sets${s.prCount ? `, ${s.prCount} records` : ""}${open ? ", in progress, continue" : ""}`}
                onPress={() => (open ? openSession(router, s.id) : openHistory(router, s.id))}
                style={({ pressed }) => ({ minHeight: 72, flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: radius.lg, borderWidth: edge, borderColor: c.border, backgroundColor: pressed ? c.hover : c.surface })}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <ListName>{title}</ListName>
                  {open ? <Text variant="label" tone="accent">In progress · Continue</Text> : null}
                  <Text variant="label" tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>{sub}</Text>
                  {s.exerciseNames.length > 0 ? <Text variant="label" tone="secondary" numberOfLines={2}>{s.exerciseNames.join(", ")}</Text> : null}
                </View>
                {s.prCount > 0 ? <View accessibilityLabel={`${s.prCount} records`} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><Trophy size={20} color={c.accentText} weight="fill" /><Text variant="label" tone="accent">{s.prCount}</Text></View> : null}
                {s.mediaCount > 0 ? <Camera size={20} color={c.text2} /> : null}
                <CaretRight size={20} color={c.text2} />
              </Pressable>
            );
          })}
          {data?.nextCursor != null ? <Button testID="history-load-more" label="Load more" kind="ghost" full onPress={() => setLimit((n) => n + PAGE)} /> : null}
        </View>
      )}
      <LogPastSheet visible={logPast} onClose={() => setLogPast(false)} />
    </Page>
  );
}
