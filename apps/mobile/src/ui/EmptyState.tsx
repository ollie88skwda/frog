import type { Icon } from "phosphor-react-native";
import { View } from "react-native";
import { useTheme } from "../theme";
import { Button } from "./Button";
import { Text } from "./Text";

export function EmptyState({ icon: I, title, body, action, onAction }: { icon?: Icon; title: string; body?: string; action?: string; onAction?: () => void }) {
  const { c } = useTheme();
  return (
    <View style={{ alignItems: "center", gap: 8, padding: 32 }}>
      {I ? <I size={40} color={c.accentText} weight="duotone" /> : null}
      <Text variant="heading" style={{ textAlign: "center" }}>{title}</Text>
      {body ? <Text tone="secondary" style={{ textAlign: "center" }}>{body}</Text> : null}
      {action ? <Button label={action} onPress={onAction} style={{ marginTop: 8, alignSelf: "center" }} /> : null}
    </View>
  );
}
