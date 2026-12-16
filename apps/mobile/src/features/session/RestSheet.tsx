import { View } from "react-native";
import { useCall, type SessionBlockView, type SessionView } from "../../engine";
import { Chip, Sheet, Text, useToast } from "../../ui";
import { errMsg, Wrap } from "./sheetParts";

const PRESETS: (number | null)[] = [null, 60, 90, 120, 150, 180, 240, 300];

export function RestSheet({ visible, block, view, onClose }: { visible: boolean; block: SessionBlockView; view: SessionView; onClose: () => void }) {
  const call = useCall();
  const toast = useToast();
  void view;
  const pick = (v: number | null) => {
    try { call("session.updateBlock", { sessionExerciseId: block.id, patch: { restSec: v } }); onClose(); } catch (e) { toast(errMsg(e)); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Rest timer">
      <View testID="session-rest" style={{ gap: 12 }}>
        <Text tone="secondary" variant="label">Auto uses the exercise default.</Text>
        <Wrap>
          {PRESETS.map((v) => <Chip key={v ?? "auto"} label={v == null ? "Auto" : `${v}s`} selected={(block.restSec ?? null) === v} onPress={() => pick(v)} />)}
        </Wrap>
      </View>
    </Sheet>
  );
}
