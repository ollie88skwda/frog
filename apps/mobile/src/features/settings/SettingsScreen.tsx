"use no memo";
import { plainWords } from "../words";
import Constants from "expo-constants";
import * as Application from "expo-application";
import * as Linking from "expo-linking";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { Barbell, Bell, CaretRight, DownloadSimple, Lightbulb, Plus, Scales, Trophy, UploadSimple, User, X } from "phosphor-react-native";
import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { type WeightUnit } from "../../engine";
import { fontFamily, radius, useTheme } from "../../theme";
import { Button, NavGroup, NavItem, Text, useToast } from "../../ui";
import { DeleteAccountSection, SignOutSection } from "../auth/AccountSections";
import { useAccount } from "../auth/clerk-safe";
import { LEGAL } from "../auth/legal-links";
import { ExportSection } from "../export/ExportSection";
import { errMsg } from "../plan/parts";
import { SyncRetryRow } from "./SyncRetryRow";
import { TokensSection } from "../tokens/TokensSection";
import { PREF, setPref, useBoolPref, usePref, useWarmupMethod } from "./device-prefs";
import { evidenceRule } from "./evidence-rules";
import { useUserPrefs } from "./prefs";
import { Field, LinkButton, Section, SegBar, Switch2, SubPage } from "./ui";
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

type SectionKey = "units" | "workout" | "coach" | "notifications" | "export" | "account" | "help";
const TITLES: Record<SectionKey, string> = { units: "Units and display", workout: "Workout", coach: "Coach", notifications: "Notifications", export: "Export and access", account: "Account", help: "Help and privacy" };
export const isSettingsSection = (s: unknown): s is SectionKey => typeof s === "string" && Object.hasOwn(TITLES, s);

/** Settings: a short list. Each row opens its own page. */
export function SettingsScreen() {
  const router = useRouter();
  const { prefs } = useUserPrefs();
  const { setting } = useTheme();
  const { email } = useAccount();
  const open = (section: SectionKey) => router.push({ pathname: "/settings/[section]", params: { section } });
  return (
    <SubPage title="Settings" testID="screen-settings">
      <SyncRetryRow />
      <NavGroup title="Training">
        <NavItem testID="settings-open-units" icon={Scales} title={TITLES.units} value={`${prefs.weightUnit}, ${setting === "device" ? "auto" : setting}`} onPress={() => open("units")} />
        <NavItem testID="settings-open-workout" icon={Barbell} title={TITLES.workout} sub="Rest, lock screen, warm-ups" onPress={() => open("workout")} />
        <NavItem testID="settings-open-coach" icon={Lightbulb} title={TITLES.coach} value={prefs.coachEnabled ? "On" : "Off"} onPress={() => open("coach")} />
        <NavItem testID="settings-open-notifications" icon={Bell} title={TITLES.notifications} onPress={() => open("notifications")} />
      </NavGroup>
      <NavGroup title="Your data">
        <NavItem testID="settings-import" icon={UploadSimple} title="Import workouts" sub="From Hevy, Strong, Fitbod, a file or text" onPress={() => router.push("/settings/import")} />
        <NavItem testID="settings-open-export" icon={DownloadSimple} title={TITLES.export} sub="Files, and access for your own tools" onPress={() => open("export")} />
        <NavItem testID="settings-records" icon={Trophy} title="Share your records" onPress={() => router.push("/settings/records")} />
      </NavGroup>
      <NavGroup title="Account">
        <NavItem testID="settings-open-account" icon={User} title="Sign out or delete account" sub={email ?? undefined} onPress={() => open("account")} />
      </NavGroup>
      <Text variant="caption" tone="secondary" testID="app-version" style={{ textAlign: "center" }}>
        Frog {Constants.expoConfig?.version ?? "?"} ({Application.nativeBuildVersion ?? "dev"})
      </Text>
    </SubPage>
  );
}

/** One page of settings. */
export function SettingsSection({ section }: { section: SectionKey }) {
  return (
    <SubPage title={TITLES[section]} testID={`screen-settings-${section}`}>
      {section === "units" ? <UnitsAndDisplay /> : null}
      {section === "workout" ? <WorkoutsSection /> : null}
      {section === "coach" ? <CoachSection /> : null}
      {section === "notifications" ? <NotificationsSection /> : null}
      {section === "export" ? <><ExportSection /><TokensSection /></> : null}
      {section === "account" ? <><SignOutSection /><DeleteAccountSection /></> : null}
      {section === "help" ? <HelpSection /> : null}
    </SubPage>
  );
}

