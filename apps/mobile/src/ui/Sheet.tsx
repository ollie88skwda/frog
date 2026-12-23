import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Keyboard, KeyboardAvoidingView, Modal, Pressable, ScrollView, TextInput, View, useWindowDimensions } from "react-native";
import { GestureDetector, GestureHandlerRootView, usePanGesture } from "react-native-gesture-handler";
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { motion, radius, useTheme } from "../theme";
import { X } from "phosphor-react-native";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { useModalGate } from "./modalGate";
import { Glass } from "./Glass";
import { Text } from "./Text";
import { ToastHost } from "./Toast";

const ease = Easing.bezier(0.2, 0, 0, 1);

/**
 * The one bottom sheet: grab handle, title, X. X, a tap outside and a swipe down on the title all close it, so no extra Close or Done.
 * `footer` is pinned and only for a button that commits something. `scroll` scrolls the body between title and footer.
 * One sheet at a time: close this one before opening the next.
 */
export function Sheet({ visible, onClose, title, children, footer, scroll }: { visible: boolean; onClose: () => void; /** always give one; undefined only while the thing it names is closing */ title: string | undefined; children: ReactNode; footer?: ReactNode; scroll?: boolean }) {
  const { c } = useTheme();
  const { height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const gated = useModalGate(mounted);
  const y = useSharedValue(height);
  useEffect(() => {
    if (visible) { setMounted(true); y.value = withTiming(0, { duration: motion.sheetIn, easing: ease }); }
    else if (mounted) y.value = withTiming(height, { duration: motion.sheetOut, easing: ease }, (done) => { if (done) runOnJS(setMounted)(false); });
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useRef(visible);
  useEffect(() => { shown.current = visible; }, [visible]);
  // The keyboard makes the body shorter; bring the field being typed in back above the footer.
  const frame = useRef<ComponentRef<typeof View>>(null);
  const body = useRef<ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);
  useEffect(() => {
    if (!mounted || !scroll) return;
    const sub = Keyboard.addListener("keyboardDidShow", () => {
      const field = TextInput.State.currentlyFocusedInput();
      if (!field) return;
      frame.current?.measureInWindow((_x, top0, _w, h0) => field.measureInWindow((_fx, fy, _fw, fh) => {
        const hidden = fy + Math.min(fh, h0) + 8 - (top0 + h0);
        if (hidden > 0) body.current?.scrollTo({ y: offset.current + hidden, animated: true });
      }));
    });
    return () => sub.remove();
  }, [mounted, scroll]);
  const swiped = () => {
    onClose();
    // The owner may keep it open (unsaved changes): slide back up.
    setTimeout(() => { if (shown.current) y.value = withTiming(0, { duration: motion.sheetOut, easing: ease }); }, 100);
  };
  const drag = usePanGesture({
    activeOffsetY: 8, failOffsetY: -8,
    onUpdate: (e) => { "worklet"; y.value = Math.max(0, e.translationY); },
    onDeactivate: (e) => { "worklet"; if (e.translationY > 80 || (e.translationY > 0 && e.velocityY > 800)) runOnJS(swiped)(); else y.value = withTiming(0, { duration: motion.sheetOut, easing: ease }); },
  });
  const a = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const s = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, y.value / height) }));
  return (
    <Modal visible={gated} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, paddingTop: top, justifyContent: "flex-end" }}>
        <Animated.View style={[{ position: "absolute", inset: 0, backgroundColor: c.scrim }, s]}>
          <Pressable accessibilityLabel="Close" style={{ flex: 1 }} onPress={onClose} />
        </Animated.View>
        <Animated.View accessibilityViewIsModal style={[{ maxHeight: height * 0.85, flexShrink: 1 }, a]}>
          <Glass style={{ flexShrink: 1, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 20 + bottom, gap: 16 }}>
            <GestureDetector gesture={drag}>
              <View collapsable={false} style={{ gap: 16 }}>
                <View style={{ alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: c.field, opacity: 0.5 }} />
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <Text variant="title" accessibilityRole="header" maxFontSizeMultiplier={1.3} style={{ flex: 1 }}>{title}</Text>
                  <IconButton icon={X} label="Close" onPress={onClose} />
                </View>
              </View>
            </GestureDetector>
            <ToastHost inline on={visible} />
            {scroll ? <View ref={frame} collapsable={false} style={{ flexShrink: 1 }}><ScrollView ref={body} onScroll={(e) => { offset.current = e.nativeEvent.contentOffset.y; }} scrollEventThrottle={16} style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={false} contentContainerStyle={{ gap: 16 }}>{children}</ScrollView></View> : children}
            {footer}
          </Glass>
        </Animated.View>
      </KeyboardAvoidingView>
      </GestureHandlerRootView>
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
          <ToastHost inline on={visible} />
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
