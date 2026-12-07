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

// Number pad bottom-sheet motion. The entry panel is an overlay pinned to the
// bottom of the session (logger-sheet.ts), so opening the pad grows the panel
// upward over the set list and nothing behind it moves (boss 2026-12-06: the
// panel overlays the page, it never pushes it). The layout changes at once and
// the visible pieces are FLIPped back with transforms + opacity only:
//
// - the panel (Now row, values, ruler) rises from where it was, so the pad
//   comes up from behind the Log dock and the active value rides with it;
// - the dock gets the exact opposite offset, so Log never moves;
// - the pad itself fades in as it rises (and out as it drops).
//
// Closing keeps the pad mounted for the slide down, then drops it and the held
// transforms in one frame. A toggle mid-flight starts from the on-screen
// (transformed) positions, so it reverses without a jump. Reduced motion: the
// pad cross-fades in place, no travel (it used to snap with no motion at all).

type Snap = { panel: number; dock: number; padOpacity: number };

const top = (el: Element) => el.getBoundingClientRect().top;

/** What rises with the pad: the whole logger sheet (its fill, handle and the
 * entry panel together), so no surface edge snaps ahead of the content. */
const moverOf = (panel: HTMLElement | null) =>
  panel?.closest<HTMLElement>("[data-logger-body]") ?? panel;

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
    const panel = moverOf(refs.panel.current);
    const dock = refs.dock.current;
    if (!panel || !dock || next === open) {
      snap.current = null;
      settle();
      if (!next) setExiting(false);
      return;
    }
    // Where things are on screen right now, transforms included.
    const pad = refs.pad.current;
    const s: Snap = {
      panel: top(panel),
      dock: top(dock),
      padOpacity:
        open && pad ? Number.parseFloat(getComputedStyle(pad).opacity) : 0,
    };
    settle();
    snap.current = s;
    if (!next) setExiting(true);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: refs only; runs per toggle
  useLayoutEffect(() => {
    // A close cut short leaves the still-mounted pad hidden; opening shows it.
    if (open && refs.pad.current) refs.pad.current.style.display = "";
    const s = snap.current;
    snap.current = null;
    const panel = moverOf(refs.panel.current);
    const dock = refs.dock.current;
    if (!s || !panel || !dock) return;
    const pad = refs.pad.current;
    const reduce = reducedMotion();

    // Target layout (F): open = what is on screen now; close = without the pad.
    if (pad) pad.style.display = open ? "" : "none";
    const f = { panel: top(panel), dock: top(dock) };
    if (!open && pad) pad.style.display = "";
    const lPanel = top(panel);
    const lDock = top(dock);

    const timing: KeyframeAnimationOptions = {
      duration: (open ? DUR_SHEET_IN : DUR_SHEET_OUT) * 1000,
      easing: cssEase(open ? EASE_OUT : EASE_IN),
      fill: "forwards",
    };
    const y = (px: number) =>
      Math.abs(px) < 0.5 ? "none" : `translateY(${px}px)`;
    // Each element is held at its start pose (inline style) for the frame
    // that pays for the new layout, and the motion starts after that frame
    // has painted: Safari otherwise anchors the clock before that heavy
    // frame and the first visible frame lands most of the way up.
    const runs: [HTMLElement, Keyframe[]][] = [];
    const held: HTMLElement[] = [];
    const move = (el: HTMLElement, from: number, to: number) => {
      if (reduce || (Math.abs(from) < 0.5 && Math.abs(to) < 0.5)) return;
      el.style.transform = y(from);
      held.push(el);
      runs.push([el, [{ transform: y(from) }, { transform: y(to) }]]);
    };
    // Panel: from where it was to its target. The dock gets the opposite
    // panel offset on top of its own, so its on-screen path is straight.
    const p0 = s.panel - lPanel;
    const p1 = f.panel - lPanel;
    move(panel, p0, p1);
    move(dock, s.dock - lDock - p0, f.dock - lDock - p1);
    if (pad) {
      const o0 = s.padOpacity;
      const o1 = open ? 1 : 0;
      pad.style.opacity = String(o0);
      held.push(pad);
      runs.push([pad, [{ opacity: o0 }, { opacity: o1 }]]);
    }

    const anims: Animation[] = [];
    let raf = 0;
    const cleanup = () => {
      cancelAnimationFrame(raf);
      for (const a of anims) a.cancel();
      for (const el of held) {
        el.style.transform = "";
        el.style.opacity = "";
      }
      if (!open) {
        if (pad) pad.style.display = "none";
        setExiting(false);
      }
    };
    if (!runs.length) {
      cleanup();
      return;
    }
    const run = { cleanup };
    live.current = run;
    raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        if (live.current !== run) return;
        for (const [el, frames] of runs) anims.push(el.animate(frames, timing));
        // `finished` resolves before the next frame paints, so dropping the
        // held styles and (closing) the pad is one frame.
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