function UnitsAndDisplay() {
  const toast = useToast();
  const { t, register, setRegister } = useVoice();
  const { prefs, update } = useUserPrefs();
  const { setting, setSetting } = useTheme();
  const safe = (fn: () => void) => { try { fn(); } catch (e) { toast(errMsg(e)); } };
  const unit = prefs.weightUnit;
  return (
    <>
        <Section title="Units" hint="Saved to your account, so every device matches. Display only. Data is stored in kg, meters and cm.">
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
          <Field label="Appearance" hint="Device follows your phone's Day or Night setting.">
            <SegBar prefix="settings-appearance" value={setting} onChange={(m) => { setSetting(m); setPref(PREF.mode, m); }} options={[{ value: "device", label: "Device" }, { value: "day", label: "Day" }, { value: "night", label: "Night" }]} />
          </Field>
        </Section>

        <Section title="Voice" hint={t("How the app talks. The numbers never change.", "How the frog talks. The numbers never change.")}>
          <Field label="How Frog talks">
            <SegBar prefix="settings-voice" value={register} onChange={(v: Register) => setRegister(v)} options={[{ value: "human", label: "Human" }, { value: "frog", label: "Frog" }, { value: "ultra", label: "Ultrafrog" }]} />
          </Field>
        </Section>
    </>
  );
}

function CoachSection() {
  const toast = useToast();
  const { prefs, update } = useUserPrefs();
  const safe = (fn: () => void) => { try { fn(); } catch (e) { toast(errMsg(e)); } };
  return (
        <Section hint="Suggestions show in Progress, under Coach. They never change your weights.">
          <Switch2 testID="coach-enabled" label="Coach suggestions" sub="Turns every rule below on or off." value={prefs.coachEnabled} onChange={(v) => safe(() => update({ coachEnabled: v }))} />
          <Switch2 testID="evidence-labels" label="Evidence labels" sub="Show how strong the evidence is next to a suggestion." value={prefs.showEvidenceLabels} onChange={(v) => safe(() => update({ showEvidenceLabels: v }))} />
          {prefs.coachEnabled ? COACH_TOGGLES.map((g) => {
            const off = new Set(prefs.coachRulesOff);
            return (
              <Switch2 key={g.label} testID={`coach-rule-${g.rule}`} label={g.label} sub={plainWords(evidenceRule(g.rule)?.plain ?? "")} value={!g.ids.some((id) => off.has(id))}
                onChange={(on) => safe(() => { const next = new Set(off); for (const id of g.ids) { if (on) next.delete(id); else next.add(id); } update({ coachRulesOff: [...next] }); })} />
            );
          }) : null}
        </Section>
  );
}

function HelpSection() {
  const router = useRouter();
  const { c } = useTheme();
  return (
    <>
        <Section title="Report a problem">
          <LinkButton testID="report-problem" label="Something wrong?" onPress={() => void Linking.openURL(`${LEGAL.issues}?title=${encodeURIComponent("Frog: ")}`)} />
          <Text variant="caption" tone="secondary">Opens a GitHub issue form. Don't paste personal data.</Text>
        </Section>
        <Section title="Privacy and support">
          <LinkButton testID="privacy-link" label="Privacy policy" onPress={() => router.push("/settings/privacy" as never)} right={<CaretRight size={20} color={c.text2} />} />
          <LinkButton testID="support-link" label="Support" onPress={() => router.push("/settings/support" as never)} right={<CaretRight size={20} color={c.text2} />} />
        </Section>
    </>
  );
}

function WorkoutsSection() {
  const { prefs, update } = useUserPrefs();
  const toast = useToast();
  const [rest, setRest] = usePref(PREF.restReminderSec, "0");
  const [denied, setDenied] = useState(false);
  const [widget, setWidget] = useBoolPref(PREF.widgetLogging, true);
  const [smart, setSmart] = useBoolPref(PREF.smartSupersetScroll, true);
  const [livePr, setLivePr] = useBoolPref(PREF.livePrBanner, true);
  const [awake, setAwake] = useBoolPref(PREF.keepAwake, false);
  const safe = (fn: () => void) => { try { fn(); } catch (e) { toast(errMsg(e)); } };
  return (
    <Section>
      <Field label="Rest reminder" hint="A notification when your rest between sets is over, so you can put the phone down. Runs on the device only." note={denied ? "Allow notifications for Frog in iPhone Settings." : undefined}>
        <SegBar prefix="rest-reminder" value={rest} onChange={async (v) => {
          setRest(v);
          if (v !== "0") { const p = await Notifications.requestPermissionsAsync(); setDenied(!p.granted); } else setDenied(false);
        }} options={[{ value: "0", label: "Off" }, { value: "90", label: "1:30" }, { value: "120", label: "2:00" }, { value: "180", label: "3:00" }]} />
      </Field>
      <Switch2 testID="widget-logging" label="Log from lock screen" sub="While a workout is open, the lock screen, Dynamic Island and the Frog widget show your next set with a Log button. Sets logged there sync when Frog next opens." value={widget} onChange={setWidget} />
      <Field label="Last time's numbers come from">
        <SegBar prefix="previous-scope" value={prefs.previousValuesScope} onChange={(v) => safe(() => update({ previousValuesScope: v }))} options={[{ value: "any", label: "Any workout" }, { value: "routine", label: "Same routine" }]} />
      </Field>
      <Field label="Group exercises by">
        <SegBar prefix="exercise-grouping" value={prefs.exerciseGrouping} onChange={(v) => safe(() => update({ exerciseGrouping: v }))} options={[{ value: "joint_action", label: "Movement" }, { value: "region", label: "Body part" }]} />
      </Field>
      <Switch2 testID="warmups-stats" label="Count warm-ups in stats" value={prefs.includeWarmupsInStats} onChange={(v) => safe(() => update({ includeWarmupsInStats: v }))} />
      <Switch2 testID="smart-scroll" label="Jump between paired lifts" sub="After a set in a superset, go to the other lift." value={smart} onChange={setSmart} />
      <Switch2 testID="live-pr" label="Show new records while training" value={livePr} onChange={setLivePr} />
      <Switch2 testID="keep-awake" label="Keep screen awake" sub="While a workout is open." value={awake} onChange={setAwake} />
      <WarmupEditor />
    </Section>
  );
}

