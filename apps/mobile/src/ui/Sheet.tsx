import { useEffect, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Pressable, View, useWindowDimensions } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { motion, radius, useTheme } from "../theme";
import { X } from "phosphor-react-native";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { useModalGate } from "./modalGate";
import { Glass } from "./Glass";
import { Text } from "./Text";

const ease = Easing.bezier(0.2, 0, 0, 1);

/** Bottom sheet: scrim tap or Close dismisses. Mounts while animating out. */
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  const { c } = useTheme();
  const { height } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const gated = useModalGate(mounted);
  const y = useSharedValue(height);
  useEffect(() => {
    if (visible) { setMounted(true); y.value = withTiming(0, { duration: motion.sheetIn, easing: ease }); }
    else if (mounted) y.value = withTiming(height, { duration: motion.sheetOut, easing: ease }, (done) => { if (done) runOnJS(setMounted)(false); });
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const a = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const s = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, y.value / height) }));
  return (
    <Modal visible={gated} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: "flex-end" }}>
        <Animated.View style={[{ position: "absolute", inset: 0, backgroundColor: c.scrim }, s]}>
          <Pressable accessibilityLabel="Close" style={{ flex: 1 }} onPress={onClose} />
        </Animated.View>
        <Animated.View accessibilityViewIsModal style={[{ maxHeight: height * 0.85 }, a]}>
          <Glass style={{ borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 20 + bottom, gap: 16 }}>
            <View style={{ alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: c.field, opacity: 0.5 }} />
            {title ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Text variant="title" accessibilityRole="header" maxFontSizeMultiplier={1.3} style={{ flex: 1 }}>{title}</Text>
                <IconButton icon={X} label="Close" onPress={onClose} />
              </View>
            ) : null}
            {children}
          </Glass>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Dialog({ visible, onClose, title, body, confirm, onConfirm, danger }: { visible: boolean; onClose: () => void; title: string; body?: string; confirm: string; onConfirm: () => void; danger?: boolean }) {
  const { c } = useTheme();
  const gated = useModalGate(visible);
  return (
    <Modal visible={gated} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: c.scrim, alignItems: "center", justifyContent: "center", padding: 24 }} accessibilityViewIsModal>
        <Glass tone="bg" style={{ width: "100%", maxWidth: 400, borderRadius: radius.xl, padding: 24, gap: 12 }}>
          <Text variant="heading" accessibilityRole="header">{title}</Text>
          {body ? <Text tone="secondary">{body}</Text> : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
            <Button label="Cancel" kind="ghost" onPress={onClose} />
            <Button label={confirm} kind={danger ? "danger" : "fern"} onPress={() => { onConfirm(); onClose(); }} />
          </View>
        </Glass>
      </View>
    </Modal>
  );
}
