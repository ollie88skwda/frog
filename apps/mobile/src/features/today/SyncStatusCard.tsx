import { useRouter } from "expo-router";
import { CloudArrowDown, WarningCircle } from "phosphor-react-native";
import { View } from "react-native";
import type { SyncStatus } from "../../engine";
import { radius, useTheme } from "../../theme";
import { Button, Card, Text } from "../../ui";

/** First launch while the account downloads (snapshot in flight), and sync problems that need attention. Offline / pending counts live in the shell pill. */
export function SyncStatusCard({ status }: { status: SyncStatus | null }) {
  const { c } = useTheme();
  const router = useRouter();
  if (!status) return null;
  if (status.state === "snapshot" || !status.snapshot.done) {
    const pct = Math.round(Math.min(1, Math.max(0, status.snapshot.progress)) * 100);
    return (
      <View testID="today-sync-snapshot" accessible accessibilityLabel={`Downloading your account, ${pct} percent`} accessibilityValue={{ min: 0, max: 100, now: pct }}>
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <CloudArrowDown size={28} color={c.accentText} weight="duotone" />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">Downloading your account</Text>
              <Text variant="label" tone="secondary">{status.snapshot.label || "Your workouts appear as they arrive."}</Text>
            </View>
            <Text variant="num">{pct}%</Text>
          </View>
          <View style={{ height: 8, borderRadius: radius.full, backgroundColor: c.hover, overflow: "hidden" }}>
            <View style={{ width: `${pct}%`, height: 8, borderRadius: radius.full, backgroundColor: c.accent }} />
          </View>
        </Card>
      </View>
    );
  }
  if (status.state === "auth_required" || status.state === "error" || status.deadOps > 0) {
    const msg = status.state === "auth_required" ? "Sign in again to keep syncing. Your workouts are safe on this phone."
      : status.deadOps > 0 ? `${status.deadOps} change${status.deadOps === 1 ? "" : "s"} could not sync. They are kept on this phone.`
      : status.lastError?.message ?? "Sync hit a problem. Your workouts are safe on this phone.";
    return (
      <View testID="error-banner" accessibilityRole="alert">
        <Card style={{ gap: 12, backgroundColor: c.attnSoft }}>
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <WarningCircle size={28} color={c.attn} weight="fill" />
            <Text style={{ flex: 1, color: c.attn }}>{msg}</Text>
          </View>
          <Button testID="sync-fix" label="Open settings" kind="ghost" full onPress={() => router.push("/settings")} />
        </Card>
      </View>
    );
  }
  return null;
}
