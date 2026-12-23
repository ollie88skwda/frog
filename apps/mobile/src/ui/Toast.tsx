import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { radius, useTheme } from "../theme";
import { Glass } from "./Glass";
import { Text } from "./Text";

type T = { id: number; message: string; undo?: () => void };
const Ctx = createContext<(message: string, undo?: () => void) => void>(() => {});
export const useToast = () => useContext(Ctx);

/** Single toast; with `undo` it stays 6s (undo window) else 3s. Sits above the tab bar. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const [t, setT] = useState<T | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const n = useRef(0);
  const show = useCallback((message: string, undo?: () => void) => {
    if (timer.current) clearTimeout(timer.current);
    setT({ id: ++n.current, message, undo });
    timer.current = setTimeout(() => setT(null), undo ? 6000 : 3000);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return (
    <Ctx.Provider value={show}>
      {children}
      {t ? (
        <Animated.View key={t.id} entering={FadeInDown.duration(200)} exiting={FadeOutDown.duration(150)} accessibilityLiveRegion="polite"
          style={{ position: "absolute", left: 20, right: 20, bottom: bottom + 64 }}>
         <Glass tone="action" interactive style={{ flexDirection: "row", alignItems: "center", minHeight: 52, paddingLeft: 16, borderRadius: radius.lg, overflow: "hidden" }}>
          <View style={{ flex: 1, paddingVertical: 12, paddingRight: 16 }}><Text variant="label" tone="inverse">{t.message}</Text></View>
          {t.undo ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Undo" onPress={() => { t.undo?.(); setT(null); }} style={{ minHeight: 44, minWidth: 64, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 }}>
              <Text variant="label" weight="bold" tone="inverse">Undo</Text>
            </Pressable>
          ) : null}
         </Glass>
        </Animated.View>
      ) : null}
    </Ctx.Provider>
  );
}
