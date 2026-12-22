// B3: correcting set 1 updates the open set 2, unless he already changed set 2 himself.
// Drives the real LoggerHost through re-renders with a minimal hook runtime (the workspace has no React test renderer).
import { expect, mock, test } from "bun:test";

type Cell = { v?: unknown; deps?: unknown[] };
let cells: Cell[] = [];
let at = 0;
const cell = (init: () => Cell) => {
  const c = cells[at] ?? init();
  cells[at++] = c;
  return c;
};
const useState = (i: unknown) => {
  const c = cell(() => ({
    v: typeof i === "function" ? (i as () => unknown)() : i,
  }));
  return [
    c.v,
    (n: unknown) => {
      c.v = typeof n === "function" ? (n as (x: unknown) => unknown)(c.v) : n;
    },
  ];
};
const useRef = (i: unknown) => cell(() => ({ v: { current: i } })).v;
const useMemo = (f: () => unknown, deps: unknown[]) => {
  const c = cell(() => ({}));
  if (!c.deps || deps.some((d, i) => !Object.is(d, c.deps![i]))) {
    c.v = f();
    c.deps = deps;
  }
  return c.v;
};
const useEffect = (f: () => void, deps: unknown[]) => {
  useMemo(() => {
    f();
    return null;
  }, deps);
};
const react = { useState, useRef, useMemo, useEffect };
mock.module("react", () => ({ ...react, default: react }));
const jsx = (type: unknown, props: object) => ({ type, props });
mock.module("react/jsx-runtime", () => ({ jsx, jsxs: jsx, Fragment: "f" }));
mock.module("react/jsx-dev-runtime", () => ({ jsxDEV: jsx, Fragment: "f" }));
mock.module("react-native", () => ({ View: "View" }));
mock.module("expo-haptics", () => ({
  notificationAsync() {},
  impactAsync() {},
  NotificationFeedbackType: {},
  ImpactFeedbackStyle: {},
}));
mock.module("expo-crypto", () => ({ randomUUID: () => "id" }));
mock.module("../../engine", () => ({ useCall: () => () => ({}) }));
mock.module("../logger", () => ({ Logger: "Logger" }));
mock.module("../../ui", () => ({
  Button: "Button",
  Sheet: "Sheet",
  TextField: "TextField",
  TextScaleCap: "Cap",
}));
mock.module("../settings/device-prefs", () => ({
  PREF: { firstSide: "firstSide" },
  usePref: () => ["left"],
}));
mock.module("./draft", () => ({ loadDrafts: () => ({}), saveDrafts() {} }));
mock.module("./perf", () => ({ mark() {}, markLogStart() {} }));
const { LoggerHost } = await import("./LoggerHost");

type Node = {
  type?: unknown;
  props?: { children?: unknown; [k: string]: unknown };
};
const find = (n: unknown): Node | null => {
  if (Array.isArray(n)) {
    for (const x of n) {
      const r = find(x);
      if (r) return r;
    }
    return null;
  }
  const e = n as Node | null;
  return !e || typeof e !== "object"
    ? null
    : e.type === "Logger"
      ? e
      : find(e.props?.children);
};
const block = (kg: number, reps: number) => ({
  id: "b",
  exercise: {
    id: "e",
    name: "Bench",
    exerciseType: "weight_reps",
    laterality: "bilateral",
  },
  snapshot: {},
  planned: [],
  ghost: [],
  sets: [
    {
      id: "s1",
      setNo: 0,
      setType: "normal",
      side: null,
      weightKg: kg,
      reps,
      rir: 1,
      rirMin: 1,
      rirMax: 1,
    },
  ],
  prefill: {
    setNo: 1,
    setType: "normal",
    weightKg: kg,
    reps,
    rir: 1,
    source: "last-set",
    done: 1,
    of: 3,
  },
});
const noop = () => {};
/** Renders until settled, like React re-running after a state change. */
const render = (b: object) => {
  let out: Node | null = null;
  for (let i = 0; i < 3; i++) {
    at = 0;
    out = find(
      LoggerHost({
        view: { session: { id: "s" }, units: { weight: "kg", distance: "km" } },
        block: b,
        edit: null,
        warmHead: null,
        bottomInset: 0,
        compact: false,
        apply: { n: 0, values: {} },
        topSet: false,
        onNow: noop,
        onLogged: noop,
        onSaved: noop,
        onDeleted: noop,
        onExitEdit: noop,
        onTouch: noop,
        onError: noop,
        onMenu: noop,
        getRestSec: () => null,
      } as never),
    );
  }
  return out!.props as {
    values: { weight: number; reps: number };
    onAdjust: (f: string, v: number) => void;
  };
};

test("B3: the open set follows a corrected set 1", () => {
  cells = [];
  expect(render(block(100, 5)).values).toMatchObject({ weight: 100, reps: 5 });
  expect(render(block(110, 6)).values).toMatchObject({ weight: 110, reps: 6 });
});
test("B3: what he changed himself on set 2 stays", () => {
  cells = [];
  render(block(100, 5)).onAdjust("weight", 105);
  expect(render(block(110, 6)).values).toMatchObject({ weight: 105, reps: 6 });
});
