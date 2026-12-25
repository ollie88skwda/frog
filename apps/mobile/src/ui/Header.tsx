import { CaretLeft } from "phosphor-react-native";
import type { ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";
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
  // At the largest text sizes the buttons leave no room for a name and a date, so those get the full width below.
  const below = useWindowDimensions().fontScale > 1.35 && !!subtitle && !!right;
  const names = (
    <>
      <Text
        variant={onBack ? "heading" : "title"}
        accessibilityRole="header"
        numberOfLines={below ? 3 : onBack ? 2 : 1}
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
    </>
  );
  return (
    <View style={{ backgroundColor: c.bg }}>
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
        {below ? null : <View style={{ flex: 1, minWidth: 0 }}>{names}</View>}
        {right ? (
          <View
            style={{
              flexDirection: "row",
              gap: 8,
              flexShrink: below ? 1 : 0,
              marginLeft: "auto",
            }}
          >
            {right}
          </View>
        ) : null}
      </View>
      {below ? (
        <View style={{ paddingHorizontal: 20, paddingBottom: 8 }}>{names}</View>
      ) : null}
    </View>
  );
}
