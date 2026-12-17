import { useEffect, useRef, useState } from "react";

// iOS cannot present a Modal while another one is still dismissing ("already presenting" in the system log):
// the second never appears and the invisible first keeps swallowing touches. Every Modal in the app asks this
// gate before it shows, so a menu-sheet -> dialog/picker handoff just waits out the dismissal.
const SETTLE_MS = 380;
let shown = 0; // gated modals currently on screen
let lastClosed = 0;

/** `visible`, delayed until any Modal that is closing (or just closed) has finished dismissing. */
export function useModalGate(visible: boolean): boolean {
  const [open, setOpen] = useState(false);
  const counted = useRef(false);
  useEffect(() => {
    if (!visible) {
      if (counted.current) { counted.current = false; shown = Math.max(0, shown - 1); lastClosed = Date.now(); }
      setOpen(false);
      return;
    }
    // Another gated modal still on screen is closing (or is truly on top): re-check until it is gone and has settled.
    let t: ReturnType<typeof setTimeout> | undefined;
    const tryShow = () => {
      const wait = shown > 0 ? 60 : Math.max(0, lastClosed + SETTLE_MS - Date.now());
      if (wait > 0) { t = setTimeout(tryShow, wait); return; }
      counted.current = true; shown += 1; setOpen(true);
    };
    // First check one tick later so a same-commit close (menu sheet -> dialog) has already updated `shown`.
    t = setTimeout(tryShow, 0);
    return () => { if (t) clearTimeout(t); };
  }, [visible]);
  useEffect(() => () => { if (counted.current) { counted.current = false; shown = Math.max(0, shown - 1); lastClosed = Date.now(); } }, []);
  return visible && open;
}
