import { UploadSimple } from "@phosphor-icons/react";
import { Link } from "react-router";
import { cn } from "@/lib/utils";

/** The one always-on entry to /import (boss 2026-11-26): it used to live only
 *  in empty states, so it vanished after the first workout. Rendered on Today,
 *  History and Plan › Routines regardless of how much data exists. */
export function ImportWorkoutsLink({
  className,
  compact,
}: {
  className?: string;
  /** Header pill for Today: the full-width row sat under the readiness card
   *  and hero, behind the floating tab bar on a phone (2026-12-19). */
  compact?: boolean;
}) {
  return (
    <Link
      to="/import"
      aria-label="Import workouts from another app"
      className={cn(
        "flex items-center justify-center gap-2 rounded-sm bg-secondary px-4 text-sm font-medium text-on-secondary transition-colors duration-150 hover:bg-active",
        compact ? "h-12 shrink-0" : "h-12 w-full",
        className,
      )}
      data-testid="import-workouts-link"
    >
      <UploadSimple className="size-5 shrink-0" />
      {compact ? "Import workouts" : "Import workouts from another app"}
    </Link>
  );
}
