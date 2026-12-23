import { CaretRight, type Icon } from "phosphor-react-native";
import { Children, createContext, Fragment, type ReactNode } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { edge, radius, useTheme } from "../theme";
import { Text } from "./Text";

/** True inside a NavGroup, where rows (MenuRow, Stepper, Switch2) leave the edge to the group. */
export const InGroup = createContext(false);

/** A titled group of rows on one surface: places to go, things to do, switches or counts. */
export function NavGroup({
  title,
  children,
  testID,
}: {
  title?: string;
  children: ReactNode;
  testID?: string;
}) {
  const { c } = useTheme();
  const rows = Children.toArray(children);
  if (rows.length === 0) return null;
  return (
    <View testID={testID} style={{ gap: 8 }}>
      {title ? (
        <Text
          variant="label"
          tone="secondary"
          weight="semibold"
          accessibilityRole="header"
        >
          {title}
        </Text>
      ) : null}
      <View
        style={{
          backgroundColor: c.surface,
          borderRadius: radius.lg,
          overflow: "hidden",
          borderWidth: edge,
          borderColor: c.border,
        }}
      >
        <InGroup.Provider value={true}>
          {rows.map((row, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: rows have no id of their own; the divider goes by position
            <Fragment key={i}>
              {i ? (
                <View style={{ height: edge, backgroundColor: c.border }} />
              ) : null}
              {row}
            </Fragment>
          ))}
        </InGroup.Provider>
      </View>
    </View>
  );
}

/** One row: icon, title, optional second line, current value, caret. */
export function NavItem({
  title,
  sub,
  value,
  icon: I,
  right,
  dot,
  onPress,
  testID,
}: {
  title: string;
  sub?: string;
  value?: string;
  icon?: Icon;
  right?: ReactNode;
  dot?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { c } = useTheme();
  // Large text: the value goes under the title, so neither is squeezed.
  const { fontScale, width } = useWindowDimensions();
  const big = fontScale > 1.3;
  const room =
    width - 42 - 32 - 30 - (I ? 34 : 0) - (dot ? 22 : 0) - (right ? 56 : 0);
  const val = value ? (
    <Text
      variant="label"
      tone="secondary"
      numberOfLines={big ? undefined : 1}
      style={{
        flexShrink: 0,
        maxWidth: big ? undefined : "50%",
        fontVariant: ["tabular-nums"],
      }}
    >
      {value}
    </Text>
  ) : null;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={[title, value, sub, dot ? "new" : null]
        .filter(Boolean)
        .join(", ")}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 60,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 8,
        backgroundColor: pressed ? c.hover : "transparent",
      })}
    >
      {I ? <I size={22} color={c.text2} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          variant="bodyStrong"
          wordWidth={room}
          numberOfLines={big ? undefined : 2}
        >
          {title}
        </Text>
        {sub ? (
          <Text
            variant="label"
            tone="secondary"
            weight="regular"
            wordWidth={room}
            numberOfLines={big ? undefined : 2}
          >
            {sub}
          </Text>
        ) : null}
        {big ? val : null}
      </View>
      {big ? null : val}
      {right}
      {dot ? (
        <View
          testID={testID ? `${testID}-dot` : undefined}
          style={{
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: c.accentText,
          }}
        />
      ) : null}
      <CaretRight size={18} color={c.text2} />
    </Pressable>
  );
}
