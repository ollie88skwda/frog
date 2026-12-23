"use no memo";
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { useCall, type BuilderAnswers, type Json, type Program } from "../../engine";
import { Button, Dialog, Sheet, Text, useToast } from "../../ui";
import { Wizard, DEFAULT, STEPS } from "./ProgramBuilder";
import { useAttempt } from "./parts";

/** Program settings (web ProgramSettingsDialog): edit the questionnaire answers, save them to the program (`program.updateConfig`), or regenerate the routines from them. */
export function ProgramSettingsSheet({ visible, program, onClose }: { visible: boolean; program: Program; onClose: () => void }) {
  const call = useCall();
  const toast = useToast();
  const attempt = useAttempt();
  const cfg = (program.config ?? null) as { templateId?: string; answers?: BuilderAnswers } | null;
  const generated = !!cfg?.answers;
  const [a, setA] = useState<BuilderAnswers>(cfg?.answers ?? DEFAULT);
  const [confirm, setConfirm] = useState<"regen" | "remove" | null>(null);
  useEffect(() => { if (visible) setA(cfg?.answers ?? DEFAULT); }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = () => {
    if (!generated) return;
    if (attempt(() => (call("program.updateConfig", { programId: program.id, config: { ...(program.config as Record<string, Json>), answers: a as unknown as Json } }), true), "Couldn't save settings.")) { toast("Program settings saved"); onClose(); }
  };
  const regen = () => {
    setConfirm(null);
    const r = attempt(() => call("program.build", { templateId: cfg?.templateId ?? null, answers: a, philosophy: ((program.config as Record<string, unknown>)?.philosophy as never) ?? null, overrides: [], regenerateProgramId: program.id }), "Couldn't regenerate.");
    if (r) { toast("Program regenerated"); onClose(); }
  };
  const remove = () => { setConfirm(null); if (attempt(() => (call("program.delete", { programId: program.id }), true), "Couldn't remove.")) { toast("Program removed"); onClose(); } };
  return (
    <>
      <Sheet visible={visible && !confirm} onClose={onClose} title="Program settings">
        {generated ? (
          <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 20 }} testID="program-settings">
            {STEPS.map((_, i) => <Wizard key={i} step={i} a={a} set={setA} />)}
          </ScrollView>
        ) : <Text tone="secondary">This program was saved from the catalog. Edit its routines in the Plan tab, or remove it below.</Text>}
        <View style={{ gap: 8 }}>
          {generated ? <Button testID="program-settings-save" label="Save settings" kind="fern" full onPress={save} /> : null}
          {generated ? <Button testID="regenerate-btn" label="Regenerate program" kind="ghost" full onPress={() => setConfirm("regen")} /> : null}
          <Button testID="remove-program-btn" label="Remove program" kind="ghost" full onPress={() => setConfirm("remove")} />
        </View>
      </Sheet>
      <Dialog visible={confirm === "regen"} onClose={() => setConfirm(null)} title="Regenerate program?" body="Rebuild this program's workouts from the new settings. Current routines are replaced." confirm="Regenerate" onConfirm={regen} />
      <Dialog visible={confirm === "remove"} onClose={() => setConfirm(null)} title="Remove this program?" body="Its routines stay in your Routines tab." confirm="Remove program" danger onConfirm={remove} />
    </>
  );
}
