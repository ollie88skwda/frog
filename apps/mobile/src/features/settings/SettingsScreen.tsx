"use no memo";
import { plainWords } from "../words";
import Constants from "expo-constants";
import * as Application from "expo-application";
import * as Linking from "expo-linking";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { Barbell, DownloadSimple, Lightbulb, Plus, Scales, UploadSimple, User, X } from "phosphor-react-native";
import { useEffect, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { type WeightUnit } from "../../engine";
import { fontFamily, radius, useTheme } from "../../theme";
import { Button, NavGroup, NavItem, Text, useToast, MenuRow, Page, Switch2 } from "../../ui";
import { AccountSections } from "../auth/AccountSections";
import { useAccount } from "../auth/clerk-safe";
import { SUPPORT_EMAIL } from "../auth/legal-links";
import { ExportSection } from "../export/ExportSection";
import { errMsg } from "../plan/parts";
import { SyncRetryRow } from "./SyncRetryRow";
import { TokensSection } from "../tokens/TokensSection";
import { PREF, setPref, useBoolPref, usePref, useWarmupMethod } from "./device-prefs";
import { evidenceRule } from "./evidence-rules";
import { useUserPrefs } from "./prefs";
import { Field, Section, SegBar } from "./ui";
import { useVoice, type Register } from "./voice";

const COACH_TOGGLES: { label: string; ids: string[]; rule: string }[] = [
  { label: "When to go heavier", ids: ["C2c-progress", "C2c-overshoot"], rule: "C2c" },
  { label: "When a lift is stuck", ids: ["C2c-stall", "C2", "C3"], rule: "C2" },
  { label: "When you miss a goal", ids: ["C1"], rule: "C1" },
  { label: "Too many or too few reps", ids: ["C4", "C5", "C4/C5"], rule: "C4" },
  { label: "Readiness", ids: ["C7", "C9b", "C9d", "C10"], rule: "C7" },
  { label: "Easy weeks and coming back", ids: ["C14", "C15"], rule: "C14" },
  { label: "Sets per muscle each week", ids: ["C11", "C12"], rule: "C11" },
  { label: "Pre-workout carbs", ids: ["C19"], rule: "C19" },
];

type SectionKey = "units" | "workout" | "coach" | "export" | "account" | "help";
const TITLES: Record<SectionKey, string> = { units: "Units and display", workout: "Workout", coach: "Coach", export: "Export your data", account: "Account", help: "Help" };
export const isSettingsSection = (s: unknown): s is SectionKey => typeof s === "string" && Object.hasOwn(TITLES, s);

/** Settings: a short list. Each row opens its own page. */
export function SettingsScreen() {
  const router = useRouter();
  const { prefs } = useUserPrefs();
  const { setting } = useTheme();
  const { email } = useAccount();
  const open = (section: SectionKey) => router.push({ pathname: "/settings/[section]", params: { section } });
  return (
    <Page fallback="/you" title="Settings" testID="screen-settings">
      <SyncRetryRow />
      <NavGroup title="Training">
        <NavItem testID="settings-open-units" icon={Scales} title={TITLES.units} value={`${prefs.weightUnit === "lb" ? "Pounds" : "Kilos"}${setting === "device" ? "" : setting === "day" ? ", Day" : ", Night"}`} onPress={() => open("units")} />
        <NavItem testID="settings-open-workout" icon={Barbell} title={TITLES.workout} onPress={() => open("workout")} />
        <NavItem testID="settings-open-coach" icon={Lightbulb} title={TITLES.coach} value={prefs.coachEnabled ? "On" : "Off"} onPress={() => open("coach")} />
      </NavGroup>
      <NavGroup title="Your data">
        <NavItem testID="settings-import" icon={UploadSimple} title="Import workouts" onPress={() => router.push("/settings/import")} />
        <NavItem testID="settings-open-export" icon={DownloadSimple} title={TITLES.export} onPress={() => open("export")} />
      </NavGroup>
      <NavGroup>
        <NavItem testID="settings-open-account" icon={User} title={TITLES.account} sub={email ?? undefined} onPress={() => open("account")} />
      </NavGroup>
      <Text variant="caption" tone="secondary" testID="app-version" style={{ textAlign: "center" }}>
        Frog {Constants.expoConfig?.version ?? "?"} ({Application.nativeBuildVersion ?? "dev"})
      </Text>
    </Page>
  );
}

/** One page of settings. */
export function SettingsSection({ section }: { section: SectionKey }) {
  return (
    <Page fallback="/you" title={TITLES[section]} testID={`screen-settings-${section}`}>
      {section === "units" ? <UnitsAndDisplay /> : null}
      {section === "workout" ? <WorkoutsSection /> : null}
      {section === "coach" ? <CoachSection /> : null}
      {section === "export" ? <><ExportSection /><TokensSection /></> : null}
      {section === "account" ? <AccountSections /> : null}
      {section === "help" ? <HelpSection /> : null}
    </Page>
  );
}

function UnitsAndDisplay() {
  const toast = useToast();
  const { register, setRegister } = useVoice();
  const { prefs, update } = useUserPrefs();
  const { setting, setSetting } = useTheme();
  const safe = (fn: () => void) => { try { fn(); } catch (e) { toast(errMsg(e)); } };
  const unit = prefs.weightUnit;
  return (
    <>
        <Section title="Units">
          <Field label="Weight">
            <SegBar prefix="settings-units" value={unit} onChange={(v: WeightUnit) => safe(() => update({ weightUnit: v }))} options={[{ value: "lb", label: "lb" }, { value: "kg", label: "kg" }]} />
          </Field>
          <Field label="Distance">
            <SegBar prefix="settings-distance-unit" value={prefs.distanceUnit} onChange={(v) => safe(() => update({ distanceUnit: v }))} options={[{ value: "mi", label: "mi" }, { value: "km", label: "km" }]} />
          </Field>
          <Field label="Body measurements">
            <SegBar prefix="settings-measurement-unit" value={prefs.measurementUnit} onChange={(v) => safe(() => update({ measurementUnit: v }))} options={[{ value: "in", label: "in" }, { value: "cm", label: "cm" }]} />
          </Field>
        </Section>
        <Section title="Display">
          <Field label="Appearance">
            <SegBar prefix="settings-appearance" value={setting} onChange={(m) => { setSetting(m); setPref(PREF.mode, m); }} options={[{ value: "device", label: "Device" }, { value: "day", label: "Day" }, { value: "night", label: "Night" }]} />
          </Field>
        </Section>

        <Section title="How Frog talks">
            <SegBar prefix="settings-voice" value={register} onChange={(v: Register) => setRegister(v)} options={[{ value: "human", label: "Human" }, { value: "frog", label: "Frog" }, { value: "ultra", label: "Ultrafrog" }]} />
        </Section>
    </>
  );
}

function CoachSection() {
  const router = useRouter();
  const toast = useToast();
  const { prefs, update } = useUserPrefs();
  const safe = (fn: () => void) => { try { fn(); } catch (e) { toast(errMsg(e)); } };
  return (
    <>
      <NavGroup>
        <Switch2 testID="coach-enabled" label="Coach suggestions" value={prefs.coachEnabled} onChange={(v) => safe(() => update({ coachEnabled: v }))} />
        <Switch2 testID="evidence-labels" label="Evidence labels" value={prefs.showEvidenceLabels} onChange={(v) => safe(() => update({ showEvidenceLabels: v }))} />
      </NavGroup>
      {prefs.coachEnabled ? (
        <NavGroup title="Suggest">
          {COACH_TOGGLES.map((g) => {
            const off = new Set(prefs.coachRulesOff);
            return (
              <Switch2 key={g.label} testID={`coach-rule-${g.rule}`} label={g.label} value={!g.ids.some((id) => off.has(id))}
                onChange={(on) => safe(() => { const next = new Set(off); for (const id of g.ids) { if (on) next.delete(id); else next.add(id); } update({ coachRulesOff: [...next] }); })} />
            );
          })}
        </NavGroup>
      ) : null}
      <NavGroup>
        <NavItem testID="coach-how" title="How Frog decides" onPress={() => router.push("/settings/rules")} />
      </NavGroup>
    </>
  );
}

function HelpSection() {
  const router = useRouter();
  const version = `${Constants.expoConfig?.version ?? "?"} (${Application.nativeBuildVersion ?? "dev"})`;
  return (
    <NavGroup>
      <NavItem testID="report-problem" title="Report a problem" onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Frog ${version} problem`)}`)} />
      <NavItem testID="support-link" title="Support" onPress={() => router.push("/settings/support" as never)} />
      <NavItem testID="privacy-link" title="Privacy policy" onPress={() => router.push("/settings/privacy" as never)} />
    </NavGroup>
  );
}

