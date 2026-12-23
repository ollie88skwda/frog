import { useRouter } from "expo-router";
import { CalendarBlank, CaretRight, Camera, Trophy, UploadSimple } from "phosphor-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useEngine } from "../../engine";
import { radius, useTheme, edge } from "../../theme";
import { Button, EmptyState, IconButton, NavGroup, NavItem, Text, ListName } from "../../ui";
import { fmtDate, fmtDuration, fmtVolume } from "./format";
import { openHistory } from "./nav";
import { Page } from "./Page";

const PAGE = 30;

export function HistoryScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const [limit, setLimit] = useState(PAGE);
  const { data } = useEngine("history.page", { limit });
  const { data: today } = useEngine("today.get", {});
  const unit = today?.units.weight ?? "kg";
  const rows = data?.rows ?? [];
  return (
    <Page id="screen-history" title="History" back right={<IconButton testID="history-calendar" icon={CalendarBlank} label="Calendar" onPress={() => router.push("/calendar")} />}>
      <NavGroup><NavItem testID="import-workouts-link" icon={UploadSimple} title="Import workouts" sub="From Hevy, Strong, a file or text" onPress={() => router.push("/settings/import")} /></NavGroup>
      {data && rows.length === 0 ? (
        <EmptyState title="No workouts yet" body="Start one from Today and it will show up here." />
      ) : (
        <View style={{ gap: 8 }}>
          {rows.map((s) => {
            const title = s.title ?? fmtDate(s.startedAt);
            const sub = [s.title != null ? fmtDate(s.startedAt) : null, `${s.setCount} ${s.setCount === 1 ? "set" : "sets"}`, s.volumeKg > 0 ? fmtVolume(s.volumeKg, unit) : null, s.endedAt != null ? fmtDuration(s.durationMs) : "in progress"].filter(Boolean).join(" · ");
            return (
              <Pressable key={s.id} testID={`history-row-${s.id}`} accessibilityRole="button"
                accessibilityLabel={`${title}, ${fmtDate(s.startedAt)}, ${s.setCount} sets${s.prCount ? `, ${s.prCount} records` : ""}`}
                onPress={() => openHistory(router, s.id)}
                style={({ pressed }) => ({ minHeight: 72, flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: radius.lg, borderWidth: edge, borderColor: c.border, backgroundColor: pressed ? c.hover : c.surface })}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <ListName>{title}</ListName>
                  <Text variant="label" tone="secondary" numberOfLines={2} style={{ fontVariant: ["tabular-nums"] }}>{sub}</Text>
                  {s.exerciseNames.length > 0 ? <Text variant="label" tone="secondary" numberOfLines={1}>{s.exerciseNames.join(", ")}</Text> : null}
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
    </Page>
  );
}