function WarmupEditor() {
  const { c } = useTheme();
  const { method, isCustom, set, reset } = useWarmupMethod();
  const num = (v: string, f: (n: number) => void) => { const n = Number(v.replace(/[^0-9.]/g, "")); if (Number.isFinite(n)) f(n); };
  const field = { minHeight: 48, width: 72, borderRadius: radius.sm, paddingHorizontal: 12, fontSize: 17, fontFamily: fontFamily.medium, fontVariant: ["tabular-nums" as const], color: c.text, backgroundColor: c.hover, textAlign: "center" as const };
  return (
    <View style={{ gap: 8 }} testID="warmup-editor">
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text variant="label" weight="semibold">Warm-up method</Text>
        {isCustom ? <Button testID="warmup-reset" label="Reset to default" kind="ghost" onPress={reset} /> : null}
      </View>
      <Text variant="caption" tone="secondary">The steps Warm-up adds during a workout, as a share of your working weight.</Text>
      {method.map((s, i) => (
        <View key={`${i}`} testID={`warmup-step-${i}`} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <TextInput accessibilityLabel={`Step ${i + 1} percent`} testID={`warmup-step-${i}-pct`} keyboardType="number-pad" value={String(Math.round(s.pct * 100))} style={field}
            onChangeText={(v) => num(v, (n) => set(method.map((m, j) => (j === i ? { ...m, pct: Math.min(100, n) / 100 } : m))))} />
          <Text tone="secondary">% ×</Text>
          <TextInput accessibilityLabel={`Step ${i + 1} reps`} testID={`warmup-step-${i}-reps`} keyboardType="number-pad" value={String(s.reps)} style={field}
            onChangeText={(v) => num(v, (n) => set(method.map((m, j) => (j === i ? { ...m, reps: Math.round(n) } : m))))} />
          <Text tone="secondary" style={{ flex: 1 }}>reps</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Remove step" testID={`warmup-remove-${i}`} onPress={() => set(method.filter((_, j) => j !== i))} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <X size={22} color={c.text} />
          </Pressable>
        </View>
      ))}
      <Button testID="warmup-add-step" label="Add step" kind="ghost" icon={<Plus size={20} color={c.text} />} onPress={() => set([...method, { pct: 0.5, reps: 5 }])} />
    </View>
  );
}

function NotificationsSection() {
  const toast = useToast();
  const [status, setStatus] = useState<string | null>(null);
  async function request() {
    const p = await Notifications.requestPermissionsAsync();
    setStatus(p.granted ? "granted" : "denied");
  }
  async function test() {
    const p = await Notifications.getPermissionsAsync();
    if (!p.granted) { setStatus("denied"); toast("Turn on notifications first."); return; }
    await Notifications.scheduleNotificationAsync({ content: { title: "Frog", body: "Rest is over. Test notification." }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 3 } });
    toast("Sent. It arrives in 3 seconds.");
  }
  return (
    <Section hint="Rest reminders are local to this phone. Nothing is sent to a server.">
      <Text variant="label" tone="secondary" testID="notif-status">{status === "granted" ? "Notifications are on." : status === "denied" ? "Notifications are off. Turn them on in iPhone Settings, Notifications, Frog." : "Not checked yet."}</Text>
      <LinkButton testID="notif-request" label="Allow notifications" onPress={() => void request()} />
      <LinkButton testID="notif-test" label="Send test" onPress={() => void test()} />
    </Section>
  );
}
