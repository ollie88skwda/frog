import { useRouter } from "expo-router";
import { UploadSimple } from "phosphor-react-native";
import { useTheme } from "../../theme";
import { Button } from "../../ui";

/** The button to Import workouts: in Today's header, and full width where there is nothing to show yet. */
export function ImportLink({
  full,
  testID = "import-workouts-link",
}: {
  full?: boolean;
  testID?: string;
}) {
  const { c } = useTheme();
  const router = useRouter();
  return (
    <Button
      testID={testID}
      full={full}
      kind="ghost"
      label="Import workouts"
      icon={<UploadSimple size={20} color={c.text} />}
      onPress={() => router.push("/settings/import")}
    />
  );
}
