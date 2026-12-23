import { View } from "react-native";
import { useCall, type SessionBlockView } from "../../engine";
import { Chip, Sheet, useToast } from "../../ui";
import { errMsg, Wrap } from "./sheetParts";
import { askRestPermission } from "./surfaces";
import { fmtClock } from "./units";

const PRESETS: (number | null)[] = [null, 60, 90, 120, 150, 180, 240, 300];

export function RestSheet({ visible, block, onClose }: { visible: boolean; block: SessionBlockView; onClose: () => void }) {
  const call = useCall();
  const toast = useToast();
  const pick = async (v: number | null) => {
    try { call("session.updateBlock", { sessionExerciseId: block.id, patch: { restSec: v } }); onClose(); } catch (e) { toast(errMsg(e)); return; }
    if (v != null && !(await askRestPermission())) toast("Turn on notifications for Frog in the iPhone's Settings to get the reminder.");
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Rest reminder">
      <View testID="session-rest-sheet">
        <Wrap>
          {PRESETS.map((v) => <Chip key={v ?? "default"} label={v == null ? "Default" : fmtClock(v)} selected={(block.restSec ?? null) === v} onPress={() => pick(v)} />)}
        </Wrap>
      </View>
    </Sheet>
  );
}
