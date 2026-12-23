// A very small renderer so screen behaviour can be tested with bun (the workspace has no React test renderer):
// real screen code, the fixture engine, and `src/ui` replaced by plain host nodes.
import { mock } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createFakeEngine } from "../../engine/fake";

// biome-ignore lint/suspicious/noExplicitAny: a test double for React's element tree
type Any = any;
export type Node = { type: string; props: Any; children: Node[] };

type Cell = { v?: Any; deps?: Any[] };
let store = new Map<string, Cell[]>();
let cells: Cell[] = [];
let at = 0;
let dirty = false;
let effects: (() => void)[] = [];
const cell = (init: () => Cell) => {
  cells[at] ??= init();
  return cells[at++]!;
};
const changed = (c: Cell, deps?: Any[]) =>
  !c.deps ||
  !deps ||
  deps.length !== c.deps.length ||
  deps.some((d, i) => !Object.is(d, c.deps![i]));
const useState = (init: Any) => {
  const c = cell(() => ({ v: typeof init === "function" ? init() : init }));
  return [
    c.v,
    (n: Any) => {
      const v = typeof n === "function" ? n(c.v) : n;
      if (!Object.is(v, c.v)) {
        c.v = v;
        dirty = true;
      }
    },
  ];
};
const useRef = (init: Any) => cell(() => ({ v: { current: init } })).v;
const useMemo = (f: () => Any, deps?: Any[]) => {
  const c = cell(() => ({}));
  if (changed(c, deps)) {
    c.v = f();
    c.deps = deps;
  }
  return c.v;
};
const useEffect = (f: () => Any, deps?: Any[]) => {
  const c = cell(() => ({}));
  if (changed(c, deps)) {
    c.deps = deps ?? [];
    effects.push(f);
  }
};
const react = {
  useState,
  useRef,
  useMemo,
  useEffect,
  useLayoutEffect: useEffect,
  useCallback: (f: Any, deps: Any[]) => useMemo(() => f, deps),
  useDeferredValue: (v: Any) => v,
  useSyncExternalStore: (subscribe: Any, get: () => Any) => {
    useEffect(() => subscribe(() => (dirty = true)), []);
    return get();
  },
  useContext: (c: Any) => c?._v,
  createContext: (v: Any) => ({ _v: v, Provider: "Provider" }),
  memo: (f: Any) => f,
  forwardRef: (f: Any) => (p: Any) => f(p, null),
};
mock.module("react", () => ({ ...react, default: react }));
const jsx = (type: Any, props: Any, key?: Any) => ({
  type,
  props: props ?? {},
  key,
});
mock.module("react/jsx-runtime", () => ({
  jsx,
  jsxs: jsx,
  Fragment: "Fragment",
}));
mock.module("react/jsx-dev-runtime", () => ({
  jsxDEV: jsx,
  Fragment: "Fragment",
}));

/** Everything the screens did that a person would see or that leaves the screen. */
export const seen = {
  pushed: [] as Any[],
  toasts: [] as { msg: string; undo?: () => void }[],
  confirms: [] as Any[],
  alerts: [] as { title: string; message?: string; buttons: Any[] }[],
  guards: [] as boolean[],
  calls: [] as { method: string; args: Any }[],
};

export let engine = createFakeEngine();
const call = (method: Any, args: Any = {}) => {
  seen.calls.push({ method, args });
  return engine.call(method, args);
};
mock.module("../../engine", () => ({
  useCall: () => call,
  useEngine: (method: Any, args: Any) => {
    try {
      return { data: engine.call(method, args), error: null };
    } catch (error) {
      return { data: undefined, error };
    }
  },
  useEngineInstance: () => ({ ...engine, call, callAsync: async () => {} }),
  useSyncStatus: () => null,
}));

