"use no memo";
import { useState } from "react";
import { View } from "react-native";
import { useCall, useSyncStatus } from "../../engine";
import { Button, Text, useToast } from "../../ui";
import { errMsg } from "../plan/parts";
import { Block } from "../plan/parts";

/** "Couldn't sync N changes · Retry": changes the server rejected are kept on the phone; Retry requeues them (`sync.retryDead`). Hidden when none failed. */
export function SyncRetryRow() {
  const status = useSyncStatus();
  const call = useCall();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const n = status?.deadOps ?? 0;
  if (n <= 0) return null;
  const retry = () => {
    setBusy(true);
    try {
      const r = call("sync.retryDead", {});
      toast(r.requeued ? `Retrying ${r.requeued} change${r.requeued === 1 ? "" : "s"}` : "Nothing to retry");
    } catch (e) { toast(errMsg(e)); }
    setBusy(false);
  };
  return (
    <Block>
      <View testID="sync-retry-row" style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Text style={{ flex: 1 }}>Couldn't sync {n} change{n === 1 ? "" : "s"}</Text>
        <Button testID="sync-retry" label={busy ? "Retrying…" : "Retry"} kind="ghost" disabled={busy} onPress={retry} />
      </View>
    </Block>
  );
}
