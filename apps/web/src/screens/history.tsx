import type { Session } from "@frog/core";
import { CaretRight } from "@phosphor-icons/react";
import { useMemo } from "react";
import { Link } from "react-router";
import { DeltaChip } from "@/components/data";
import { HistoryHeader } from "@/components/history-header";
import {
  type SessionSummary,
  summarizeSessions,
} from "@/components/progress/derive";
import { Button } from "@/components/ui/button";
import { QueryState } from "@/components/ui/query-state";
import { rowClass } from "@/components/ui/row";
import { formatDate, formatDuration } from "@/lib/format";
import { useResolvedUserPrefs } from "@/lib/profile-queries";
import { useSessionHistory } from "@/lib/queries";
import { useRecordsData } from "@/lib/records-queries";
import { useVoice } from "@/lib/voice";

const monthFmt = new Intl.DateTimeFormat(undefined, {
  month: "long",
  year: "numeric",
});

/** Newest-first sessions grouped under their month, order kept. */
function byMonth(sessions: Session[]): [string, Session[]][] {
  const out = new Map<string, Session[]>();
  for (const s of sessions) {
    const key = monthFmt.format(s.startedAt);
    const list = out.get(key);
    if (list) list.push(s);
    else out.set(key, [s]);
  }
  return [...out];
}

function HistoryRow({
  session: s,
  summary,
}: {
  session: Session;
  summary?: SessionSummary;
}) {
  const facts = [
    s.title != null && formatDate(s.startedAt),
    s.endedAt == null
      ? "Not finished"
      : formatDuration(s.endedAt - s.startedAt - (s.pausedMs ?? 0)),
    summary &&
      `${summary.hardSets} hard ${summary.hardSets === 1 ? "set" : "sets"}`,
  ].filter(Boolean);
  return (
    <li>
      <Link
        to={`/history/${s.id}`}
        data-testid={`history-row-${s.id}`}
        className={rowClass({ className: "h-auto min-h-16 py-3 md:h-auto" })}
      >
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium">
            {s.title ?? formatDate(s.startedAt)}
          </span>
          <span className="num text-xs text-soft">{facts.join(" · ")}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {summary?.headline?.deltaPct != null && (
            <DeltaChip
              delta={summary.headline.deltaPct}
              noise={10}
              unit="%"
              basis="top-set e1RM vs previous session"
            />
          )}
          <CaretRight aria-hidden="true" className="size-4 text-faint" />
        </span>
      </Link>
    </li>
  );
}

export default function HistoryScreen() {
  const { t } = useVoice();
  const {
    data,
    isPending,
    isLoadingError,
    error,
    refetch,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useSessionHistory();
  const sessions = data?.pages.flat() ?? [];
  // F9: hard sets, RIR avg and headline e1RM delta per row (C2c, R6). Falls back
  // to the plain row until the full-history query resolves.
  const rec = useRecordsData();
  const prefs = useResolvedUserPrefs();
  const summary = useMemo(
    () =>
      rec.data
        ? summarizeSessions(rec.data.history, prefs.hardSetRirMax)
        : null,
    [rec.data, prefs.hardSetRirMax],
  );

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 pb-6">
      <HistoryHeader view="list" />

      <div className="mt-4">
        <QueryState
          isLoading={isPending}
          isError={isLoadingError}
          error={error}
          onRetry={() => void refetch()}
          loadingLabel={t("Loading…", "The frog is thinking…")}
          empty={sessions.length === 0}
          emptyState={
            <div className="rounded-md bg-surface px-4 py-6 text-center text-sm text-soft">
              <p>
                {t(
                  "No sessions yet.",
                  "The lab is empty. The frog is waiting.",
                )}
              </p>
              <p className="mt-1">
                {t(
                  "Start one from Today and it will show up here.",
                  "Log your first set. The frog will begin taking notes immediately, possibly before you finish.",
                )}
              </p>
            </div>
          }
        >
          {byMonth(sessions).map(([month, rows]) => (
            <section key={month} className="mt-6 first:mt-0">
              <h2 className="px-1 text-sm font-semibold">{month}</h2>
              <ul className="mt-2 overflow-hidden rounded-md bg-surface">
                {rows.map((s) => (
                  <HistoryRow
                    key={s.id}
                    session={s}
                    summary={summary?.get(s.id)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </QueryState>
      </div>

      {hasNextPage && (
        <Button
          variant="outline"
          size="lg"
          className="mt-4 w-full"
          disabled={isFetchingNextPage}
          onClick={() => void fetchNextPage()}
        >
          {isFetchingNextPage ? "Loading…" : "Show older workouts"}
        </Button>
      )}
    </div>
  );
}
