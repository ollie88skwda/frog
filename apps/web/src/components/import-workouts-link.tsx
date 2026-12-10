import { UploadSimple } from "@phosphor-icons/react";
import { Link } from "react-router";
import { cn } from "@/lib/utils";

/** The one always-on entry to /import (boss 2026-11-26): it used to live only
 *  in empty states, so it vanished after the first workout. Rendered on Today,
 *  History and Plan › Routines regardless of how much data exists. */
export function ImportWorkoutsLink({ className }: { className?: string }) {
  return (
    <Link
      to="/import"
      className={cn(
        "flex h-12 w-full items-center justify-center gap-2 rounded-sm bg-secondary px-4 text-sm font-medium text-on-secondary transition-colors duration-150 hover:bg-active",
        className,
      )}
      data-testid="import-workouts-link"
    >
      <UploadSimple className="size-5 shrink-0" />
      Import workouts from another app
    </Link>
  );
}
