import { useRouter } from "expo-router";
import { MagnifyingGlass } from "phosphor-react-native";
import { View } from "react-native";
import { useTheme } from "../theme";
import { EmptyState } from "../ui";

export default function NotFound() {
  const router = useRouter();
  const { c } = useTheme();
  return (
    <View testID="screen-not-found" style={{ flex: 1, justifyContent: "center", backgroundColor: c.bg }}>
      <EmptyState icon={MagnifyingGlass} title="That page isn't here" body="The link may be old. Head back to Today." action="Go to Today" onAction={() => router.replace("/")} />
    </View>
  );
}
