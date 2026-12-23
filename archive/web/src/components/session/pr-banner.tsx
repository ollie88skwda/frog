import type { PrType } from "@frog/core";
import { Medal } from "@phosphor-icons/react";
import { useEffect, useRef } from "react";
import { prToastLabel } from "./pr-label";

export type PrBannerData = {
  // A monotonically increasing id so re-hitting the same record re-triggers the
  // auto-dismiss timer even if the text is identical.
  id: number;
  exerciseName: string;
  prTypes: PrType[];
};

/**
 * Live PR toast (boss 2026-12-11): one or two words ("Weight PR"), shown in
 * the set list just under the exercise header so it never covers the
 * exercise name, gone after 1.8s, and never takes a tap (pointer-events
 * none). The medal on the winning set row (session-local) persists. The
 * exercise is named only when the toast outlives it (auto-advance moved on).
 */
export function PrBanner({
  data,
  activeExerciseName,
  onDismiss,
}: {
  data: PrBannerData | null;
  activeExerciseName: string;
  onDismiss: () => void;
}) {
  // Keep the latest callback in a ref so a parent passing an inline function
  // doesn't restart the timer on every re-render.
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  useEffect(() => {
    if (!data) return;
    const timer = setTimeout(() => dismissRef.current(), 1800);
    return () => clearTimeout(timer);
  }, [data]);

  if (!data) return null;
  const other = data.exerciseName !== activeExerciseName;

  return (
    <div className="pointer-events-none absolute inset-x-0 top-2 z-30 flex justify-center px-4">
      <div
        // Opaque panel (not bg-accent-soft): that token is a ~5% alpha wash
        // and read as nearly transparent over the scrolled list underneath.
        className="float-in flex max-w-full min-w-0 items-center gap-1.5 rounded-sm bg-raised px-3 py-1.5 shadow-lg"
        role="status"
        data-testid="pr-banner"
      >
        <Medal className="size-4 shrink-0 text-accent-ink" weight="fill" />
        <span
          className="shrink-0 text-sm font-semibold text-ink"
          data-testid="pr-banner-types"
        >
          {prToastLabel(data.prTypes)}
        </span>
        {other && (
          <span className="min-w-0 truncate text-xs text-soft">
            · {data.exerciseName}
          </span>
        )}
      </div>
    </div>
  );
}