function WorkoutsSection() {
  const { prefs, update } = useUserPrefs();
  const toast = useToast();
  const [widget, setWidget] = useBoolPref(PREF.widgetLogging, true);
  const [smart, setSmart] = useBoolPref(PREF.smartSupersetScroll, true);
  const [livePr, setLivePr] = useBoolPref(PREF.livePrBanner, true);
  const [awake, setAwake] = useBoolPref(PREF.keepAwake, false);
  const safe = (fn: () => void) => { try { fn(); } catch (e) { toast(errMsg(e)); } };
  return (
    <>
      <RestSection />
      <Section title="Logging">
        <Switch2 first testID="widget-logging" label="Show sets on the lock screen" value={widget} onChange={setWidget} />
        <Field label="Last time's numbers come from">
          <SegBar prefix="previous-scope" value={prefs.previousValuesScope} onChange={(v) => safe(() => update({ previousValuesScope: v }))} options={[{ value: "any", label: "Any workout" }, { value: "routine", label: "Same routine" }]} />
        </Field>
        <Switch2 testID="smart-scroll" label="Jump between paired exercises" value={smart} onChange={setSmart} />
        <Switch2 testID="live-pr" label="Show new records while training" value={livePr} onChange={setLivePr} />
        <Switch2 testID="keep-awake" label="Keep screen awake" value={awake} onChange={setAwake} />
      </Section>
      <Section title="Warm-ups">
        <WarmupEditor />
      </Section>
      <Section title="Stats and library">
        <Switch2 first testID="warmups-stats" label="Count warm-ups in stats" value={prefs.includeWarmupsInStats} onChange={(v) => safe(() => update({ includeWarmupsInStats: v }))} />
        <Field label="Group exercises by">
          <SegBar prefix="exercise-grouping" value={prefs.exerciseGrouping} onChange={(v) => safe(() => update({ exerciseGrouping: v }))} options={[{ value: "joint_action", label: "Movement" }, { value: "region", label: "Body part" }]} />
        </Field>
      </Section>
    </>
  );
}

