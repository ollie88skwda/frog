import { ActionSheetIOS, Alert, Platform } from "react-native";

/**
 * The one way to ask before something that cannot be undone. `action` repeats the verb and the thing: "Delete routine".
 * The system sheet opens above whatever is on screen, an open Sheet included.
 * Anything that can be undone does not ask: do it and call `toast(message, undo)` (`UndoBar` in the workout).
 */
export function confirmDestructive({
  title,
  message,
  action,
  onConfirm,
}: {
  title: string;
  message?: string;
  action: string;
  onConfirm: () => void;
}) {
  if (Platform.OS !== "ios") {
    Alert.alert(title, message, [
      { text: "Cancel", style: "cancel" },
      { text: action, style: "destructive", onPress: onConfirm },
    ]);
    return;
  }
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title,
      message,
      options: [action, "Cancel"],
      destructiveButtonIndex: 0,
      cancelButtonIndex: 1,
    },
    (i) => {
      if (i === 0) onConfirm();
    },
  );
}
