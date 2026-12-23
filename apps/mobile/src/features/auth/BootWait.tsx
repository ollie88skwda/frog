import { reloadAppAsync } from "expo";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useTheme } from "../../theme";
import { Button, Text } from "../../ui";

const SLOW_MS = 6000;

/** First launch with nothing on the phone yet: Frog has to reach the account before it can show anything. */
export function BootWait() {
  const { c } = useTheme();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <View
      testID="screen-boot-wait"
      style={{
        flex: 1,
        backgroundColor: c.bg,
        alignItems: "center",
        justifyContent: "center",
        padding: 32,
        gap: 16,
      }}
    >
      {slow ? (
        <>
          <Text
            variant="title"
            accessibilityRole="header"
            style={{ textAlign: "center" }}
          >
            Can&apos;t connect
          </Text>
          <Text tone="secondary" style={{ textAlign: "center" }}>
            Frog needs the internet the first time you open it. Check your
            connection, then try again.
          </Text>
          <Button
            testID="boot-retry"
            full
            kind="fern"
            label="Try again"
            onPress={() => void reloadAppAsync("first launch retry")}
          />
        </>
      ) : (
        <>
          <ActivityIndicator size="large" color={c.accentText} />
          <Text tone="secondary">Opening Frog…</Text>
        </>
      )}
    </View>
  );
}
