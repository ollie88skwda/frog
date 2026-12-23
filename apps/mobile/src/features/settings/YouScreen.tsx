"use no memo";
import { useRouter } from "expo-router";
import { Barbell, BookOpen, CalendarDots, Check, ClockCounterClockwise, GearSix, ListChecks, PencilSimple, Question, Ruler, Sparkle, X } from "phosphor-react-native";
import { useState } from "react";
import { ScrollView, TextInput, View } from "react-native";
import { type Goal, type TrainingStatus, useEngine } from "../../engine";
import { TAB_BAR_CLEAR, fontFamily, radius, useTheme } from "../../theme";
import { Chip, Header, IconButton, NavGroup, NavItem, Text, useToast } from "../../ui";
import { InfoNote } from "../lessons/InfoTip";
import { useAccount } from "../auth/clerk-safe";
import { errMsg } from "../plan/parts";
import { useUserPrefs } from "./prefs";
import { useChangelogUnseen } from "./changelog-unseen";
import { Block } from "./ui";

const GOALS: { value: Goal; label: string }[] = [{ value: "build", label: "Build" }, { value: "cut", label: "Cut" }, { value: "bulk", label: "Bulk" }, { value: "maintain", label: "Maintain" }];
const STATUSES: { value: TrainingStatus; label: string }[] = [{ value: "new", label: "New" }, { value: "intermediate", label: "Intermediate" }, { value: "experienced", label: "Experienced" }];

export function YouScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const { name: authName, email } = useAccount();
  const { prefs, update } = useUserPrefs();
  const unseen = useChangelogUnseen();
  const today = useEngine("today.get", {}).data;
  const machines = useEngine("machine.list", {}).data ?? [];
  const [editing, setEditing] = useState(false);
  const [nm, setNm] = useState("");
  const [bio, setBio] = useState("");
  const displayName = prefs.displayName || authName || "You";
  const safe = (fn: () => void) => { try { fn(); } catch (e) { toast(errMsg(e)); } };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
    <Header title="You" />
    <ScrollView testID="screen-you" style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 8, paddingHorizontal: 20, paddingBottom: 32 + TAB_BAR_CLEAR, gap: 24 }}>
      <Block>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          <View style={{ width: 56, height: 56, borderRadius: radius.sm, backgroundColor: c.accent, alignItems: "center", justifyContent: "center" }}>
            <Text variant="title" maxFontSizeMultiplier={1} style={{ color: c.onAccent }}>{(displayName[0] ?? "?").toUpperCase()}</Text>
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
        {editing ? (
          <View testID="goal-fields" style={{ gap: 12 }}>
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
          </View>
        ) : null}
      </Block>

      <NavGroup title="Training">
        <NavItem testID="you-history" icon={ClockCounterClockwise} title="History" value={today ? `${today.sessionCount} workout${today.sessionCount === 1 ? "" : "s"}` : undefined} onPress={() => router.push("/history")} />
        <NavItem testID="you-calendar" icon={CalendarDots} title="Calendar and streak" value={today?.streakWeeks ? `${today.streakWeeks} wk` : undefined} onPress={() => router.push("/calendar")} />
        <NavItem testID="you-body-log" icon={Ruler} title="Body measurements" onPress={() => router.push("/measures")} />
      </NavGroup>
      <NavGroup title="Gym setup">
        <NavItem testID="you-machines" icon={Barbell} title="Machines" value={machines.length ? String(machines.length) : undefined} onPress={() => router.push("/machines")} />
        <NavItem testID="you-metrics" icon={ListChecks} title="What you track" sub="Sleep, stress and your own fields" onPress={() => router.push("/metrics")} />
      </NavGroup>
      <NavGroup title="App">
        <NavItem testID="you-settings" icon={GearSix} title="Settings" onPress={() => router.push("/settings")} />
        <NavItem testID="you-rules" icon={BookOpen} title="How Frog decides" onPress={() => router.push("/settings/rules")} />
        <NavItem testID="you-changelog" icon={Sparkle} title="What's new" dot={unseen} onPress={() => router.push("/settings/changelog")} />
        <NavItem testID="you-help" icon={Question} title="Help and privacy" onPress={() => router.push({ pathname: "/settings/[section]", params: { section: "help" } })} />
      </NavGroup>
    </ScrollView>
    </View>
  );
}
