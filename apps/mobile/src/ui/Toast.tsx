import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, type StyleProp, View, type ViewStyle } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { radius, useTheme } from "../theme";
import { Glass } from "./Glass";
import { Text } from "./Text";
import { addHost, dropHost, topHost } from "./toastHosts";

type T = { id: number; message: string; undo?: () => void };
type Hosts = { t: T | null; top: number; add: (id: number) => void; drop: (id: number) => void; clear: () => void };
const Ctx = createContext<(message: string, undo?: () => void) => void>(() => {});
const HostCtx = createContext<Hosts>({ t: null, top: 0, add() {}, drop() {}, clear() {} });
export const useToast = () => useContext(Ctx);

let nextHost = 0;

/** Single toast; with `undo` it stays 6s (undo window) else 3s. It shows in the `ToastHost` that opened last. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<T | null>(null);
  const [hosts, setHosts] = useState<number[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const n = useRef(0);
  const show = useCallback((message: string, undo?: () => void) => {
    if (timer.current) clearTimeout(timer.current);
    setT({ id: ++n.current, message, undo });
    timer.current = setTimeout(() => setT(null), undo ? 6000 : 3000);
  }, []);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const add = useCallback((id: number) => setHosts((h) => addHost(h, id)), []);
  const drop = useCallback((id: number) => setHosts((h) => dropHost(h, id)), []);
  const clear = useCallback(() => setT(null), []);
  const top = topHost(hosts);
  const value = useMemo(() => ({ t, top, add, drop, clear }), [t, top, add, drop, clear]);
  return (
    <Ctx.Provider value={show}>
      <HostCtx.Provider value={value}>
        {children}
        {top === 0 && t ? <Floating t={t} clear={clear} /> : null}
      </HostCtx.Provider>
    </Ctx.Provider>
  );
}

/**
 * A place toasts can show. iOS draws the workout, every page over it and every Modal above the root view, so each has its own.
 * `inline` sits in the layout instead of floating over the bottom, where the workout has its Log button and a sheet its Save.
 * `on` is false while its sheet closes, so the message goes straight to the screen under it.
 */
export function ToastHost({ on = true, inline, style }: { on?: boolean; inline?: boolean; /** margins, only there while a message shows */ style?: StyleProp<ViewStyle> }) {
  const { t, top, add, drop, clear } = useContext(HostCtx);
  const [id] = useState(() => ++nextHost);
  useEffect(() => {
    if (!on) return;
    add(id);
    return () => drop(id);
  }, [on, id, add, drop]);
  if (!on || top !== id || !t) return null;
  return inline ? <Bar t={t} clear={clear} style={style} /> : <Floating t={t} clear={clear} />;
}

/** Above the tab bar. */
function Floating({ t, clear }: { t: T; clear: () => void }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <Animated.View key={t.id} entering={FadeInDown.duration(200)} exiting={FadeOutDown.duration(150)} style={{ position: "absolute", left: 20, right: 20, bottom: bottom + 64 }}>
      <Bar t={t} clear={clear} />
    </Animated.View>
  );
}

function Bar({ t, clear, style }: { t: T; clear: () => void; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <Glass tone="action" interactive accessibilityLiveRegion="polite" style={[{ flexDirection: "row", alignItems: "center", minHeight: 52, paddingLeft: 16, borderRadius: radius.lg, overflow: "hidden" }, style]}>
      <View style={{ flex: 1, paddingVertical: 12, paddingRight: 16 }}>
        <Text variant="label" style={{ color: c.onAction }}>
          {t.message}
        </Text>
      </View>
      {t.undo ? (
        <Pressable
          testID="toast-undo"
          accessibilityRole="button"
          accessibilityLabel="Undo"
          onPress={() => {
            t.undo?.();
            clear();
          }}
          style={{ minHeight: 44, minWidth: 64, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 }}
        >
          <Text variant="label" weight="bold" style={{ color: c.onAction }}>
            Undo
          </Text>
        </Pressable>
      ) : null}
    </Glass>
  );
}
