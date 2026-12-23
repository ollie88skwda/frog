import { CaretLeft } from "phosphor-react-native";
import type { ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { IconButton } from "./IconButton";
import { Text } from "./Text";

/**
 * The one screen header. It sits above the scroll view on a solid ground, so content never runs under the clock.
 * Tabs: large title, 20pt from the edge. Pushed screens: Back, title, actions.
 */
export function Header({
  title,
  subtitle,
  onBack,
  backID,
  right,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  backID?: string;
  right?: ReactNode;
}) {
  const { c } = useTheme();
  const { top } = useSafeAreaInsets();
  return (
    <View
      style={{
        backgroundColor: c.bg,
        paddingTop: top + 4,
        paddingBottom: 4,
        paddingHorizontal: 20,
        minHeight: top + 56,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
      }}
    >
      {onBack ? (
        <IconButton
          testID={backID}
          icon={CaretLeft}
          label="Back"
          onPress={onBack}
        />
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          variant={onBack ? "heading" : "title"}
          accessibilityRole="header"
          numberOfLines={onBack ? 2 : 1}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            variant="label"
            tone="secondary"
            weight="regular"
            numberOfLines={2}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? <View style={{ flexDirection: "row", gap: 8 }}>{right}</View> : null}
    </View>
  );
}
