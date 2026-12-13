import { useRouter } from "expo-router";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { Button, Text } from "../ui";

// Full-screen modal placeholder; WP session owner replaces this file.
export default function SessionScreen() {
  const { c } = useTheme();
  const { top, bottom } = useSafeAreaInsets();
  const router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: top + 16, paddingBottom: bottom + 16, paddingHorizontal: 20, gap: 16 }}>
      <Text variant="title" accessibilityRole="header">Session</Text>
      <Text tone="secondary">Placeholder for the logging session.</Text>
      <Button label="Close session" kind="ghost" onPress={() => router.back()} />
    </View>
  );
}
