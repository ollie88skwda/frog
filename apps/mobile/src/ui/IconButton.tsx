import type { Icon } from "phosphor-react-native";
import { Pressable, type StyleProp, type ViewStyle } from "react-native";
import { hit, radius, useTheme } from "../theme";

export function IconButton({ icon: I, label, onPress, tone = "ghost", size = 24, style, testID }: {
  icon: Icon; label: string; onPress?: () => void; tone?: "ghost" | "filled"; size?: number; style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4}
      style={({ pressed }) => [{ width: hit, height: hit, borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: tone === "filled" ? c.secondary : pressed ? c.hover : "transparent" }, style]}>
      <I size={size} color={c.text} weight="regular" />
    </Pressable>
  );
}
