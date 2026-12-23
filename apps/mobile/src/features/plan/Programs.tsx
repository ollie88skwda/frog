"use no memo";
import { useRouter } from "expo-router";
import { Info } from "phosphor-react-native";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useEngine } from "../../engine";
import { TAB_BAR_CLEAR, useTheme, edge, radius } from "../../theme";
import { Button, Card, Dialog, EmptyState, IconButton, SectionHeader, Text } from "../../ui";
import { Page } from "./Page";
import { CATALOG, TEMPLATES, type Template } from "./programData";
import { Pill } from "./parts";

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export function scheduleLabel(s: Template["schedule"]) {
  if (s.kind === "interval") return `${s.everyDays === 1 ? "Every day" : s.everyDays === 2 ? "Every other day" : "Every third day"} · ${Math.round((7 / s.everyDays) * 2) / 2}×/wk`;
  return `${[...s.days].sort().map((d) => WD[d]).join(", ")} · ${s.days.length}×/wk`;
}

export function ProgramsList() {
  const { c } = useTheme();
  const router = useRouter();
  const [more, setMore] = useState(false);
  const [info, setInfo] = useState<Template | null>(null);
  const prog = useEngine("program.active", {}).data ?? null;
  const folder = (useEngine("routine.folders", {}).data ?? []).find((f) => f.id === prog?.folderId);
  const tpl = prog ? TEMPLATES.find((t) => t.id === (prog.config as { templateId?: string } | null)?.templateId) : undefined;
  return (
    <>
      <ScrollView testID="screen-plan-scroll" contentContainerStyle={{ paddingTop: 4, paddingHorizontal: 20, paddingBottom: 32 + TAB_BAR_CLEAR, gap: 12 }}>
        {prog ? (
          <Card style={{ gap: 4 }}>
            <Text variant="caption" tone="secondary">Your program</Text>
            <Text variant="bodyStrong">{folder?.name ?? tpl?.name ?? "Program"}</Text>
            {tpl ? <Text variant="label" tone="secondary">{scheduleLabel(tpl.schedule)}</Text> : null}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Button testID="program-edit" label="Edit" kind="ghost" onPress={() => router.push({ pathname: "/programs/build", params: { edit: "1" } })} />
              <Button testID="plan-build-btn" label="Change program" kind="ghost" onPress={() => router.push("/programs/build")} />
            </View>
          </Card>
        ) : <Button testID="plan-build-btn" label="Build my program" kind="fern" full onPress={() => router.push("/programs/build")} />}
        <SectionHeader title="Templates" />
        {TEMPLATES.map((t) => (
          <View key={t.id} style={{ flexDirection: "row", alignItems: "stretch", backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: edge, borderColor: c.border }}>
            <Pressable testID={`program-row-${t.id}`} accessibilityRole="button" accessibilityLabel={`${t.name}. ${t.short}`} onPress={() => router.push({ pathname: "/programs/build", params: { template: t.id } })} style={{ flex: 1, padding: 16, gap: 2, minHeight: 72 }}>
              <Text variant="bodyStrong">{t.name}</Text>
              <Text variant="label" tone="secondary">{t.short}</Text>
              <Text variant="caption" tone="secondary">{scheduleLabel(t.schedule).split(" · ")[1]} · {t.minutes[0]}-{t.minutes[1]} min{t.weeks ? ` · ${t.weeks} weeks` : ""}</Text>
            </Pressable>
            <View style={{ justifyContent: "center", paddingRight: 12 }}><IconButton icon={Info} label={`About ${t.name}`} onPress={() => setInfo(t)} /></View>
          </View>
        ))}
        <Button testID="more-templates" label={`More templates (${CATALOG.length})`} kind="ghost" full onPress={() => setMore((m) => !m)} />
        {more ? (
          <View style={{ gap: 8 }}>
            <Text variant="label" tone="secondary">Older split programs. No weekly set meter.</Text>
            {CATALOG.map((p) => (
              <Card key={p.key} onPress={() => router.push(`/programs/${p.key}`)} label={p.name} style={{ gap: 4 }}>
                <View testID={`program-row-${p.key}`} style={{ gap: 4 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                    <Text variant="bodyStrong" style={{ flex: 1 }}>{p.name}</Text>
                    <Text variant="label" tone="secondary">{p.days}×/week</Text>
                  </View>
                  <Text variant="label" tone="secondary">{p.level} · {p.goal} · {p.equipment} · {p.minutes} min</Text>
                </View>
              </Card>
            ))}
            {CATALOG.length === 0 ? <EmptyState title="Nothing here." /> : null}
          </View>
        ) : null}
      </ScrollView>
      <Dialog visible={!!info} onClose={() => setInfo(null)} title={info?.name ?? ""} body={info?.summary} confirm="Build it" onConfirm={() => info && router.push({ pathname: "/programs/build", params: { template: info.id } })} />
    </>
  );
}

/** Legacy catalog program detail (web ProgramDetail). */
export function ProgramDetailScreen({ programKey }: { programKey: string }) {
  const p = CATALOG.find((x) => x.key === programKey);
  const router = useRouter();
  return (
    <Page testID="screen-program-detail" title={p?.name ?? "Program"}>
      {p ? (
        <>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            <Pill label={p.level} /><Pill label={p.goal} /><Pill label={p.equipment} /><Pill label={`${p.days}×/week`} /><Pill label={`${p.minutes} min`} />
          </View>
          <Text>{p.description}</Text>
          <Text tone="secondary">Frog builds this from your own library, so the routines use exercises you have. Prefer a guided plan? Build from a template instead.</Text>
          <Button testID="program-use-template" label="Build from a template" kind="fern" onPress={() => router.replace("/programs/build")} />
        </>
      ) : <EmptyState title="Program not found" />}
    </Page>
  );
}
