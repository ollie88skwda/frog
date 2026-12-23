import { CaretLeft, CaretRight } from "phosphor-react-native";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { hit } from "../../theme";
import { IconButton, Text } from "../../ui";

/** "‹ December 2026 ›". An arrow that would do nothing is not drawn. */
export function ArrowRow({
  label,
  onPrev,
  onNext,
  prevLabel,
  nextLabel,
  testID,
  onPressLabel,
  labelHint,
}: {
  label: string;
  onPrev?: () => void;
  onNext?: () => void;
  prevLabel: string;
  nextLabel: string;
  /** ids: <testID>-prev, <testID>-label, <testID>-next */ testID: string;
  onPressLabel?: () => void;
  labelHint?: ReactNode;
}) {
  const text = (
    <Text
      variant="bodyStrong"
      testID={`${testID}-label`}
      style={{ textAlign: "center" }}
    >
      {label}
    </Text>
  );
  const gap = <View style={{ width: hit, height: hit }} />;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      {onPrev ? (
        <IconButton
          testID={`${testID}-prev`}
          icon={CaretLeft}
          label={prevLabel}
          onPress={onPrev}
        />
      ) : (
        gap
      )}
      <View style={{ flex: 1, alignItems: "center" }}>
        {onPressLabel ? (
          <Pressable
            testID={testID}
            accessibilityRole="button"
            accessibilityLabel={`${label}, pick a date`}
            onPress={onPressLabel}
            style={{
              minHeight: hit,
              justifyContent: "center",
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
            }}
          >
            {labelHint}
            {text}
          </Pressable>
        ) : (
          text
        )}
      </View>
      {onNext ? (
        <IconButton
          testID={`${testID}-next`}
          icon={CaretRight}
          label={nextLabel}
          onPress={onNext}
        />
      ) : (
        gap
      )}
    </View>
  );
}
