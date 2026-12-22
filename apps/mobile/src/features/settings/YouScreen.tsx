"use no memo";
import { useRouter } from "expo-router";
import { Barbell, CalendarDots, CaretRight, ChartBar, GearSix, PencilSimple, Ruler, Check, X } from "phosphor-react-native";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type Goal, type TrainingStatus, useEngine } from "../../engine";
import { fontFamily, radius, useTheme } from "../../theme";
import { Chip, IconButton, Text, useToast, Pill } from "../../ui";
import { InfoNote } from "../lessons/InfoTip";
import { useAccount } from "../auth/clerk-safe";
import { BarChart } from "../charts/BarChart";
import { errMsg } from "../plan/parts";
import { useUserPrefs } from "./prefs";
import { Block, LinkButton } from "./ui";
import { useVoice } from "./voice";

const WEEKS = 13;
const WEEK_MS = 7 * 86400000;
const GOALS: { value: Goal; label: string }[] = [{ value: "build", label: "Build" }, { value: "cut", label: "Cut" }, { value: "bulk", label: "Bulk" }, { value: "maintain", label: "Maintain" }];
const STATUSES: { value: TrainingStatus; label: string }[] = [{ value: "new", label: "New" }, { value: "intermediate", label: "Intermediate" }, { value: "experienced", label: "Experienced" }];

function weekStart(ms: number, first: number) {
  const d = new Date(ms); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() - first + 7) % 7));
  return d.getTime();
}

