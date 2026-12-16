import { Pressable } from "react-native";
import { Sheet, Text } from "../../ui";

export function VoicePicker({ options, onPick, onClose }: { options: { id: string; name: string }[]; onPick: (id: string) => void; onClose: () => void }) {
  return (
    <Sheet visible={options.length > 0} onClose={onClose} title="Which exercise?">
      {options.map((o, i) => (
        <Pressable key={o.id} testID={`voice-pick-${i}`} accessibilityRole="button" accessibilityLabel={o.name}
          onPress={() => onPick(o.id)} style={{ minHeight: 48, justifyContent: "center" }}>
          <Text variant="body">{o.name}</Text>
        </Pressable>
      ))}
    </Sheet>
  );
}