const hosts = (names: string[]) => Object.fromEntries(names.map((n) => [n, n]));
const router = {
  push: (to: Any) => seen.pushed.push(to),
  replace: (to: Any) => seen.pushed.push(to),
  back: () => seen.pushed.push("back"),
  setParams: () => {},
  canGoBack: () => true,
};
mock.module("expo-router", () => ({
  useRouter: () => router,
  router,
  useLocalSearchParams: () => ({}),
  useFocusEffect: (f: Any) => useEffect(f, []),
  usePreventRemove: () => () => {},
  Redirect: "Redirect",
}));
mock.module("react-native", () => ({
  ...hosts([
    "View",
    "Pressable",
    "ScrollView",
    "TextInput",
    "Modal",
    "ActivityIndicator",
    "KeyboardAvoidingView",
  ]),
  FlatList: (p: Any) =>
    jsx("View", {
      children: p.data?.length
        ? p.data.map((item: Any, index: number) =>
            jsx(
              "View",
              { children: p.renderItem({ item, index }) },
              p.keyExtractor?.(item) ?? index,
            ),
          )
        : p.ListEmptyComponent,
    }),
  useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
  Keyboard: { dismiss() {} },
  Platform: { OS: "ios", select: (o: Any) => o.ios },
  Alert: {
    alert: (title: string, message?: string, buttons: Any[] = []) =>
      seen.alerts.push({ title, message, buttons }),
  },
}));

mock.module("../../ui", () => ({
  ...hosts([
    "Button",
    "IconButton",
    "Text",
    "TextField",
    "MenuRow",
    "NavItem",
    "NavGroup",
    "Card",
    "Chip",
    "Segmented",
    "Pill",
    "Switch2",
    "Stepper",
    "SearchField",
    "Skeleton",
    "Header",
    "ListName",
    "TitleName",
    "SectionHeader",
  ]),
  EmptyState: (p: Any) =>
    jsx("EmptyState", {
      ...p,
      children: p.action
        ? jsx("Button", { label: p.action, onPress: p.onAction })
        : null,
    }),
  Sheet: (p: Any) =>
    p.visible
      ? jsx("Sheet", {
          ...p,
          footer: undefined,
          children: [p.children, p.footer],
        })
      : null,
  Dialog: (p: Any) => (p.visible ? jsx("Dialog", p) : null),
  Page: (p: Any) =>
    jsx("Page", {
      testID: p.testID,
      title: p.title,
      onBack: p.onBack,
      fallback: p.fallback,
      children: [p.right, p.children, p.footer],
    }),
  useToast: () => (msg: string, undo?: () => void) =>
    seen.toasts.push({ msg, undo }),
  useModalGate: (v: boolean) => v,
  confirmDestructive: (c: Any) => seen.confirms.push(c),
  useUnsavedGuard: (d: boolean) => {
    seen.guards.push(d);
    return {
      allow() {},
      ask: (leave: () => void) =>
        d
          ? seen.confirms.push({ title: "Discard changes?", onConfirm: leave })
          : leave(),
    };
  },
}));
mock.module("../../theme", () => ({
  useTheme: () => ({ c: new Proxy({}, { get: () => "#000000" }), mode: "day" }),
  radius: { xs: 4, sm: 8, md: 12, lg: 16, full: 999 },
  space: {},
  fontFamily: {},
  edge: 1,
  gutter: 20,
  hit: 44,
  motion: {},
  TAB_BAR_CLEAR: 0,
}));

