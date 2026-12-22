import { CaretRight } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { rowClass } from "@/components/ui/row";

export type LinkListItem = {
  to: string;
  label: string;
  sub?: string;
  icon?: ReactNode;
  badge?: ReactNode;
  testId?: string;
};

/** A card of rows that each open a page; the whole row is the target. */
export function LinkList({
  items,
  className = "",
}: {
  items: LinkListItem[];
  className?: string;
}) {
  return (
    <ul className={`overflow-hidden rounded-md bg-surface ${className}`}>
      {items.map((i) => (
        <li key={i.to}>
          <Link
            to={i.to}
            className={rowClass({
              dense: true,
              className: "min-h-14 gap-3 py-2 md:min-h-12",
            })}
            data-testid={i.testId}
          >
            {i.icon && <span className="shrink-0 text-soft">{i.icon}</span>}
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{i.label}</span>
              {i.sub && (
                <span className="block text-xs text-soft">{i.sub}</span>
              )}
            </span>
            {i.badge}
            <CaretRight className="size-4 shrink-0 text-soft" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
