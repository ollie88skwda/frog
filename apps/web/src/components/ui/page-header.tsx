import type { ReactNode } from "react";
import { BackButton } from "@/components/ui/back-button";
import { cn } from "@/lib/utils";

/**
 * The one page header: Back (sub-pages only), title, one line of context, and
 * at most two actions on the right. Everything else a page can do goes in a
 * "..." menu passed as one of those actions.
 */
export function PageHeader({
  title,
  sub,
  back,
  actions,
  className,
  titleTestId,
}: {
  title: ReactNode;
  sub?: ReactNode;
  /** Where Back goes; omit on a tab's own page. */
  back?: { to?: string; onClick?: () => void; label: string; testId?: string };
  actions?: ReactNode;
  className?: string;
  titleTestId?: string;
}) {
  return (
    <header className={cn("flex min-h-11 items-start gap-3", className)}>
      {back && (
        <BackButton
          to={back.to}
          onClick={back.onClick}
          label={back.label}
          data-testid={back.testId}
        />
      )}
      <div className="flex min-h-11 min-w-0 flex-1 flex-col justify-center">
        <h1
          className="text-xl leading-tight font-semibold tracking-tight break-words"
          data-testid={titleTestId}
        >
          {title}
        </h1>
        {sub && <p className="num text-xs text-soft">{sub}</p>}
      </div>
      {actions && (
        <div className="flex shrink-0 items-center gap-2 self-start">
          {actions}
        </div>
      )}
    </header>
  );
}