const src = join(import.meta.dir, "../..");
const icons = new Set<string>();
for (const f of readdirSync(join(src, "features"), {
  recursive: true,
}) as string[]) {
  if (!f.endsWith(".tsx")) continue;
  for (const m of readFileSync(join(src, "features", f), "utf8").matchAll(
    /import \{([^}]*)\} from "phosphor-react-native"/g,
  ))
    for (const n of m[1]!.split(",")) {
      const name = n
        .replace(/\btype\b/, "")
        .trim()
        .split(" ")[0]!;
      if (name && name !== "Icon") icons.add(name);
    }
}
mock.module("phosphor-react-native", () => hosts([...icons]));
mock.module("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
mock.module("expo-image", () => ({ Image: "Image" }));
mock.module("expo-image-picker", () => ({
  launchImageLibraryAsync: async () => ({ canceled: true }),
}));
mock.module("expo-haptics", () => ({
  notificationAsync() {},
  impactAsync() {},
  selectionAsync() {},
  NotificationFeedbackType: {},
  ImpactFeedbackStyle: {},
}));
mock.module("../logger/ruler", () => ({ Ruler: "Ruler", RULER_HEIGHT: 100 }));
mock.module("./DragList", () => ({ DragList: "DragList" }));
mock.module("../lessons/InfoTip", () => ({ InfoTip: "InfoTip" }));
mock.module("../history/LogPastSheet", () => ({
  LogPastSheet: "LogPastSheet",
}));
mock.module("../history/ImportLink", () => ({ ImportLink: "ImportLink" }));
mock.module("../media/useMediaUrl", () => ({ useMediaUrl: () => null }));
mock.module("../charts/LineChart", () => ({ LineChart: "LineChart" }));
const prefs = new Map<string, string>();
mock.module("../settings/device-prefs", () => ({
  PREF: { firstSide: "firstSide" },
  usePref: (k: string, d: string) => [
    prefs.get(k) ?? d,
    (v: string) => prefs.set(k, v),
  ],
  getPref: (k: string) => prefs.get(k) ?? null,
  setPref: (k: string, v: string) => prefs.set(k, v),
  savedMode: () => "system",
}));

export function reset() {
  engine = createFakeEngine();
  engine.boot({} as never);
  for (const list of Object.values(seen)) list.length = 0;
  prefs.clear();
}

function expand(el: Any, path: string): Node[] {
  if (el == null || typeof el === "boolean") return [];
  if (Array.isArray(el))
    return el.flatMap((x, i) => expand(x, `${path}.${x?.key ?? i}`));
  if (typeof el !== "object")
    return [{ type: "#text", props: { text: String(el) }, children: [] }];
  if (typeof el.type === "function") {
    const me = `${path}/${el.type.name}:${el.key ?? ""}`;
    const parent = [cells, at] as const;
    cells = store.get(me) ?? [];
    store.set(me, cells);
    at = 0;
    const out = el.type(el.props);
    [cells, at] = parent;
    return expand(out, me);
  }
  const children = expand(
    el.props.children,
    `${path}/${el.type}:${el.key ?? ""}`,
  );
  return el.type === "Fragment" || el.type === "Provider"
    ? children
    : [{ type: el.type, props: el.props, children }];
}

/** Render an element; the returned screen re-reads itself after every action. */
export function render(element: () => Any) {
  store = new Map();
  let tree: Node[] = [];
  const draw = () => {
    for (let i = 0; i < 20; i++) {
      dirty = false;
      effects = [];
      tree = expand(element(), "root");
      for (const e of effects) e();
      if (!dirty) return;
    }
    throw new Error("screen never settled");
  };
  draw();
  const all = (nodes: Node[] = tree): Node[] =>
    nodes.flatMap((n) => [n, ...all(n.children)]);
  const textOf = (n: Node): string =>
    n.type === "#text" ? n.props.text : n.children.map(textOf).join("");
  const words = (n: Node) =>
    [
      textOf(n),
      n.props.label,
      n.props.title,
      n.props.sub,
      n.props.body,
      n.props.message,
      n.props.value,
    ]
      .filter((x) => typeof x === "string")
      .join(" ");
  const screen = {
    all,
    /** every string on screen, labels and titles included */
    text: () =>
      all()
        .map((n) => (n.type === "#text" ? n.props.text : words(n)))
        .join("\n"),
    find: (id: string) => all().find((n) => n.props.testID === id),
    byType: (type: string) => all().filter((n) => n.type === type),
    byLabel: (label: string) =>
      all().find(
        (n) =>
          n.props.label === label ||
          n.props.accessibilityLabel === label ||
          n.props.title === label,
      ),
    press(idOrNode: string | Node | undefined) {
      const n =
        typeof idOrNode === "string"
          ? (screen.find(idOrNode) ?? screen.byLabel(idOrNode))
          : idOrNode;
      const f = n?.props.onPress ?? n?.props.onConfirm;
      if (!f)
        throw new Error(
          `nothing to press: ${typeof idOrNode === "string" ? idOrNode : n?.type}`,
        );
      f();
      draw();
    },
    act(f: () => void) {
      f();
      draw();
    },
  };
  return screen;
}
