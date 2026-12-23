"use no memo";
import { useEffect, useState } from "react";
import { useCall, type BuilderAnswers, type Json, type Program } from "../../engine";
import { Button, Sheet, useToast } from "../../ui";
import { Wizard, DEFAULT, STEPS } from "./ProgramBuilder";
import { useAttempt } from "./parts";

/** Program settings (web ProgramSettingsDialog): save new answers to the program. Workouts are not touched; "Edit program" rebuilds them. */
export function ProgramSettingsSheet({ visible, program, onClose }: { visible: boolean; program: Program; onClose: () => void }) {
  const call = useCall();
  const toast = useToast();
  const attempt = useAttempt();
  const cfg = (program.config ?? null) as { answers?: BuilderAnswers } | null;
  const [a, setA] = useState<BuilderAnswers>(cfg?.answers ?? DEFAULT);
  useEffect(() => { if (visible) setA(cfg?.answers ?? DEFAULT); }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = () => {
    if (attempt(() => (call("program.updateConfig", { programId: program.id, config: { ...(program.config as Record<string, Json>), answers: a as unknown as Json } }), true), "Couldn't save settings.")) { toast("Program settings saved"); onClose(); }
  };
  return (
    <Sheet scroll visible={visible} onClose={onClose} title="Program settings" footer={<Button testID="program-settings-save" label="Save settings" kind="fern" full onPress={save} />}>
      {STEPS.map((_, i) => <Wizard key={i} step={i} a={a} set={setA} />)}
    </Sheet>
  );
}
