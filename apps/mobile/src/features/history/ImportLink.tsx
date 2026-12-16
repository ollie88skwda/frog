import { useRouter } from "expo-router";
import { UploadSimple } from "phosphor-react-native";
import { Pressable } from "react-native";
import { useTheme } from "../../theme";
import { Text } from "../../ui";

/** Quiet text link to Settings > Import, shown on empty History / Today / Routines. */
export function ImportLink() {
  const { c } = useTheme();
  const router = useRouter();
  return (
    <Pressable testID="import-workouts-link" accessibilityRole="link" accessibilityLabel="Import workouts" onPress={() => router.push("/settings/import")}
      style={{ minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}>
      <UploadSimple size={20} color={c.accentText} />
      <Text variant="label" tone="accent" weight="semibold">Import workouts from another app</Text>
    </Pressable>
  );
}
