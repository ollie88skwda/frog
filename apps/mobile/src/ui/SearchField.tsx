import { MagnifyingGlass } from "phosphor-react-native";
import { TextInput, View } from "react-native";
import { edge, fontFamily, radius, useTheme } from "../theme";

/** The one search box. The placeholder says what it searches and is its spoken name. */
export function SearchField({
  value,
  onChangeText,
  placeholder,
  testID,
  autoFocus,
  onFocus,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
  testID?: string;
  autoFocus?: boolean;
  onFocus?: () => void;
}) {
  const { c } = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        minHeight: 48,
        borderRadius: radius.md,
        borderWidth: edge,
        borderColor: c.field,
        backgroundColor: c.surface,
        paddingHorizontal: 12,
      }}
    >
      <MagnifyingGlass size={22} color={c.text2} />
      <TextInput
        testID={testID}
        accessibilityRole="search"
        accessibilityLabel={placeholder}
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        placeholder={placeholder}
        placeholderTextColor={c.text2}
        autoFocus={autoFocus}
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
        returnKeyType="search"
        maxFontSizeMultiplier={2}
        selectionColor={c.accentText}
        style={{
          flex: 1,
          minHeight: 46,
          fontSize: 17,
          fontFamily: fontFamily.regular,
          color: c.text,
        }}
      />
    </View>
  );
}
