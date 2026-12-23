import { useSetupNote } from "./useSetupNote";
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { useCall, type MachineSetting, type SessionBlockView } from "../../engine";
import { Button, Chip, Sheet, Text, TextField, useToast } from "../../ui";
import { errCode, errMsg, Label, ValueRow, Wrap } from "./sheetParts";

const LABELS = ["Seat", "Pad", "Back", "Handles", "Pin"];
const tokenRe = (l: string) => new RegExp(`(^|[\\s,;·])${l}\\s+-?\\d+(\\.\\d+)?`, "i");
const readTok = (note: string, l: string) => { const m = note.match(new RegExp(`(?:^|[\\s,;·])${l}\\s+(-?\\d+(?:\\.\\d+)?)`, "i")); return m ? Number(m[1]) : null; };
/** Write "<Label> <n>" into the note, replacing an existing token. */
export const setToken = (note: string, l: string, n: number) => {
  const t = `${l} ${n}`;
  if (tokenRe(l).test(note)) return note.replace(tokenRe(l), (_m, p1) => `${p1}${t}`);
  return note.trim() ? `${note.trimEnd()} · ${t}` : t;
};

export function SetupSheet({ visible, block, onClose }: { visible: boolean; block: SessionBlockView; onClose: () => void }) {
  const call = useCall();
  const toast = useToast();
  const saved = useSetupNote(block.exercise.id);
  const [note, setNote] = useState("");
  const [label, setLabel] = useState(LABELS[0]!);
  const [settings, setSettings] = useState<MachineSetting[]>([]);
  useEffect(() => { if (visible) { setNote(saved); setSettings(block.machine?.settings ?? []); } }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = readTok(note, label) ?? 0;
  const bump = (d: number) => setNote(setToken(note, label, Math.max(0, cur + d)));

  const save = () => {
    const notes = note.trim() || null;
    try {
      try { call("exercise.update", { id: block.exercise.id, patch: { notes } }); }
      catch (e) {
        if (errCode(e) !== "READONLY_ROW") throw e;
        call("exercise.fork", { id: block.exercise.id, patch: { notes }, sessionExerciseId: block.id });
      }
      onClose();
    } catch (e) { toast(errMsg(e)); }
  };
  const bumpSetting = (i: number, d: number) => {
    if (!block.machine) return;
    const next = settings.map((s, j) => (j === i ? { ...s, value: Math.max(0, (s.value ?? 0) + d) } : s));
    try { call("machine.update", { id: block.machine.id, patch: { settings: next } }); setSettings(next); } catch (e) { toast(errMsg(e)); }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Setup notes">
      <ScrollView testID="session-setup" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={{ gap: 12 }}>
          <Text tone="secondary" variant="label">{block.machine?.name ?? block.exercise.name}</Text>
          <Wrap>{LABELS.map((l) => <Chip key={l} label={l} selected={l === label} onPress={() => setLabel(l)} />)}</Wrap>
          <ValueRow label={label} value={String(cur)} onMinus={() => bump(-1)} onPlus={() => bump(1)} />
          <TextField testID="setup-notes" label="NOTES" value={note} onChangeText={setNote} multiline placeholder="Seat 4 · Pad 3" />
          <Text variant="caption" tone="secondary">Shown under the title every session.</Text>
          <Button testID="setup-save" kind="fern" full label="Save" onPress={save} />
          {block.machine && settings.length ? (
            <View style={{ gap: 8 }}>
              <Label>MACHINE MEMORY</Label>
              {settings.map((s, i) => (
                <ValueRow key={`${s.label}-${i}`} label={s.label} value={s.value == null ? "–" : String(s.value)} onMinus={() => bumpSetting(i, -1)} onPlus={() => bumpSetting(i, 1)} />
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>
    </Sheet>
  );
}
