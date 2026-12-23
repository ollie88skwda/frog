"use no memo";
import { useRouter } from "expo-router";
import { CaretDown, CaretUp, DotsThree } from "phosphor-react-native";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { useCall, useEngine, type BuilderAnswers, type BuilderPhilosophy, type PreviewSlot, type ProgramPreview, type SlotOverrideInput, type SwapOption } from "../../engine";
import { useTheme } from "../../theme";
import { Button, Chip, confirmDestructive, Dialog, IconButton, MenuRow, NavGroup, Page, Sheet, Stepper, Switch2, Text, useToast, useUnsavedGuard } from "../../ui";
import { plainWords } from "../words";
import { Block, Pill, useAttempt } from "./parts";
import { TEMPLATES } from "./programData";
import { RulerField } from "./RulerField";
import { SegBar } from "./SegBar";

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const GYM = ["barbell", "ez_bar", "dumbbell", "machine", "cable", "bodyweight", "plate", "other"];
export const DEFAULT: BuilderAnswers = { schedule: { kind: "interval", everyDays: 2 }, goal: "muscle", status: "intermediate", equipment: GYM, minutes: 60 };
const SCHEDULES: { id: string; label: string; hint: string; schedule: BuilderAnswers["schedule"] }[] = [
  { id: "eod", label: "Every other day", hint: "About 3-4 a week.", schedule: { kind: "interval", everyDays: 2 } },
  { id: "3", label: "3 fixed days", hint: "Mon, Wed, Fri", schedule: { kind: "weekdays", days: [1, 3, 5] } },
  { id: "4", label: "4 days", hint: "Mon, Tue, Thu, Fri", schedule: { kind: "weekdays", days: [1, 2, 4, 5] } },
  { id: "5", label: "5 days", hint: "Mon to Fri", schedule: { kind: "weekdays", days: [1, 2, 3, 4, 5] } },
  { id: "2", label: "2 days", hint: "Mon, Thu", schedule: { kind: "weekdays", days: [1, 4] } },
  { id: "custom", label: "Pick weekdays", hint: "Choose your own", schedule: { kind: "weekdays", days: [1, 3, 5] } },
];
const GOALS: { id: BuilderAnswers["goal"]; label: string; hint: string }[] = [
  { id: "muscle", label: "Build muscle", hint: "Most sets at RIR 1-3" },
  { id: "strength", label: "Get stronger", hint: "Heavier, lower reps" },
  { id: "general", label: "Both", hint: "A balanced mix" },
  { id: "maintain", label: "Maintain", hint: "About a third of the sets, for busy weeks" },
];
const STATUSES: { id: BuilderAnswers["status"]; label: string; hint: string }[] = [
  { id: "new", label: "New", hint: "Under 6 months" },
  { id: "intermediate", label: "Some experience", hint: "6 months to 2 years" },
  { id: "experienced", label: "Experienced", hint: "2 years or more" },
];
const EQUIP: { id: string; label: string; hint: string; equipment: string[] }[] = [
  { id: "gym", label: "Full gym", hint: "Barbells, machines, cables", equipment: GYM },
  { id: "home", label: "Home dumbbells", hint: "Dumbbells and bodyweight", equipment: ["dumbbell", "bodyweight", "other"] },
  { id: "bodyweight", label: "Bodyweight", hint: "No equipment", equipment: ["bodyweight"] },
];
const MINUTES = [30, 45, 60, 75, 90];
export const STEPS = ["Schedule", "Goal", "Experience", "Equipment", "Time"];
const REP_PRESETS: { label: string; reps: [number, number] }[] = [{ label: "Compound 4-8", reps: [4, 8] }, { label: "Heaviest 4-7", reps: [4, 7] }, { label: "Isolation 10-15", reps: [10, 15] }];
const RIR_PRESETS: { label: string; rir: [number, number] }[] = [{ label: "RIR 1-3", rir: [1, 3] }, { label: "RIR 0-1", rir: [0, 1] }, { label: "RIR 3-4", rir: [3, 4] }];

