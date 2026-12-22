import type { Exercise } from "@frog/core";
import { X } from "@phosphor-icons/react";
import { type FormEvent, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { IconButton } from "@/components/ui/icon-button";
import { Textarea } from "@/components/ui/input";
import {
  dismissBulkAddFailures,
  finishBulkAddRun,
  isBulkAddRunActive,
  startBulkAddRun,
  useBulkAddFailures,
} from "@/lib/bulk-add-failures";
import { useCreateExercise, useSeedExercises } from "@/lib/queries";

// One name per line, trimmed, blanks dropped, case-insensitive dedupe within
// the paste (keeps the first occurrence's casing).
function parseBulkExerciseNames(text: string): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(trimmed);
  }
  return names;
}

// Long name lists (duplicates, failures) are summarised — the full list would
// push the dialog's own controls below the scroll fold.
const NAME_PREVIEW = 5;

function previewNames(names: readonly string[]): string {
  const rest = names.length - NAME_PREVIEW;
  const head = names.slice(0, NAME_PREVIEW).join(", ");
  return rest > 0 ? `${head} +${rest} more` : head;
}

// Bulk add has no `Repo` batch call by design, so bound the fan-out here:
// at most this many inserts in flight regardless of how many names were pasted.
const BULK_ADD_CONCURRENCY = 4;

// Resolves to the items whose run failed, in input order.
async function runBounded<T>(
  items: T[],
  run: (item: T) => Promise<unknown>,
): Promise<T[]> {
  const failed = new Set<number>();
  let next = 0;
  async function worker() {
    for (let i = next++; i < items.length; i = next++) {
      try {
        await run(items[i]);
      } catch {
        failed.add(i);
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(BULK_ADD_CONCURRENCY, items.length) }, () =>
      worker(),
    ),
  );
  return items.filter((_, i) => failed.has(i));
}

// Owns its own draft state so typing a paste in here never re-renders the
// ~900-row library list behind the dialog.
export function BulkAddDialog({
  exercises,
  libraryLoaded,
  libraryFailed,
  onRetryLibrary,
}: {
  exercises: Exercise[];
  libraryLoaded: boolean;
  libraryFailed: boolean;
  onRetryLibrary: () => void;
}) {
  const create = useCreateExercise();
  const seedExercises = useSeedExercises();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const failed = useBulkAddFailures();

  const existingNames = useMemo(
    () => new Set(exercises.map((e) => e.name.toLowerCase())),
    [exercises],
  );
  const names = parseBulkExerciseNames(text);
  const duplicates = names.filter((n) => existingNames.has(n.toLowerCase()));
  const toCreate = skipDuplicates
    ? names.filter((n) => !existingNames.has(n.toLowerCase()))
    : names;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    // `existingNames` is only trustworthy once the list query has resolved —
    // submitting against an empty library would silently create duplicates.
    if (!libraryLoaded || toCreate.length === 0) return;
    setText("");
    setSkipDuplicates(true);
    setOpen(false);
    const runId = startBulkAddRun();
    // Every row lands now; only the inserts behind them are bounded.
    const queued = seedExercises(toCreate.map((name) => ({ name })));
    void runBounded(queued, ({ id, name }) =>
      // A user change mid-run retires the run: the names belong to the account
      // that pasted them, and the pool would otherwise insert the rest into
      // whoever signed in next.
      isBulkAddRunActive(runId)
        ? create.mutateAsync({ name, opts: { id } })
        : Promise.resolve(),
    ).then((rows) =>
      finishBulkAddRun(
        runId,
        rows.map((r) => r.name),
      ),
    );
  }

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          // Reopening is the retry path the notice points at, so hand the
          // full failed list back as the draft — not the truncated preview.
          if (next) setText(failed.join("\n"));
          else {
            setText("");
            setSkipDuplicates(true);
          }
        }}
      >
        <DialogTrigger asChild>
          <Button
            variant="outline"
            // Duplicate detection reads the loaded library, so the dialog
            // stays shut until there is one — otherwise "Skip duplicates"
            // silently protects nothing.
            disabled={!libraryLoaded}
            title={
              libraryLoaded
                ? undefined
                : libraryFailed
                  ? "Couldn't load your library — retry first"
                  : "Loading your library…"
            }
            data-testid="bulk-add-exercises-trigger"
          >
            Bulk add
          </Button>
        </DialogTrigger>
        <DialogContent title="Bulk add exercises">
          <form onSubmit={onSubmit} className="flex flex-col gap-3">
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="One exercise name per line"
              rows={8}
              className="w-full border border-field bg-surface px-2 py-1 text-xs text-ink placeholder:text-faint"
              data-testid="bulk-add-textarea"
            />
            {duplicates.length > 0 && (
              <p
                className="text-2xs text-warn"
                data-testid="bulk-add-duplicate-warning"
              >
                {duplicates.length} name{duplicates.length === 1 ? "" : "s"}{" "}
                already in your library: {previewNames(duplicates)}
              </p>
            )}
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={skipDuplicates}
                onChange={(e) => setSkipDuplicates(e.target.checked)}
                className="size-4 accent-(--color-accent-mark)"
                data-testid="bulk-add-skip-duplicates"
              />
              Skip duplicates
            </label>
            <div className="flex justify-end">
              <Button
                type="submit"
                variant="primary"
                disabled={!libraryLoaded || toCreate.length === 0}
                data-testid="bulk-add-submit"
              >
                {toCreate.length > 0
                  ? `Add ${toCreate.length} exercise${toCreate.length === 1 ? "" : "s"}`
                  : "Add exercises"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {libraryFailed && (
        <Button
          variant="ghost"
          size="sm"
          onClick={onRetryLibrary}
          data-testid="bulk-add-retry-library"
        >
          Retry loading library
        </Button>
      )}
    </>
  );
}

// The post-run failure notice, rendered as a sibling *below* the header row
// rather than inside it: the row is `items-center`, so a two-line notice
// stacked under the trigger would grow that flex item and lift "Bulk add"
// off the primary button's vertical centre line (Note 16). Reads the same
// module store the dialog does — it outlives both the dialog and the screen.
export function BulkAddFailures() {
  const failed = useBulkAddFailures();
  if (failed.length === 0) return null;
  return (
    <p
      role="status"
      className="mt-1 flex items-start gap-1 text-2xs text-neg"
      data-testid="bulk-add-failures"
    >
      <span className="min-w-0 flex-1">
        {failed.length} name{failed.length === 1 ? "" : "s"} didn't save:{" "}
        {previewNames(failed)}. Open bulk add to try again.
      </span>
      <IconButton
        danger
        title="Dismiss"
        onClick={dismissBulkAddFailures}
        data-testid="bulk-add-failures-dismiss"
      >
        <X className="size-4" />
      </IconButton>
    </p>
  );
}
