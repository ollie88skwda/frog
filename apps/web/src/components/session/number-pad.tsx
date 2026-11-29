import { Backspace, DotsNine } from "@phosphor-icons/react";
import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import type { PadKey } from "./drum";
import { haptic } from "./haptics";

// Frog's own number pad for the live set (approved 2026-11-29). On a touch
// device it replaces the OS keyboard, so entering a value never focuses a real
// <input> and iOS never slides its keyboard up over the ruler and Log.

const COARSE = "(pointer: coarse)";

function subscribe(cb: () => void) {
  const mq = window.matchMedia?.(COARSE);
  mq?.addEventListener("change", cb);
  return () => mq?.removeEventListener("change", cb);
}

/** True on a touch-first device (phone, tablet without a mouse). */
export function useCoarsePointer(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(COARSE).matches ?? false,
    () => false,
  );
}

const KEY =
  "num grid touch-manipulation place-items-center rounded-sm bg-secondary text-[22px] font-semibold text-ink transition-colors duration-100 select-none active:bg-active";
const FN =
  "grid touch-manipulation place-items-center rounded-sm bg-surface-2 text-soft transition-colors duration-100 select-none active:bg-active";

export function NumberPad({
  label,
  decimal,
  nextLabel,
  onKey,
  onNext,
}: {
  /** What is being typed, e.g. "Weight" or "Reps, left side". */
  label: string;
  /** Offer the decimal point (weight only). */
  decimal: boolean;
  /** The value Next moves to; null = this is the last one (Done). */
  nextLabel: string | null;
  onKey: (k: PadKey) => void;
  onNext: () => void;
}) {
  const press = (k: PadKey) => {
    haptic();
    onKey(k);
  };
  const digit = (d: number) => (
    <button
      key={d}
      type="button"
      className={KEY}
      onClick={() => press(d)}
      data-testid={`pad-key-${d}`}
    >
      {d}
    </button>
  );
  return (
    // biome-ignore lint/a11y/useSemanticElements: a keypad is a labelled group of buttons, not a fieldset of form inputs
    <div
      role="group"
      aria-label={`Number pad, ${label}`}
      className="grid grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.15fr)] auto-rows-[46px] gap-1.5"
      data-testid="number-pad"
      // Pad keys never take focus from where it is (and never blur a field).
      onPointerDown={(e) => {
        if ((e.target as Element).closest("button")) e.preventDefault();
      }}
    >
      {[1, 2, 3].map(digit)}
      <button
        type="button"
        className={FN}
        aria-label="Delete"
        onClick={() => press("back")}
        data-testid="pad-key-back"
      >
        <Backspace className="size-6" />
      </button>
      {[4, 5, 6].map(digit)}
      {digit(0)}
      {[7, 8, 9].map(digit)}
      {decimal ? (
        <button
          type="button"
          className={cn(FN, "num text-[22px] font-semibold")}
          aria-label="Decimal point"
          onClick={() => press(".")}
          data-testid="pad-key-dot"
        >
          .
        </button>
      ) : (
        <span aria-hidden="true" />
      )}
      <button
        type="button"
        className="col-start-5 row-span-3 row-start-1 flex touch-manipulation flex-col items-center justify-center gap-0.5 rounded-sm bg-action text-[22px] font-bold text-on-action select-none dark:bg-accent dark:text-on-accent"
        aria-label={nextLabel ? `Next, ${nextLabel}` : "Done"}
        onClick={() => {
          haptic();
          onNext();
        }}
        data-testid={nextLabel ? "pad-next" : "pad-done"}
      >
        <span aria-hidden="true">{nextLabel ? "›" : "✓"}</span>
        <span className="text-[13px]">{nextLabel ? "Next" : "Done"}</span>
      </button>
    </div>
  );
}

/** The dock's keypad button, next to Log: opens the number pad. */
export function KeypadButton({
  open,
  onClick,
}: {
  open: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        haptic();
        onClick();
      }}
      aria-label={open ? "Close the number pad" : "Type it with the number pad"}
      aria-expanded={open}
      title="Type it"
      className={cn(
        "grid aspect-square h-[clamp(48px,7dvh,60px)] shrink-0 touch-manipulation place-items-center rounded-lg transition-colors duration-100 active:bg-active",
        open ? "bg-accent-selected text-accent-ink" : "bg-secondary text-ink",
      )}
      data-testid="open-pad"
    >
      <DotsNine className="size-6" weight="bold" />
    </button>
  );
}
