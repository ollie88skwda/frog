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
const calls: [string, unknown][] = [];
mock.module("../../engine", () => ({
  useCall: () => (m: string, a: unknown) => {
    calls.push([m, a]);
    return {};
  },
}));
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
const render = (b: object, edit: object | null = null, weight = "kg") => {
  let out: Node | null = null;
  for (let i = 0; i < 3; i++) {
    at = 0;
    out = find(
      LoggerHost({
        view: { session: { id: "s" }, units: { weight, distance: "km" } },
        block: b,
        edit,
        warmHead: null,
        bottomInset: 0,
        compact: false,
        apply: { n: 0, values: {} },
        topSet: false,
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
    onAdjust: (f: string, v: number | null) => void;
    onLog: () => void;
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

/** What Save sends after `change` on a set logged as 50 kg x 8. */
const saved = (
  unit: string,
  change: (l: ReturnType<typeof render>) => void,
  over: object = {},
) => {
  cells = [];
  calls.length = 0;
  const b = block(50, 8);
  const set = {
    ...b.sets[0]!,
    rir: 2,
    rirMin: null,
    rirMax: null,
    durationSec: null,
    distanceM: null,
    plannedRirMin: null,
    plannedRirMax: null,
    ...over,
  };
  const on = { ...b, sets: [set] };
  change(render(on, set, unit));
  render(on, set, unit).onLog();
  return calls
    .filter(([m]) => m === "set.update")
    .map(([, a]) => (a as { patch: object }).patch);
};
test("fixing a set sends only what changed", () => {
  expect(saved("lb", (l) => l.onAdjust("reps", 9))).toEqual([{ reps: 9 }]);
  expect(saved("kg", (l) => l.onAdjust("weight", 52.5))).toEqual([
    { weightKg: 52.5 },
  ]);
  expect(
    saved("lb", (l) => l.onAdjust("reps", 9), {
      rir: null,
      rirMin: 1,
      rirMax: 3,
    }),
  ).toEqual([{ reps: 9 }]);
  expect(saved("lb", (l) => l.onAdjust("rir", 3))).toEqual([{ rir: 3 }]);
  expect(saved("lb", () => {})).toEqual([]);
});
