import {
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

// Number pad bottom-sheet motion (boss 2026-11-29: the slide-up "doesn't look
// right"). The pad is in flow inside the entry panel's pinned footer, so
// opening it really does grow the panel and shrink the set list above it.
// Instead of animating any height, the layout changes at once and every
// visible piece is FLIPped back with transforms only, on the compositor:
//
// - the panel (Now row, values, ruler, pad) rises from where it was, so the
//   pad comes up from behind the Log dock and the active value rides with it;
// - the dock gets the exact opposite offset, so Log never moves;
// - the set list's direct children follow the panel's top edge. While that
//   runs the list keeps its larger size (a temporary negative margin under
//   the panel), so nothing it shows is clipped by its own scroll box.
//
// Closing keeps the pad mounted for the slide down, then drops it, the margin
// and the held transforms in one frame. A toggle mid-flight starts from the
// on-screen (transformed) positions, so it reverses without a jump. Reduced
// motion: no animation at all.

type Snap = {
  panel: number;
  dock: number;
  kids: Map<Element, number>;
  scrollH: number;
  scrollTop: number;
  pinned: boolean;
};

const top = (el: Element) => el.getBoundingClientRect().top;

function scrollOf(panel: HTMLElement): HTMLElement | null {
  return (
    panel
      .closest('[data-testid="session-panel"]')
      ?.querySelector<HTMLElement>('[data-testid="session-scroll"]') ?? null
  );
}

function kidsOf(scroll: HTMLElement | null): HTMLElement[] {
  if (!scroll) return [];
  return Array.from(scroll.children).filter(
    (c): c is HTMLElement => c instanceof HTMLElement && c.offsetParent != null,
  );
}

export function usePadSheet(
  open: boolean,
  refs: {
    panel: RefObject<HTMLElement | null>;
    dock: RefObject<HTMLElement | null>;
    pad: RefObject<HTMLElement | null>;
  },
) {
  const [exiting, setExiting] = useState(false);
  const snap = useRef<Snap | null>(null);
  const live = useRef<{ cleanup: () => void } | null>(null);

  /** Ends whatever is running and puts the DOM in its plain layout. */
  function settle() {
    const cur = live.current;
    live.current = null;
    cur?.cleanup();
  }

  /** Call right before the state change that opens or closes the pad. */
  function beforeToggle(next: boolean) {
    const panel = refs.panel.current;
    const dock = refs.dock.current;
    if (!panel || !dock || next === open || reducedMotion()) {
      snap.current = null;
      settle();
      if (!next) setExiting(false);
      return;
    }
    const scroll = scrollOf(panel);
    // Where things are on screen right now, transforms included.
    const kids = new Map<Element, number>();
    for (const k of kidsOf(scroll)) kids.set(k, top(k));
    const s: Snap = {
      panel: top(panel),
      dock: top(dock),
      kids,
      scrollH: 0,
      scrollTop: 0,
      pinned: true,
    };
    settle();
    if (scroll) {
      s.scrollH = scroll.clientHeight;
      s.scrollTop = scroll.scrollTop;
      s.pinned =
        scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight <= 2;
    }
    snap.current = s;
    if (!next) setExiting(true);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: refs only; runs per toggle
  useLayoutEffect(() => {
    // A close cut short leaves the still-mounted pad hidden; opening shows it.
    if (open && refs.pad.current) refs.pad.current.style.display = "";
    const s = snap.current;
    snap.current = null;
    const panel = refs.panel.current;
    const dock = refs.dock.current;
    if (!s || !panel || !dock) return;
    const scroll = scrollOf(panel);
    const pad = refs.pad.current;
    const pin = () => {
      if (scroll && s.pinned) scroll.scrollTop = scroll.scrollHeight;
    };

    // Target layout (F): open = what is on screen now; close = without the pad.
    if (pad) pad.style.display = open ? "" : "none";
    pin();
    const f = {
      panel: top(panel),
      dock: top(dock),
      kids: new Map(kidsOf(scroll).map((k) => [k, top(k)] as const)),
      scrollH: scroll?.clientHeight ?? 0,
    };
    if (!open && pad) pad.style.display = "";

    // Animation layout (L): the set list held at the larger of its two sizes.
    let margin = 0;
    if (scroll) {
      if (!s.pinned) scroll.scrollTop = s.scrollTop;
      const cur = scroll.clientHeight;
      margin = Math.max(s.scrollH, f.scrollH) - cur;
      if (margin > 0) scroll.style.marginBottom = `${-margin}px`;
      if (s.pinned) scroll.scrollTop = scroll.scrollHeight;
      else scroll.scrollTop = s.scrollTop;
    }
    const lPanel = top(panel);
    const lDock = top(dock);

    const timing: KeyframeAnimationOptions = {
      duration: (open ? DUR_SHEET_IN : DUR_SHEET_OUT) * 1000,
      easing: cssEase(open ? EASE_OUT : EASE_IN),
      fill: "forwards",
    };
    const y = (px: number) => ({
      transform: Math.abs(px) < 0.5 ? "none" : `translateY(${px}px)`,
    });
    // Each element is held at its start pose (inline transform) for the
    // frame that pays for the new layout, and the slide starts after that
    // frame has painted: Safari otherwise anchors the clock before that
    // heavy frame and the first visible frame lands most of the way up.
    const moves: [HTMLElement, number, number][] = [];
    const move = (el: HTMLElement, from: number, to: number) => {
      if (Math.abs(from) < 0.5 && Math.abs(to) < 0.5) return;
      el.style.transform = y(from).transform;
      moves.push([el, from, to]);
    };
    // Panel: from where it was to its target. The dock gets the opposite
    // panel offset on top of its own, so its on-screen path is straight.
    const p0 = s.panel - lPanel;
    const p1 = f.panel - lPanel;
    move(panel, p0, p1);
    move(dock, s.dock - lDock - p0, f.dock - lDock - p1);
    for (const k of kidsOf(scroll)) {
      const from = s.kids.get(k);
      const to = f.kids.get(k);
      if (from == null || to == null) continue;
      const l = top(k);
      move(k, from - l, to - l);
    }

    const anims: Animation[] = [];
    let raf = 0;
    const cleanup = () => {
      cancelAnimationFrame(raf);
      for (const a of anims) a.cancel();
      for (const [el] of moves) el.style.transform = "";
      if (scroll) scroll.style.marginBottom = "";
      pin();
      if (!open) {
        if (pad) pad.style.display = "none";
        setExiting(false);
      }
    };
    if (!moves.length) {
      cleanup();
      return;
    }
    const run = { cleanup };
    live.current = run;
    raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        if (live.current !== run) return;
        for (const [el, from, to] of moves)
          anims.push(el.animate([y(from), y(to)], timing));
        // `finished` resolves before the next frame paints, so dropping the
        // held transforms, the margin and (closing) the pad is one frame.
        Promise.all(anims.map((a) => a.finished)).then(
          () => {
            if (live.current === run) settle();
          },
          () => {},
        );
      });
    });
  }, [open]);

  // Unmount mid-animation (a set was logged, exercise switched): restore.
  // biome-ignore lint/correctness/useExhaustiveDependencies: unmount only
  useEffect(() => () => settle(), []);

  return { beforeToggle, exiting };
}
