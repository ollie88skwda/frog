import { Flame, Medal, ShareNetwork, Trophy, X } from "phosphor-react-native";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Modal, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useEngine, type Id } from "../../engine";
import { radius, useTheme } from "../../theme";
import { plainWords } from "../words";
import { Button, Card, IconButton, ListName, Text, useModalGate } from "../../ui";
import { fmtDate, fmtDuration, fmtVolume, fmtWeight, liftDone, nth } from "./format";
import { SharePanel } from "./SharePanel";

/** Shown once over the fresh history detail after a finish (`?summary=1`): ordinal, streak, then swipeable slides Session / vs plan / PR. */
export function PostSaveSummary({ sessionId, onDismiss }: { sessionId: Id; onDismiss: () => void }) {
  const { c } = useTheme();
  const { top, bottom } = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const big = fontScale > 1.3;
  const gated = useModalGate(true);
  const { data: sum } = useEngine("session.summary", { sessionId });
  const { data: detail } = useEngine("history.detail", { sessionId });
  const { data: page } = useEngine("history.page", { limit: 1 });
  const { data: today } = useEngine("today.get", {});
  const [active, setActive] = useState(0);
  const [share, setShare] = useState(false);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const unit = detail?.units.weight ?? "kg";
  const ordinal = page?.total ?? 1;
  const title = detail?.session.title || "Workout";
  const slides = ["session", ...(sum?.vsPlan && sum.vsPlan.length ? ["plan"] : []), ...(sum && sum.prs.length ? ["pr"] : [])];
  useEffect(() => { if (active >= slides.length) setActive(0); }, [slides.length, active]);

  return (
    <Modal visible={gated} animationType="slide" onRequestClose={onDismiss}>
      <View testID="post-save-summary" style={{ flex: 1, backgroundColor: c.bg, paddingTop: top, paddingBottom: bottom }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, minHeight: 56 }}>
          <Text variant="heading">Nice work</Text>
          <IconButton testID="summary-dismiss" icon={X} label="Dismiss" onPress={onDismiss} />
        </View>
        <ScrollView ref={scroller} horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ flex: 1 }}
          onMomentumScrollEnd={(e) => setActive(Math.round(e.nativeEvent.contentOffset.x / width))}>
          {slides.map((k) => (
            <ScrollView key={k} style={{ width }} contentContainerStyle={{ padding: 20, gap: 16, alignItems: "stretch" }}>
              {k === "session" ? (
                <>
                  <Card style={{ alignItems: "center", gap: 4, paddingVertical: 24 }}>
                    <Text variant="title" style={{ textAlign: "center" }}>{title}</Text>
                    <Text testID="summary-ordinal" tone="accent" weight="semibold" style={{ textAlign: "center" }}>Your {nth(ordinal)} workout</Text>
                    <Text variant="label" tone="secondary">{detail ? fmtDate(detail.session.startedAt) : ""}</Text>
                  </Card>
                  {sum ? (
                    <View style={{ flexDirection: big ? "column" : "row", gap: 8 }}>
                      {[["Time", fmtDuration(sum.durationMs)], ["Sets", String(sum.setCount)], ["Volume", fmtVolume(sum.volumeKg, unit)]].map(([l, v]) => (
                        <View key={l} accessible accessibilityLabel={`${l} ${v}`} style={{ ...(big ? { flexDirection: "row", justifyContent: "space-between", alignItems: "center" } : { flex: 1 }), padding: 12, borderRadius: radius.md, backgroundColor: c.subtle, gap: 2 }}>
                          <Text variant="label" tone="secondary">{l}</Text>
                          <Text variant="bodyStrong" style={{ fontVariant: ["tabular-nums"] }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{v}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                  {today && today.streakWeeks > 0 ? (
                    <View testID="summary-streak" accessible style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 16, borderRadius: radius.md, backgroundColor: c.subtle }}>
                      <Flame size={24} color={c.accentText} weight="fill" />
                      <Text><Text weight="bold">{today.streakWeeks}</Text> week{today.streakWeeks === 1 ? "" : "s"} in a row</Text>
                    </View>
                  ) : null}
                  {sum?.routineUpdated ? <Text tone="secondary" testID="summary-routine-updated">Routine targets updated from this workout.</Text> : null}
                  {share ? <SharePanel sessionId={sessionId} filename={`workout-${ordinal}`} testID="share-slide-hero" />
                    : <Button testID="summary-share" full kind="ghost" label="Share" icon={<ShareNetwork size={20} color={c.text} />} onPress={() => setShare(true)} />}
                </>
              ) : k === "plan" ? (
                <>
                  <Text variant="heading" testID="summary-report">Done against the plan</Text>
                  {sum!.vsPlan!.map((r, i) => (
                    <View key={detail?.blocks[i]?.id ?? r.exerciseName} testID="summary-range-state" accessible style={{ padding: 16, borderRadius: radius.md, backgroundColor: c.subtle, gap: 2 }}>
                      <ListName>{r.exerciseName}</ListName>
                      <Text variant="label" tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>
                        {liftDone(r.doneSets, (detail?.blocks[i]?.sets.length ?? 0) > 0, r.plannedSets)}{r.topLoadKg != null ? ` · top ${fmtWeight(r.topLoadKg, unit)}` : ""}{r.doneSets > 0 && r.plannedLoadKg != null ? ` · plan ${fmtWeight(r.plannedLoadKg, unit)}` : ""}
                      </Text>
                    </View>
                  ))}
                </>
              ) : (
                <>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Trophy size={24} color={c.accentText} weight="fill" />
                    <Text variant="heading" testID="summary-pr-count">{sum!.prs.length} new record{sum!.prs.length === 1 ? "" : "s"}</Text>
                  </View>
                  {sum!.prs.map((p, i) => (
                    <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, padding: 12, borderRadius: radius.md, backgroundColor: c.subtle }}>
                      <Medal size={24} color={c.accentText} weight="fill" />
                      <Text style={{ flex: 1 }}>{p.exerciseName} · {plainWords(p.label)}</Text>
                    </View>
                  ))}
                </>
              )}
            </ScrollView>
          ))}
        </ScrollView>
        {slides.length > 1 ? (
          <View testID="summary-dots" style={{ flexDirection: "row", justifyContent: "center", gap: 4 }}>
            {slides.map((k, i) => (
              <Pressable key={k} accessibilityRole="button" accessibilityLabel={`Slide ${i + 1}`} onPress={() => { scroller.current?.scrollTo({ x: i * width, animated: true }); setActive(i); }} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: i === active ? c.accent : c.hover }} />
              </Pressable>
            ))}
          </View>
        ) : null}
        <View style={{ paddingHorizontal: 20 }}><Button testID="summary-done" full kind="fern" label="Done" onPress={onDismiss} /></View>
      </View>
    </Modal>
  );
}
