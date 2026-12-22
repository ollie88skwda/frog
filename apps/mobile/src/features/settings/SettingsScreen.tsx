"use no memo";
import Constants from "expo-constants";
import * as Application from "expo-application";
import * as Linking from "expo-linking";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { CaretRight, Plus, X } from "phosphor-react-native";
import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { type WeightUnit, useEngine } from "../../engine";
import { fontFamily, radius, useTheme } from "../../theme";
import { Button, Text, useToast } from "../../ui";
import { DeleteAccountSection, SignOutSection } from "../auth/AccountSections";
import { LEGAL } from "../auth/legal-links";
import { ExportSection } from "../export/ExportSection";
import { errMsg } from "../plan/parts";
import { SyncRetryRow } from "./SyncRetryRow";
import { TokensSection } from "../tokens/TokensSection";
import { CHANGELOG_LATEST } from "./changelog-latest";
import { PREF, getPref, setPref, useBoolPref, usePref, useWarmupMethod } from "./device-prefs";
import { evidenceRule } from "./evidence-rules";
import { useUserPrefs } from "./prefs";
import { Field, Group, LinkButton, Section, SegBar, Switch2, SubPage } from "./ui";
import { useVoice, type Register } from "./voice";

const COACH_TOGGLES: { label: string; ids: string[]; rule: string }[] = [
  { label: "Load progression", ids: ["C2c-progress", "C2c-overshoot"], rule: "C2c" },
  { label: "Stall check", ids: ["C2c-stall", "C2", "C3"], rule: "C2" },
  { label: "Missed-target notes", ids: ["C1"], rule: "C1" },
  { label: "Rep-target drift", ids: ["C4", "C5", "C4/C5"], rule: "C4" },
  { label: "Readiness", ids: ["C7", "C9b", "C9d", "C10"], rule: "C7" },
  { label: "Deload and restart", ids: ["C14", "C15"], rule: "C14" },
  { label: "Weekly volume band", ids: ["C11", "C12"], rule: "C11" },
  { label: "Pre-workout carbs", ids: ["C19"], rule: "C19" },
];

