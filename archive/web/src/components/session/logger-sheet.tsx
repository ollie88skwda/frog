import {
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  cssEase,
  DUR_SHEET_IN,
  DUR_SHEET_OUT,
  EASE_IN,
  EASE_OUT,
} from "@/lib/motion";
import { reducedMotion } from "./haptics";

// The session's bottom logger (boss 2026-12-06). It overlays the set list
// instead of sitting in flow under it, so opening the number pad grows the
// sheet upward over the list and nothing above it moves: the exercise title
// never scrolls away. The list keeps a bottom inset equal to the sheet's
// resting height (pad closed), so its last row sits right on the sheet.
//
// A grab handle drags the sheet down to a peek (handle + the Now row) to read
// the sets behind it, and back up; a tap (or Enter/Space) on the handle
// toggles it, and touching the peeking sheet's content brings it back up.
// Release snaps to the nearer end, or the flick direction. All motion is one
// WAAPI transform on the sheet (no CSS transition: a transition would outrank
// the number pad's own WAAPI FLIP of the same element in the cascade), and
// the list's inset change is FLIPped with one transform so it glides along.

/** Gap kept under the peek row when there is no home indicator. */
const PEEK_GAP = 8;

export function LoggerSheet({
  children,
  contentRef,
  onInsetChange,
}: {
  children: ReactNode;
  /** The set list's content box: gets the bottom inset, FLIPped on toggle. */
  contentRef: RefObject<HTMLElement | null>;
  /** Called after the inset changes (re-pin the list to its bottom). */
  onInsetChange: () => void;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  /** Visible height while collapsed, measured when it collapses. */
  const peekRef = useRef(0);
  /** Where the sheet sits (px down from open) when the toggle starts. */
  const fromRef = useRef<number | null>(null);
  const anim = useRef<Animation | null>(null);
  const drag = useRef<{
    startY: number;
    base: number;
    max: number;
    lastY: number;
    lastT: number;
    v: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);

  /** Handle + the peek row (Now row or done line) + the bottom inset. */
  function measurePeek(): number {
    const s = sheetRef.current;
    if (!s) return 0;
    const top = s.getBoundingClientRect().top;
    const row = s.querySelector("[data-sheet-peek]");
    const handle = s.querySelector("[data-sheet-handle]");
    const bottom = (row ?? handle)?.getBoundingClientRect().bottom ?? top;
    const safe =
      s.querySelector<HTMLElement>("[data-sheet-safe]")?.offsetHeight ?? 0;
    return Math.round(bottom - top + Math.max(PEEK_GAP, safe));
  }
  /** Current on-screen offset (px down from open), mid-animation included. */
  function currentY(): number {
    const s = sheetRef.current;
    if (!s) return 0;
    const t = getComputedStyle(s).transform;
    return t && t !== "none" ? new DOMMatrix(t).m42 : 0;
  }
  const restY = (isCollapsed: boolean) =>
    isCollapsed
      ? Math.max(0, (sheetRef.current?.offsetHeight ?? 0) - peekRef.current)
      : 0;

  /** The list's bottom inset: what the resting sheet covers. */
  function syncInset() {
    const s = sheetRef.current;
    const c = contentRef.current;
    if (!s || !c) return;
    // The open number pad overlays the list; it never adds to the inset.
    const pad = s.querySelector<HTMLElement>("[data-pad-host]");
    const covered = collapsed
      ? peekRef.current
      : s.offsetHeight - (pad?.offsetHeight ?? 0);
    const next = `${Math.max(0, Math.round(covered))}px`;
    if (c.style.paddingBottom !== next) {
      c.style.paddingBottom = next;
      onInsetChange();
    }
  }
  const syncRef = useRef(syncInset);
  syncRef.current = syncInset;

  // biome-ignore lint/correctness/useExhaustiveDependencies: mount only; reads live refs
  useEffect(() => {
    const s = sheetRef.current;
    if (!s || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      // Collapsed and the content changed height: keep the same peek.
      if (sheetRef.current?.dataset.collapsed === "true" && !anim.current)
        s.style.transform = `translateY(${restY(true)}px)`;
      syncRef.current();
    });
    ro.observe(s);
    return () => ro.disconnect();
  }, []);

  // Collapse / expand: the sheet slides from where it is to its rest pose and
  // the list's inset change is FLIPped so its rows ride along.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs per toggle
  useLayoutEffect(() => {
    const s = sheetRef.current;
    const c = contentRef.current;
    const from = fromRef.current;
    fromRef.current = null;
    if (!s) return;
    const to = restY(collapsed);
    const last = c?.lastElementChild ?? c;
    const before = last?.getBoundingClientRect().bottom ?? 0;
    syncInset();
    const shift = before - (last?.getBoundingClientRect().bottom ?? 0);
    anim.current?.cancel();
    anim.current = null;
    s.style.transform = to < 0.5 ? "" : `translateY(${to}px)`;
    if (from == null || reducedMotion()) return;
    const timing: KeyframeAnimationOptions = {
      duration: (collapsed ? DUR_SHEET_OUT : DUR_SHEET_IN) * 1000,
      easing: cssEase(collapsed ? EASE_IN : EASE_OUT),
    };
    if (Math.abs(from - to) > 0.5) {
      const a = s.animate(
        [
          { transform: `translateY(${from}px)` },
          { transform: `translateY(${to}px)` },
        ],
        timing,
      );
      anim.current = a;
      a.finished.then(
        () => {
          if (anim.current === a) anim.current = null;
        },
        () => {},
      );
    }
    if (c && Math.abs(shift) > 0.5)
      c.animate(
        [{ transform: `translateY(${shift}px)` }, { transform: "none" }],
        timing,
      );
  }, [collapsed]);

  function toggle(next: boolean, from = currentY()) {
    if (next === collapsed) {
      // A drag that ends where it started: settle back without a toggle.
      fromRef.current = from;
      const s = sheetRef.current;
      if (s && Math.abs(from - restY(collapsed)) > 0.5 && !reducedMotion()) {
        const to = restY(collapsed);
        s.style.transform = to < 0.5 ? "" : `translateY(${to}px)`;
        anim.current = s.animate(
          [
            { transform: `translateY(${from}px)` },
            { transform: `translateY(${to}px)` },
          ],
          { duration: DUR_SHEET_OUT * 1000, easing: cssEase(EASE_OUT) },
        );
      }
      return;
    }
    if (next) peekRef.current = measurePeek();
    fromRef.current = from;
    setCollapsed(next);
  }

  function onPointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    const s = sheetRef.current;
    if (!s || (e.pointerType === "mouse" && e.button !== 0)) return;
    const y = currentY();
    anim.current?.cancel();
    anim.current = null;
    s.style.transform = y < 0.5 ? "" : `translateY(${y}px)`;
    if (!collapsed) peekRef.current = measurePeek();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      startY: e.clientY,
      base: y,
      max: Math.max(0, s.offsetHeight - peekRef.current),
      lastY: e.clientY,
      lastT: e.timeStamp,
      v: 0,
      moved: false,
    };
  }
  function onPointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    const s = sheetRef.current;
    if (!d || !s) return;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.abs(dy) < 6) return;
    d.moved = true;
    const dt = e.timeStamp - d.lastT;
    if (dt > 0) d.v = (e.clientY - d.lastY) / dt;
    d.lastY = e.clientY;
    d.lastT = e.timeStamp;
    const y = Math.min(d.max, Math.max(0, d.base + dy));
    s.style.transform = y < 0.5 ? "" : `translateY(${y}px)`;
  }
  function onPointerUp(e: ReactPointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return; // a tap: the click handler toggles
    suppressClick.current = true;
    const y = Math.min(d.max, Math.max(0, d.base + e.clientY - d.startY));
    // A flick decides; otherwise the nearer end.
    const down = Math.abs(d.v) > 0.4 ? d.v > 0 : y > d.max / 2;
    toggle(down, y);
  }

  const label = collapsed ? "Show the logger" : "Hide the logger to see sets";
  return (
    <div
      ref={sheetRef}
      data-logger-sheet
      data-collapsed={collapsed ? "true" : "false"}
      data-testid="logger-sheet"
      // Touching the peeking sheet's content brings it back up first.
      onPointerDownCapture={(e) => {
        if (collapsed && !(e.target as Element).closest("[data-sheet-handle]"))
          toggle(false);
      }}
      // Never taller than the list area minus one set row and its gap, so
      // the last logged set (and the list's Add a set) stays reachable on a
      // short screen or with the keyboard up; the entry panel scrolls inside
      // itself instead (same floor the in-flow layout had). With the number
      // pad open the sheet overlays the list anyway, so it may use the full
      // height and keep the active value clear of the pad.
      className="absolute inset-x-0 bottom-0 z-10 flex max-h-[calc(100%-clamp(40px,5.4dvh,48px)-20px)] flex-col has-[[data-pad-host]]:max-h-full"
    >
      {/* The surface. The number pad's rise (pad-sheet.ts) moves this
          layer; the collapse moves the outer one, so the two transforms
          never fight over one element. */}
      <div
        data-logger-body
        className="flex min-h-0 flex-col rounded-t-lg bg-surface shadow-[0_-6px_20px_-12px_rgb(0_0_0/0.28)]"
      >
        <button
          type="button"
          data-sheet-handle
          data-no-swipe
          aria-label={label}
          aria-expanded={!collapsed}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            const d = drag.current;
            drag.current = null;
            if (d?.moved) toggle(collapsed);
          }}
          onClick={() => {
            if (suppressClick.current) {
              suppressClick.current = false;
              return;
            }
            toggle(!collapsed);
          }}
          // A 28px strip whose hit area reaches 16px above the sheet (44px
          // total); the bar on the sheet's own fill is the visible affordance.
          className="relative flex h-7 w-full shrink-0 cursor-grab touch-none items-center justify-center rounded-t-lg before:absolute before:inset-x-0 before:-top-4 before:h-4 active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-focus"
          data-testid="logger-handle"
        >
          <span
            aria-hidden="true"
            className="h-1 w-9 rounded-full bg-(--color-border-field)"
          />
        </button>
        {children}
      </div>
      <span
        aria-hidden="true"
        data-sheet-safe
        className="pointer-events-none absolute bottom-0 h-[env(safe-area-inset-bottom)] w-0"
      />
    </div>
  );
}