const sameDays = (a: number[], b: number[]) => a.length === b.length && a.every((d, i) => d === b[i]);
function scheduleId(s: BuilderAnswers["schedule"]) {
  if (s.kind === "interval") return s.everyDays === 2 ? "eod" : "custom";
  const d = [...s.days].sort();
  return SCHEDULES.find((o) => o.id !== "custom" && o.schedule.kind === "weekdays" && sameDays(o.schedule.days, d))?.id ?? "custom";
}
const equipId = (e: string[]) => EQUIP.find((p) => p.equipment.length === e.length && p.equipment.every((x) => e.includes(x)))?.id ?? "custom";
const range = (r: [number, number]) => (r[0] === r[1] ? `${r[0]}` : `${r[0]}-${r[1]}`);
const rx = (s: PreviewSlot) => `${s.sets} × ${range(s.reps)} · RIR ${range(s.rir)}`;
function upsert(list: SlotOverrideInput[], o: SlotOverrideInput) {
  const i = list.findIndex((x) => x.slot === o.slot && (x.session ?? null) === (o.session ?? null));
  if (i < 0) return [...list, o];
  const n = [...list]; n[i] = { ...list[i], ...o }; return n;
}

/** Guided program builder (web program-builder.tsx): five one-question steps, then a review with slot swap/edit, weekly meter, deload and heads-ups. */
export function ProgramBuilderScreen({ template, edit }: { template?: string; edit?: boolean }) {
  const router = useRouter();
  const call = useCall();
  const toast = useToast();
  const attempt = useAttempt();
  const active = useEngine("program.active", {}).data ?? null;
  type Saved = { templateId?: string; answers: BuilderAnswers; philosophy?: BuilderPhilosophy; overrides?: SlotOverrideInput[]; block?: { everyWeeks?: number } };
  const saved = edit && (active?.config as Partial<Saved> | null | undefined)?.answers ? (active!.config as unknown as Saved) : null;
  const tpl0 = template && TEMPLATES.some((t) => t.id === template) ? TEMPLATES.find((t) => t.id === template)! : null;
  const [step, setStep] = useState(saved || tpl0 ? STEPS.length : 0);
  const [answers, setAnswers] = useState<BuilderAnswers>(saved?.answers ?? (tpl0 ? { ...DEFAULT, schedule: tpl0.schedule as BuilderAnswers["schedule"] } : DEFAULT));
  const [templateId, setTemplateId] = useState<string | null>(saved?.templateId ?? tpl0?.id ?? null);
  const [philosophy, setPhilosophy] = useState<BuilderPhilosophy | null>(saved?.philosophy ?? null);
  const [overrides, setOverrides] = useState<SlotOverrideInput[]>(saved?.overrides ?? []);
  const [everyWeeks, setEveryWeeks] = useState<number | null>(saved?.block?.everyWeeks ?? null);
  const [undo, setUndo] = useState<(() => void) | null>(null);
  const pref = useEngine("prefs.get", {}).data?.exerciseGrouping;
  const [chosen, setGrouping] = useState<"joint" | "region" | null>(null);
  const grouping = chosen ?? (pref === "region" ? "region" : "joint");
  const [meterOpen, setMeterOpen] = useState(false);
  const [adjust, setAdjust] = useState(false);
  const [headsUp, setHeadsUp] = useState(false);
  const [slotMenu, setSlotMenu] = useState<{ session: string; slot: PreviewSlot } | null>(null);
  const [editSlot, setEditSlot] = useState<{ session: string; slot: PreviewSlot } | null>(null);
  const [swap, setSwap] = useState<{ session: string; slot: PreviewSlot } | null>(null);
  const [swapList, setSwapList] = useState<SwapOption[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [building, setBuilding] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const args = { templateId, answers, philosophy, overrides, everyWeeks };
  const [start] = useState(() => JSON.stringify(args));
  const guard = useUnsavedGuard(!!saved && JSON.stringify(args) !== start);
  const onReview = step >= STEPS.length;
  const preview: ProgramPreview | null = useMemo(() => {
    if (!onReview) return null;
    try { return call("program.preview", args); } catch { return null; }
  }, [onReview, JSON.stringify(args)]); // eslint-disable-line react-hooks/exhaustive-deps
  const multi = preview?.kind === "template" && preview.sessions.length > 1;
  const apply = (next: SlotOverrideInput[]) => { setUndo(() => () => setOverrides(overrides)); setOverrides(next); };
  const pickTemplate = (id: string) => {
    const was = { templateId, philosophy, overrides, everyWeeks };
    setUndo(() => () => { setTemplateId(was.templateId); setPhilosophy(was.philosophy); setOverrides(was.overrides); setEveryWeeks(was.everyWeeks); });
    setTemplateId(id); setPhilosophy(null); setOverrides([]); setEveryWeeks(null);
  };
  const ov = (session: string, o: Omit<SlotOverrideInput, "session">): SlotOverrideInput => ({ ...o, session: multi ? session : undefined });

  const patchSlot = (p: Partial<Pick<PreviewSlot, "sets" | "reps" | "rir">>) => {
    if (!editSlot) return;
    setEditSlot({ ...editSlot, slot: { ...editSlot.slot, ...p } });
    apply(upsert(overrides, ov(editSlot.session, { slot: editSlot.slot.slot, ...p })));
  };

  const save = () => {
    setBuilding(true); setErr(null);
    const r = attempt(() => call("program.build", { ...args, regenerateProgramId: saved && active ? active.id : null }), "Couldn't build the program.");
    setBuilding(false);
    if (r) { toast("Program saved. Routines are in your plan."); guard.allow(); router.replace("/plan"); } else setErr("Couldn't build the program. Your answers are still here.");
  };

  const rebuild = () => confirmDestructive({
    title: "Rebuild your routines?", message: "Workouts are rebuilt. Hand edits to these routines are lost. Past workouts stay.", action: "Rebuild routines", onConfirm: save,
  });

  if (!onReview) {
    const last = step === STEPS.length - 1;
    return (
      <Page fallback="/plan" testID="screen-program-builder" title="Build my program" onBack={step > 0 ? () => setStep(step - 1) : undefined}
        footer={<Button testID="wizard-next" label={last ? "See my program" : "Next"} kind="fern" full onPress={() => setStep(step + 1)} />}>
        <View accessibilityLabel={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`} style={{ flexDirection: "row", gap: 8 }}>
          {STEPS.map((s, i) => <WizardDot key={s} on={i <= step} />)}
        </View>
        <Wizard step={step} a={answers} set={setAnswers} />
      </Page>
    );
  }

  return (
    <Page fallback="/plan" testID="screen-program-builder" title={preview?.kind === "template" ? preview.template.name : "Your answers"} onBack={() => (saved || tpl0 ? router.back() : setStep(STEPS.length - 1))}
      right={preview ? <IconButton testID="builder-adjust" icon={DotsThree} label="Adjust program" onPress={() => setAdjust(true)} /> : undefined}
      footer={<View style={{ gap: 8 }}>{err ? <Text tone="danger">{err}</Text> : null}
        <Button testID="builder-save" label={building ? "Saving…" : saved ? "Save changes" : "Save program"} kind="fern" full disabled={building || !preview || (preview.kind === "template" && preview.sessions.every((s) => s.slots.every((x) => !x.exerciseId)))}
          onPress={() => (saved ? rebuild() : active ? setConfirm(true) : save())} /></View>}>
      {!preview ? <Text tone="secondary">Couldn't build a preview. Go back and change an answer.</Text> : preview.kind === "legacy" ? (
        <>
          <Text tone="secondary">We'll make a simple split for this schedule.</Text>
        </>
      ) : (
        <>
          <Text tone="secondary">{plainWords(preview.template.summary)}</Text>
          {undo ? (
            <View accessibilityRole="alert" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={{ flex: 1 }} tone="secondary">Change applied.</Text>
              <Button testID="undo" label="Undo" kind="ghost" onPress={() => { undo(); setUndo(null); }} />
            </View>
          ) : null}
          <Text variant="label" tone="secondary">
            {preview.sessionsPerWeek % 1 ? preview.sessionsPerWeek.toFixed(1) : preview.sessionsPerWeek}×/wk · {Math.round(Math.max(...preview.minutes.map((m) => m.min)))}-{Math.round(Math.max(...preview.minutes.map((m) => m.max)))} min · {preview.sessions.reduce((a, s) => a + s.slots.reduce((b, x) => b + x.sets, 0), 0)} sets
          </Text>
          <WeeklyRail p={preview} open={meterOpen} onToggle={() => setMeterOpen((o) => !o)} />
          {preview.findings.filter((f) => f.severity === "heads-up").length ? (
            <Pressable testID="builder-headsups" accessibilityRole="button" onPress={() => setHeadsUp(true)} style={{ minHeight: 44, justifyContent: "center" }}>
              <Text tone="attn" weight="semibold">{preview.findings.filter((f) => f.severity === "heads-up").length} heads-up{preview.findings.filter((f) => f.severity === "heads-up").length === 1 ? "" : "s"} · tap to review</Text>
            </Pressable>
          ) : null}
          {preview.sessions.map((s) => {
            const groups: { label: string; items: PreviewSlot[] }[] = [];
            for (const x of s.slots) { const l = grouping === "joint" ? x.groupJoint : x.groupRegion; const g = groups.find((y) => y.label === l); if (g) g.items.push(x); else groups.push({ label: l, items: [x] }); }
            return (
              <View key={s.id} testID={`session-${s.id}`} style={{ gap: 8 }}>
                <Text variant="heading">{s.name}</Text>
                {groups.map((g) => (
                  <View key={g.label}>
                    <Text variant="label" tone="secondary" weight="semibold" style={{ minHeight: 28 }}>{g.label}</Text>
                    {g.items.map((x) => (
                      <View key={x.slot} testID={`slot-${x.slot}`} style={{ flexDirection: "row", alignItems: "center", minHeight: 56 }}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text variant="bodyStrong" numberOfLines={1} tone={x.exerciseName ? "primary" : "attn"}>{x.exerciseName ?? "No exercise matches your equipment"}</Text>
                          <Text variant="label" tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>{rx(x)}</Text>
                        </View>
                        <IconButton testID={`slot-menu-${x.slot}`} icon={DotsThree} label={`Options for ${x.exerciseName ?? x.slot}`} onPress={() => setSlotMenu({ session: s.id, slot: x })} />
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            );
          })}
          {preview.unresolved.length ? <Text tone="attn">{preview.unresolved.length} exercise{preview.unresolved.length === 1 ? "" : "s"} left out: nothing fits your equipment.</Text> : null}
        </>
      )}

      <Sheet scroll visible={adjust} onClose={() => setAdjust(false)} title="Adjust program">
        {preview?.kind === "template" ? (
          <>
            <Text variant="label" tone="secondary" weight="semibold">Template</Text>
            <NavGroup>
              {TEMPLATES.map((t) => <MenuRow key={t.id} testID={`template-${t.id}`} label={t.name} selected={preview.template.id === t.id} onPress={() => pickTemplate(t.id)} />)}
            </NavGroup>
            <Switch2 first testID="sw-top" label="Heaviest set first" value={preview.template.philosophy.firstSet !== "off"} onChange={(on) => setPhilosophy({ ...preview.template.philosophy, firstSet: on ? "top" : "off" })} />
            <Switch2 testID="sw-rep" label="4-8 reps on isolation" value={preview.template.philosophy.repBias === "heavy"} onChange={(on) => setPhilosophy({ ...preview.template.philosophy, repBias: on ? "heavy" : "research" })} />
            <Text variant="label" tone="secondary" weight="semibold">Group exercises by</Text>
            <SegBar prefix="group" value={grouping} onChange={setGrouping} options={[{ value: "joint", label: "Movement" }, { value: "region", label: "Body part" }]} />
            {preview.template.fixed ? (
              <Text>{preview.template.fixed.trainingWeeks} training weeks, deload in week {preview.template.fixed.deloadWeek}{preview.template.fixed.retestWeek ? ", retest the week after" : ""}.</Text>
            ) : (
              <Stepper testID="deload-weeks" label="Deload every" value={`${everyWeeks ?? preview.template.deloadEveryWeeks} weeks`}
                onMinus={() => setEveryWeeks(Math.max(4, (everyWeeks ?? preview.template.deloadEveryWeeks) - 1))}
                onPlus={() => setEveryWeeks(Math.min(8, (everyWeeks ?? preview.template.deloadEveryWeeks) + 1))} />
            )}
            <Text variant="caption" tone="secondary">Deload: half the sets, same weights, RIR 3-4.</Text>
          </>
        ) : null}
        {STEPS.map((_, i) => <Wizard key={i} step={i} a={answers} set={setAnswers} />)}
      </Sheet>
      <Sheet scroll visible={headsUp} onClose={() => setHeadsUp(false)} title="Heads-ups">
        {preview?.kind === "template" ? preview.findings.filter((f) => f.severity === "heads-up").map((f, i) => (
          <View key={i} style={{ gap: 4 }}>
            <Text>{plainWords(f.message)}</Text>
            {f.fix ? <Button label={f.fix.label} kind="ghost" onPress={() => { apply(f.fix!.patch.reduce((acc, o) => upsert(acc, o), overrides)); setHeadsUp(false); }} /> : null}
          </View>
        )) : null}
        {preview?.kind === "template" && preview.fitPatch.length ? <Button testID="fit-minutes" label={`Trim to ${answers.minutes} min`} kind="fern" onPress={() => { apply(preview.fitPatch.reduce((acc, o) => upsert(acc, o), overrides)); setHeadsUp(false); }} /> : null}
      </Sheet>
      <Sheet scroll visible={!!slotMenu} onClose={() => setSlotMenu(null)} title={slotMenu?.slot.exerciseName ?? "Exercise"}>
        {slotMenu ? <>
          <Text variant="label" tone="secondary" weight="regular">{slotMenu.slot.why ? plainWords(slotMenu.slot.why) : rx(slotMenu.slot)}</Text>
          <MenuRow testID="slot-swap" label="Swap" onPress={() => { const m = slotMenu; setSlotMenu(null); setSwapList(attempt(() => call("program.swapOptions", { ...args, session: m.session, slot: m.slot.slot })) ?? []); setSwap(m); }} />
          <MenuRow testID="slot-edit" label="Sets, reps, RIR" onPress={() => { setEditSlot(slotMenu); setSlotMenu(null); }} />
          <MenuRow testID="slot-remove" label="Remove" danger onPress={() => { const m = slotMenu; setSlotMenu(null); apply(upsert(overrides, ov(m.session, { slot: m.slot.slot, remove: true }))); }} />
        </> : null}
      </Sheet>
      <Sheet scroll visible={!!swap} onClose={() => setSwap(null)} title="Swap exercise">
        {swapList.length === 0 ? <Text tone="secondary">No alternatives for your equipment.</Text> : swapList.map((o) => (
          <MenuRow key={o.exerciseId} testID={`swap-${o.exerciseId}`} label={o.name} sub={[o.equipment, o.sameRegion ? "same region" : null].filter(Boolean).join(" · ")} onPress={() => { const m = swap!; setSwap(null); apply(upsert(overrides, ov(m.session, { slot: m.slot.slot, exerciseId: o.exerciseId }))); }} />
        ))}
      </Sheet>
      <Sheet scroll visible={!!editSlot} onClose={() => setEditSlot(null)} title="Sets, reps, RIR">
        {editSlot ? <>
          <Stepper testID="edit-sets" label="Sets" value={String(editSlot.slot.sets)} onMinus={() => patchSlot({ sets: Math.max(1, editSlot.slot.sets - 1) })} onPlus={() => patchSlot({ sets: Math.min(10, editSlot.slot.sets + 1) })} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{REP_PRESETS.map((r) => <Chip key={r.label} label={r.label} selected={range(editSlot.slot.reps) === range(r.reps)} onPress={() => patchSlot({ reps: r.reps })} />)}</View>
          <RulerField testID="edit-reps-from" label="Reps from" field="reps" value={editSlot.slot.reps[0]} onChange={(v) => { if (v != null) patchSlot({ reps: [v, Math.max(v, editSlot.slot.reps[1])] }); }} />
          <RulerField testID="edit-reps-to" label="Reps to" field="reps" value={editSlot.slot.reps[1]} onChange={(v) => { if (v != null) patchSlot({ reps: [Math.min(v, editSlot.slot.reps[0]), v] }); }} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{RIR_PRESETS.map((r) => <Chip key={r.label} label={r.label} selected={range(editSlot.slot.rir) === range(r.rir)} onPress={() => patchSlot({ rir: r.rir })} />)}</View>
          <RulerField testID="edit-rir-from" label="RIR from" field="rir" value={editSlot.slot.rir[0]} onChange={(v) => { if (v != null) patchSlot({ rir: [v, Math.max(v, editSlot.slot.rir[1])] }); }} />
          <RulerField testID="edit-rir-to" label="RIR to" field="rir" value={editSlot.slot.rir[1]} onChange={(v) => { if (v != null) patchSlot({ rir: [Math.min(v, editSlot.slot.rir[0]), v] }); }} />
        </> : null}
      </Sheet>
      <Dialog visible={confirm} onClose={() => setConfirm(false)} title="Switch program?" body="This adds a new folder of routines and makes it your program. Your old routines stay." confirm="Switch" onConfirm={save} />
    </Page>
  );
}

function WizardDot({ on }: { on: boolean }) {
  const { c } = useTheme();
  return <View style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: on ? c.accent : c.hover }} />;
}

function Option({ label, hint, on, onPress, testID }: { label: string; hint?: string; on: boolean; onPress: () => void; testID: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={hint ? `${label}. ${hint}` : label} onPress={onPress}
      style={{ minHeight: 60, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, justifyContent: "center", backgroundColor: on ? c.accentSoft : c.subtle, borderWidth: on ? 2 : 0, borderColor: c.accent }}>
      <Text variant="bodyStrong">{label}</Text>
      {hint ? <Text variant="label" tone="secondary">{hint}</Text> : null}
    </Pressable>
  );
}

export function Wizard({ step, a, set }: { step: number; a: BuilderAnswers; set: (a: BuilderAnswers) => void }) {
  if (step === 0) {
    const id = scheduleId(a.schedule);
    return (
      <View style={{ gap: 8 }}>
        <Text variant="heading">How do you want to space training?</Text>
        {SCHEDULES.map((o) => <Option key={o.id} testID={`opt-schedule-${o.id}`} label={o.label} hint={o.hint} on={id === o.id} onPress={() => set({ ...a, schedule: o.schedule })} />)}
        {id === "custom" && a.schedule.kind === "weekdays" ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {WD.map((d, i) => { const days = (a.schedule as { days: number[] }).days; return <Chip key={d} label={d} selected={days.includes(i)} onPress={() => { const n = days.includes(i) ? days.filter((x) => x !== i) : [...days, i].sort(); if (n.length) set({ ...a, schedule: { kind: "weekdays", days: n } }); }} />; })}
          </View>
        ) : null}
      </View>
    );
  }
  if (step === 1) return (
    <View style={{ gap: 8 }}>
      <Text variant="heading">What's the goal?</Text>
      {GOALS.map((o) => <Option key={o.id} testID={`opt-goal-${o.id}`} label={o.label} hint={o.hint} on={a.goal === o.id} onPress={() => set({ ...a, goal: o.id })} />)}
    </View>
  );
  if (step === 2) return (
    <View style={{ gap: 8 }}>
      <Text variant="heading">How long have you trained?</Text>
      {STATUSES.map((o) => <Option key={o.id} testID={`opt-status-${o.id}`} label={o.label} hint={o.hint} on={a.status === o.id} onPress={() => set({ ...a, status: o.id })} />)}
    </View>
  );
  if (step === 3) {
    const id = equipId(a.equipment);
    return (
      <View style={{ gap: 8 }}>
        <Text variant="heading">What do you have?</Text>
        {EQUIP.map((o) => <Option key={o.id} testID={`opt-equip-${o.id}`} label={o.label} hint={o.hint} on={id === o.id} onPress={() => set({ ...a, equipment: o.equipment })} />)}
      </View>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <Text variant="heading">How long per workout?</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{MINUTES.map((m) => <Chip key={m} label={`${m} min`} selected={a.minutes === m} onPress={() => set({ ...a, minutes: m })} />)}</View>
    </View>
  );
}

function WeeklyRail({ p, open, onToggle }: { p: Extract<ProgramPreview, { kind: "template" }>; open: boolean; onToggle: () => void }) {
  const { c } = useTheme();
  const inBand = p.weekly.filter((r) => r.total >= 10 && r.total <= 20).length;
  return (
    <View testID="builder-meter" style={{ borderRadius: 12, backgroundColor: c.subtle }}>
      <Pressable testID="builder-meter-toggle" accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} style={{ minHeight: 52, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 8, gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">Weekly sets per muscle</Text>
          <Text variant="label" tone="secondary">{inBand} of {p.weekly.length} muscles in the 10-20 starting band</Text>
        </View>
        {open ? <CaretUp size={20} color={c.text2} /> : <CaretDown size={20} color={c.text2} />}
      </Pressable>
      {open ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 8 }}>
          {p.weekly.map((r) => (
            <View key={r.muscle} style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 28 }}>
              <Text variant="label" style={{ width: 108 }} numberOfLines={1}>{r.label}</Text>
              <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: c.hover }}><View style={{ width: `${Math.min(1, r.total / 20) * 100}%`, height: 6, borderRadius: 3, backgroundColor: r.total >= 10 && r.total <= 20 ? c.accent : c.field }} /></View>
              <Text variant="label" tone="secondary" style={{ width: 36, textAlign: "right", fontVariant: ["tabular-nums"] }}>{Math.round(r.total * 10) / 10}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export { Pill, Block };