export function SettingsScreen() {
  const router = useRouter();
  const toast = useToast();
  const { t, register, setRegister } = useVoice();
  const { prefs, update } = useUserPrefs();
  const { c, setting, setSetting } = useTheme();
  const safe = (fn: () => void) => { try { fn(); } catch (e) { toast(errMsg(e)); } };
  const unit = prefs.weightUnit;

  return (
    <SubPage title="Settings" testID="screen-settings">
      <Group title="Training">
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

        <WorkoutsSection />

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
      </Group>

      <Group title="Coach">
        <Section title="Coach" hint="Quiet suggestions on Today and in your workout. Nothing changes your plan unless you apply it.">
          <Switch2 testID="coach-enabled" label="Coach suggestions" sub="Turns every rule below on or off." value={prefs.coachEnabled} onChange={(v) => safe(() => update({ coachEnabled: v }))} />
          <Switch2 testID="evidence-labels" label="Evidence labels" sub="Show how strong the evidence is next to a suggestion." value={prefs.showEvidenceLabels} onChange={(v) => safe(() => update({ showEvidenceLabels: v }))} />
          {prefs.coachEnabled ? COACH_TOGGLES.map((g) => {
            const off = new Set(prefs.coachRulesOff);
            return (
              <Switch2 key={g.label} testID={`coach-rule-${g.rule}`} label={g.label} sub={evidenceRule(g.rule)?.plain} value={!g.ids.some((id) => off.has(id))}
                onChange={(on) => safe(() => { const next = new Set(off); for (const id of g.ids) { if (on) next.delete(id); else next.add(id); } update({ coachRulesOff: [...next] }); })} />
            );
          }) : null}
        </Section>
      </Group>

      <Group title="Data">
        <SyncRetryRow />
        <NotificationsSection />
        <ExportSection />
        <Section title="Import" hint="Bring workouts from Hevy, Strong, Fitbod, a Frog export, or pasted text.">
          <LinkButton testID="settings-import" label="Import workouts" onPress={() => router.push("/settings/import" as never)} right={<CaretRight size={20} color={c.text2} />} />
        </Section>
        <Section title="Records">
          <LinkButton testID="settings-records" label="Share your records" onPress={() => router.push("/settings/records" as never)} right={<CaretRight size={20} color={c.text2} />} />
        </Section>
        <TokensSection />
      </Group>

      <Group title="Account">
        <Section title="How Frog decides">
          <LinkButton testID="tips-link" label="Rules and evidence" onPress={() => router.push("/settings/rules" as never)} right={<CaretRight size={20} color={c.text2} />} />
        </Section>
        <ChangelogRow />
        <Section title="Report a problem">
          <LinkButton testID="report-problem" label="Something wrong?" onPress={() => void Linking.openURL(`${LEGAL.issues}?title=${encodeURIComponent("Frog: ")}`)} />
          <Text variant="caption" tone="secondary">Opens a GitHub issue form. Don't paste personal data.</Text>
        </Section>
        <Section title="Privacy and support">
          <LinkButton testID="privacy-link" label="Privacy policy" onPress={() => router.push("/settings/privacy" as never)} right={<CaretRight size={20} color={c.text2} />} />
          <LinkButton testID="support-link" label="Support" onPress={() => router.push("/settings/support" as never)} right={<CaretRight size={20} color={c.text2} />} />
        </Section>
        <SignOutSection />
        <DeleteAccountSection />
        <Text variant="caption" tone="secondary" testID="app-version" style={{ textAlign: "center" }}>
          Frog {Constants.expoConfig?.version ?? "?"} ({Application.nativeBuildVersion ?? "dev"})
        </Text>
      </Group>
    </SubPage>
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
    <Section title="Workouts">
      <Field label="Rest reminder" hint="A notification when your rest between sets is over, so you can put the phone down. Runs on the device only." note={denied ? "Allow notifications for Frog in iPhone Settings." : undefined}>
        <SegBar prefix="rest-reminder" value={rest} onChange={async (v) => {
          setRest(v);
          if (v !== "0") { const p = await Notifications.requestPermissionsAsync(); setDenied(!p.granted); } else setDenied(false);
        }} options={[{ value: "0", label: "Off" }, { value: "90", label: "1:30" }, { value: "120", label: "2:00" }, { value: "180", label: "3:00" }]} />
      </Field>
      <Switch2 testID="widget-logging" label="Log from lock screen" sub="While a workout is open, the lock screen, Dynamic Island and the Frog widget show your next set with a Log button. Sets logged there sync when Frog next opens." value={widget} onChange={setWidget} />
      <Field label="Previous values">
        <SegBar prefix="previous-scope" value={prefs.previousValuesScope} onChange={(v) => safe(() => update({ previousValuesScope: v }))} options={[{ value: "any", label: "Any" }, { value: "routine", label: "Same routine" }]} />
      </Field>
      <Field label="Exercise grouping">
        <SegBar prefix="exercise-grouping" value={prefs.exerciseGrouping} onChange={(v) => safe(() => update({ exerciseGrouping: v }))} options={[{ value: "joint_action", label: "Movement" }, { value: "region", label: "Region" }]} />
      </Field>
      <Switch2 testID="warmups-stats" label="Count warm-ups in stats" value={prefs.includeWarmupsInStats} onChange={(v) => safe(() => update({ includeWarmupsInStats: v }))} />
      <Switch2 testID="smart-scroll" label="Smart superset scrolling" value={smart} onChange={setSmart} />
      <Switch2 testID="live-pr" label="Live PR banner" value={livePr} onChange={setLivePr} />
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
      <Text variant="caption" tone="secondary">Percentage ramp used by Add warm-up on the logging screen.</Text>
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
    <Section title="Notifications" hint="Rest reminders are local to this phone. Nothing is sent to a server.">
      <Text variant="label" tone="secondary" testID="notif-status">{status === "granted" ? "Notifications are on." : status === "denied" ? "Notifications are off. Turn them on in iPhone Settings, Notifications, Frog." : "Not checked yet."}</Text>
      <LinkButton testID="notif-request" label="Allow notifications" onPress={() => void request()} />
      <LinkButton testID="notif-test" label="Send test" onPress={() => void test()} />
    </Section>
  );
}

function ChangelogRow() {
  const router = useRouter();
  const { c } = useTheme();
  const seen = getPref(PREF.changelogLastSeen);
  const unseen = CHANGELOG_LATEST != null && (seen == null || seen < CHANGELOG_LATEST);
  return (
    <Section title="Changelog">
      <LinkButton testID="changelog-link" label="What's new" onPress={() => router.push("/settings/changelog" as never)}
        right={<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>{unseen ? <View testID="changelog-unseen-dot" style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.accentText }} /> : null}<CaretRight size={20} color={c.text2} /></View>} />
      <Text variant="caption" tone="secondary">Dev log of what shipped, pulled from docs/DECISIONS.md.</Text>
    </Section>
  );
}
