// One haptic tick for the set-entry controls (ruler steps, pad keys, value
// taps). Android Chrome has navigator.vibrate; iOS Safari has none, but
// toggling a hidden `<input type=checkbox switch>` (iOS 18+) plays the system
// selection tick. Reduced motion turns ticks off.

import { isNative, nativeSelection } from "@/lib/native";

let host: HTMLLabelElement | null = null;

export function reducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

export function haptic() {
  if (reducedMotion()) return;
  if (isNative()) {
    void nativeSelection();
    return;
  }
  if (typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(6);
    } catch {
      /* haptics are an enhancement only */
    }
    return;
  }
  try {
    if (!host) {
      host = document.createElement("label");
      host.setAttribute("aria-hidden", "true");
      host.style.cssText =
        "position:fixed;left:-200px;top:0;opacity:0;pointer-events:none";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.setAttribute("switch", "");
      input.tabIndex = -1;
      host.appendChild(input);
      document.body.appendChild(host);
    }
    host.click();
  } catch {
    /* haptics are an enhancement only */
  }
}
