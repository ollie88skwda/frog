"use no memo";
import { useRouter } from "expo-router";
import { Barbell, BookOpen, CalendarDots, ClockCounterClockwise, GearSix, ListChecks, Question, Ruler, Sparkle, UploadSimple } from "phosphor-react-native";
import { ScrollView, View } from "react-native";
import { useEngine } from "../../engine";
import { doneCount } from "../today/count";
import { TAB_BAR_CLEAR, radius, useTheme } from "../../theme";
import { Button, Header, NavGroup, NavItem, Text } from "../../ui";
import { useAccount } from "../auth/clerk-safe";
import { useUserPrefs } from "./prefs";
import { useChangelogUnseen } from "./changelog-unseen";
import { GOALS, STATUSES } from "./EditProfileScreen";
import { Block } from "./ui";

export function YouScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const { name: authName, email } = useAccount();
  const { prefs } = useUserPrefs();
  const unseen = useChangelogUnseen();
  const today = useEngine("today.get", {}).data;
  const machines = useEngine("machine.list", {}).data ?? [];
  const displayName = prefs.displayName || authName || "You";
  const about = [GOALS.find((g) => g.value === prefs.goal), STATUSES.find((g) => g.value === prefs.trainingStatus)].map((x) => x?.label).filter(Boolean);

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
            <Text variant="heading" numberOfLines={2} testID="profile-name">{displayName}</Text>
            {email ? <Text variant="label" tone="secondary" numberOfLines={2} testID="profile-email">{email}</Text> : null}
          </View>
        </View>
        {prefs.bio ? <Text testID="profile-bio" tone="secondary">{prefs.bio}</Text> : null}
        {about.length ? <Text testID="profile-goal" variant="label" tone="secondary">{about.join(" · ")}</Text> : null}
        <Button testID="profile-edit" label="Edit" kind="ghost" full accessibilityLabel="Edit profile" onPress={() => router.push("/settings/profile" as never)} />
      </Block>

      <NavGroup title="Training">
        <NavItem testID="you-history" icon={ClockCounterClockwise} title="History" value={today ? `${doneCount(today)} workout${doneCount(today) === 1 ? "" : "s"}` : undefined} onPress={() => router.push("/history")} />
        <NavItem testID="you-import" icon={UploadSimple} title="Import workouts" onPress={() => router.push("/settings/import")} />
        <NavItem testID="you-calendar" icon={CalendarDots} title="Calendar" value={today?.streakWeeks ? `${today.streakWeeks} wk` : undefined} onPress={() => router.push("/calendar")} />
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
        <NavItem testID="you-help" icon={Question} title="Help" onPress={() => router.push({ pathname: "/settings/[section]", params: { section: "help" } })} />
      </NavGroup>
    </ScrollView>
    </View>
  );
}