/** Rest reminder and the permission it needs, in one place. */
function RestSection() {
  const toast = useToast();
  const [rest, setRest] = usePref(PREF.restReminderSec, "0");
  const [granted, setGranted] = useState<boolean | null>(null);
  useEffect(() => { void Notifications.getPermissionsAsync().then((p) => setGranted(p.granted)); }, []);
  const allow = async () => {
    const p = await Notifications.requestPermissionsAsync();
    setGranted(p.granted);
    if (!p.granted) toast("Allow notifications for Frog in iPhone Settings.");
  };
  async function test() {
    await Notifications.scheduleNotificationAsync({ content: { title: "Frog", body: "Rest is over. Test notification." }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 3 } });
    toast("Sent. It arrives in 3 seconds.");
  }
  return (
    <Section title="Rest">
      <Field label="Rest reminder" note={granted === false && rest !== "0" ? "Notifications are off. Allow them for Frog in iPhone Settings." : undefined}>
        <SegBar prefix="rest-reminder" value={rest} onChange={(v) => { setRest(v); if (v !== "0") void allow(); }} options={[{ value: "0", label: "Off" }, { value: "90", label: "1:30" }, { value: "120", label: "2:00" }, { value: "180", label: "3:00" }]} />
      </Field>
      {granted == null ? null : granted
        ? <Button testID="notif-test" label="Send test" kind="ghost" full onPress={() => void test()} />
        : <Button testID="notif-request" label="Allow notifications" kind="ghost" full onPress={() => void allow()} />}
    </Section>
  );
}

function WarmupEditor() {
  const { c } = useTheme();
  const { method, isCustom, set, reset } = useWarmupMethod();
  const toast = useToast();
  const withUndo = (message: string, change: () => void) => { const before = method; change(); toast(message, () => set(before)); };
  const num = (v: string, f: (n: number) => void) => { const n = Number(v.replace(/[^0-9.]/g, "")); if (Number.isFinite(n)) f(n); };
  const field = { minHeight: 48, width: 72, borderRadius: radius.sm, paddingHorizontal: 12, fontSize: 17, fontFamily: fontFamily.medium, fontVariant: ["tabular-nums" as const], color: c.text, backgroundColor: c.hover, textAlign: "center" as const };
  return (
    <View style={{ gap: 8 }} testID="warmup-editor">
      {method.map((s, i) => (
        <View key={`${i}`} testID={`warmup-step-${i}`} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <TextInput accessibilityLabel={`Step ${i + 1} percent`} testID={`warmup-step-${i}-pct`} keyboardType="number-pad" value={String(Math.round(s.pct * 100))} style={field}
            onChangeText={(v) => num(v, (n) => set(method.map((m, j) => (j === i ? { ...m, pct: Math.min(100, n) / 100 } : m))))} />
          <Text tone="secondary">% ×</Text>
          <TextInput accessibilityLabel={`Step ${i + 1} reps`} testID={`warmup-step-${i}-reps`} keyboardType="number-pad" value={String(s.reps)} style={field}
            onChangeText={(v) => num(v, (n) => set(method.map((m, j) => (j === i ? { ...m, reps: Math.round(n) } : m))))} />
          <Text tone="secondary" style={{ flex: 1 }}>reps</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Remove step" testID={`warmup-remove-${i}`} onPress={() => withUndo("Step removed", () => set(method.filter((_, j) => j !== i)))} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <X size={22} color={c.text} />
          </Pressable>
        </View>
      ))}
      <Button testID="warmup-add-step" label="Add step" kind="ghost" icon={<Plus size={20} color={c.text} />} onPress={() => set([...method, { pct: 0.5, reps: 5 }])} />
      {isCustom ? <Button testID="warmup-reset" label="Reset to default" kind="ghost" onPress={() => withUndo("Warm-up steps reset", reset)} /> : null}
    </View>
  );
}

