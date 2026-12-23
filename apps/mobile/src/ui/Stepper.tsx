import { Minus, Plus } from "phosphor-react-native";
import { useContext } from "react";
import { View } from "react-native";
import { edge, radius, useTheme } from "../theme";
import { IconButton } from "./IconButton";
import { InGroup } from "./NavList";
import { Text } from "./Text";

/** Small counts and nudges: label, then the value between − and +. Test ids: testID, testID-less, testID-more. */
export function Stepper({
  label,
  value,
  onMinus,
  onPlus,
  testID,
}: {
  label: string;
  value: string;
  onMinus: () => void;
  onPlus: () => void;
  testID?: string;
}) {
  const { c } = useTheme();
  const grouped = useContext(InGroup);
  return (
    <View
      style={[
        {
          minHeight: 56,
          paddingLeft: 16,
          paddingRight: 8,
          paddingVertical: 4,
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          columnGap: 12,
          backgroundColor: c.surface,
        },
        !grouped && {
          borderRadius: radius.lg,
          borderWidth: edge,
          borderColor: c.border,
        },
      ]}
    >
      <Text style={{ flexGrow: 1, flexShrink: 1 }}>{label}</Text>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          marginLeft: "auto",
        }}
      >
        <IconButton
          testID={testID ? `${testID}-less` : undefined}
          icon={Minus}
          label={`Less, ${label}`}
          onPress={onMinus}
        />
        <Text
          testID={testID}
          variant="bodyStrong"
          accessibilityLabel={`${label}, ${value === "–" ? "not set" : value}`}
          style={{
            minWidth: 76,
            paddingHorizontal: 4,
            textAlign: "center",
            fontVariant: ["tabular-nums"],
          }}
        >
          {value}
        </Text>
        <IconButton
          testID={testID ? `${testID}-more` : undefined}
          icon={Plus}
          label={`More, ${label}`}
          onPress={onPlus}
        />
      </View>
    </View>
  );
}