export function YouScreen() {
  const { c } = useTheme();
  const { top } = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { t } = useVoice();
  const { name: authName, email } = useAccount();
  const { prefs, update } = useUserPrefs();
  const today = useEngine("today.get", {}).data;
  const hist = useEngine("history.page", { limit: 400 }).data;
  const [editing, setEditing] = useState(false);
  const [nm, setNm] = useState("");
  const [bio, setBio] = useState("");
  const displayName = prefs.displayName || authName || "You";
  const safe = (fn: () => void) => { try { fn(); } catch (e) { toast(errMsg(e)); } };

  const bars = useMemo(() => {
    const first = 1;
    const thisWeek = weekStart(Date.now(), first);
    const counts = new Map<number, number>();
    for (const r of hist?.rows ?? []) { const w = weekStart(r.startedAt, first); counts.set(w, (counts.get(w) ?? 0) + 1); }
    const out: { key: string; v: number; label: string }[] = [];
    for (let i = WEEKS - 1; i >= 0; i--) {
      const w = weekStart(thisWeek - i * WEEK_MS + WEEK_MS / 2, first);
      out.push({ key: String(w), v: counts.get(w) ?? 0, label: `Week of ${new Date(w).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` });
    }
    return out;
  }, [hist]);

  const dash = [
    { label: "Exercises", icon: Barbell, href: "/plan" }, { label: "Statistics", icon: ChartBar, href: "/progress" },
    { label: "Measures", icon: Ruler, href: "/measures" }, { label: "Calendar", icon: CalendarDots, href: "/calendar" },
  ];
  const recent = (hist?.rows ?? []).slice(0, 5);

  return (
    <ScrollView testID="screen-you" style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ paddingTop: top + 16, paddingHorizontal: 20, paddingBottom: 32, gap: 16 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Pill testID="you-tab-profile" label="Profile" on onPress={() => {}} />
        <Pill testID="you-tab-settings" label="Settings" on={false} onPress={() => router.push("/settings" as never)} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text variant="title" accessibilityRole="header">Profile</Text>
        <IconButton testID="you-settings" icon={GearSix} label="Settings" tone="filled" onPress={() => router.push("/settings" as never)} />
      </View>

      <Block>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <View style={{ width: 56, height: 56, borderRadius: radius.sm, backgroundColor: c.accent, alignItems: "center", justifyContent: "center" }}>
            <Text variant="title" style={{ color: c.onAccent }}>{(displayName[0] ?? "?").toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            {editing ? (
              <TextInput testID="profile-name-input" accessibilityLabel="Name" value={nm} onChangeText={setNm} maxLength={60} autoFocus
                style={{ minHeight: 48, fontSize: 17, fontFamily: fontFamily.semibold, color: c.text, backgroundColor: c.hover, borderRadius: radius.sm, paddingHorizontal: 12 }} />
            ) : (
              <Text variant="heading" numberOfLines={1} testID="profile-name">{displayName}</Text>
            )}
            {email ? <Text variant="label" tone="secondary" numberOfLines={1} testID="profile-email">{email}</Text> : null}
          </View>
          {editing ? (
            <View style={{ flexDirection: "row" }}>
              <IconButton testID="profile-name-save" icon={Check} label="Save name" onPress={() => { safe(() => update({ displayName: nm.trim() || null, bio: bio.trim() || null })); setEditing(false); }} />
              <IconButton icon={X} label="Cancel editing" onPress={() => setEditing(false)} />
            </View>
          ) : <IconButton testID="profile-name-edit" icon={PencilSimple} label="Edit profile" onPress={() => { setNm(prefs.displayName ?? ""); setBio(prefs.bio ?? ""); setEditing(true); }} />}
        </View>
        {editing ? (
          <TextInput testID="profile-bio-input" accessibilityLabel="Bio" placeholder="A line about your training" placeholderTextColor={c.text2} value={bio} onChangeText={setBio} multiline maxLength={200}
            style={{ minHeight: 72, fontSize: 17, fontFamily: fontFamily.regular, color: c.text, backgroundColor: c.hover, borderRadius: radius.sm, padding: 12, textAlignVertical: "top" }} />
        ) : prefs.bio ? <Text testID="profile-bio" tone="secondary">{prefs.bio}</Text> : null}
      </Block>

      <Block testID="goal-fields">
        <View style={{ flexDirection: "row", alignItems: "center", marginVertical: -12 }}>
          <Text variant="label" weight="semibold">Goal</Text>
          <InfoNote testID="goal-info" title="Goal" lines={["Optional. Weight-rate notes only appear when your goal is cut or bulk."]} />
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {GOALS.map((g) => <Chip key={g.value} label={g.label} selected={prefs.goal === g.value} onPress={() => safe(() => update({ goal: prefs.goal === g.value ? null : g.value }))} />)}
        </View>
        <Text variant="label" weight="semibold">Training experience</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {STATUSES.map((g) => <Chip key={g.value} label={g.label} selected={prefs.trainingStatus === g.value} onPress={() => safe(() => update({ trainingStatus: prefs.trainingStatus === g.value ? null : g.value }))} />)}
        </View>
      </Block>

      <View style={{ flexDirection: "row", gap: 12 }}>
        <Block style={{ flex: 1 }}>
          <Text variant="caption" tone="secondary" weight="semibold" style={{ letterSpacing: 1.3 }}>WORKOUTS</Text>
          <Text variant="numLg" testID="workout-count">{today?.sessionCount ?? hist?.total ?? 0}</Text>
        </Block>
        <Block style={{ flex: 1 }}>
          <Text variant="caption" tone="secondary" weight="semibold" style={{ letterSpacing: 1.3 }}>STREAK</Text>
          <Text variant="numLg" testID="streak-weeks">{today?.streakWeeks ?? 0}<Text variant="label" tone="secondary"> wk</Text></Text>
        </Block>
      </View>

      <Block>
        <Text variant="label" weight="semibold">Workouts per week</Text>
        <BarChart testID="activity-bars" label="Workouts per week" bars={bars} height={96} format={(v) => `${v} workout${v === 1 ? "" : "s"}`} />
      </Block>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {dash.map((d) => (
          <Pressable key={d.label} testID={`dash-${d.label.toLowerCase()}`} accessibilityRole="button" accessibilityLabel={d.label} onPress={() => router.push(d.href as never)}
            style={({ pressed }) => ({ width: "48.5%", minHeight: 56, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, borderRadius: radius.md, backgroundColor: pressed ? c.active : c.secondary })}>
            <d.icon size={22} color={c.text} />
            <Text variant="bodyStrong">{d.label}</Text>
          </Pressable>
        ))}
      </View>

      <Block testID="recent-workouts">
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text variant="label" weight="semibold">Recent workouts</Text>
          <Pressable testID="recent-view-all" accessibilityRole="button" accessibilityLabel="View all workouts" onPress={() => router.push("/history" as never)} style={{ minHeight: 44, justifyContent: "center" }}>
            <Text variant="label" tone="accent" weight="semibold">View all</Text>
          </Pressable>
        </View>
        {recent.length === 0 ? <Text tone="secondary" style={{ textAlign: "center" }} testID="recent-empty">{t("No sessions yet. Start one from Today.", "No sessions yet. The frog refuses to speculate. Start one from Today.")}</Text> : recent.map((s) => (
          <Pressable key={s.id} testID={`profile-recent-${s.id}`} accessibilityRole="button" accessibilityLabel={`${s.title ?? "Workout"}, ${new Date(s.startedAt).toLocaleDateString()}`} onPress={() => router.push(`/history/${s.id}` as never)}
            style={({ pressed }) => [{ minHeight: 52, flexDirection: "row", alignItems: "center", gap: 8 }, pressed && { backgroundColor: c.hover }]}>
            <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>{s.title ?? new Date(s.startedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</Text>
            <Text variant="label" tone="secondary">{new Date(s.startedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</Text>
            <CaretRight size={18} color={c.text2} />
          </Pressable>
        ))}
      </Block>

      <LinkButton testID="you-rules" label="How Frog decides" onPress={() => router.push("/settings/rules" as never)} right={<CaretRight size={20} color={c.text2} />} />
      <LinkButton testID="you-body-log" label="Body log" onPress={() => router.push("/measures" as never)} right={<CaretRight size={20} color={c.text2} />} />
      <LinkButton testID="you-changelog" label="Changelog" onPress={() => router.push("/settings/changelog" as never)} right={<CaretRight size={20} color={c.text2} />} />
    </ScrollView>
  );
}
