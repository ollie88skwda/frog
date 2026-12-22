import {
  buildSessionCard,
  countSets,
  type ExerciseType,
  groupSetsBySetNo,
  type NewRoutineInput,
  type SessionExerciseDetail,
  type SetType,
} from "@frog/core";
import {
  ArrowClockwise,
  CaretRight,
  DotsThree,
  ListPlus,
  PencilSimple,
  Play,
  ShareNetwork,
  Trash,
} from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { PostSaveSummary } from "@/components/post-save-summary";
import { SessionPhotoCarousel } from "@/components/session-photos";
import { SessionSets, SessionSetsEditor } from "@/components/session-sets";
import { ShareSheet } from "@/components/share-sheet";
import { BackButton } from "@/components/ui/back-button";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { Input, Textarea } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { QueryState } from "@/components/ui/query-state";
import { formatDate, formatDateTime, formatDuration } from "@/lib/format";
import { useAllSessions, useUserPrefs } from "@/lib/profile-queries";
import {
  useExercises,
  useMetrics,
  useSession,
  useSessionExercises,
} from "@/lib/queries";
import { useRepo } from "@/lib/repo";
import { userFacingRepoError } from "@/lib/repo-error";
import { useCreateRoutine } from "@/lib/routine-queries";
import {
  draftOf,
  patchFor,
  type SetDraft,
  type SetErrors,
} from "@/lib/set-edit";
import { useDistanceUnit, useUnit } from "@/lib/settings";
import { sessionConditionsLine } from "@/lib/share/conditions";
import { ordinalFor } from "@/lib/share/ordinal";
import { useLatestBodyweightQuery, useMuscleMap } from "@/lib/stats-queries";
import { useVoice } from "@/lib/voice";
import type { SeedSet } from "./session";

/** Average rest (mm:ss) across a block's sets, or null if none recorded. */
function avgRestLabel(sets: { restSec: number | null }[]): string | null {
  const rests = sets
    .map((s) => s.restSec)
    .filter((r): r is number => r != null && r > 0);
  if (!rests.length) return null;
  const total = Math.round(rests.reduce((a, b) => a + b, 0) / rests.length);
  const m = Math.floor(total / 60);
  const s = String(total % 60).padStart(2, "0");
  return `${m}:${s}`;
}

/** ms epoch → "YYYY-MM-DDTHH:mm" in local time for a datetime-local input. */
function toLocalInput(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

type EditState = {
  title: string;
  startedAt: string;
  notes: string;
  /** Only the sets whose text was touched. */
  drafts: Record<string, SetDraft>;
  deleted: string[];
  errors: SetErrors;
};

/** The share card's data — the whole session list (for the "Experiment #N"
 * ordinal), the exercise catalog and the latest bodyweight — is only ever read
 * once the sheet is open, so it hangs off this component rather than the
 * screen: opening history detail must not pull a whole-table session fetch. */
function ShareWorkoutSheet({
  sessionId,
  title,
  startedAt,
  durationMs,
  conditionValues,
  blocks,
  onClose,
}: {
  sessionId: string;
  title: string;
  startedAt: number;
  durationMs: number;
  /** The session row's `condition_values` — feeds the card's lab-report
   * conditions strip; the screen already holds the session, so it passes the
   * map rather than re-fetching it here. */
  conditionValues: Record<string, unknown>;
  blocks: SessionExerciseDetail[];
  onClose: () => void;
}) {
  const { unit } = useUnit();
  const { data: exercises = [], isPending: exercisesPending } = useExercises();
  const { data: allSessions = [], isPending: sessionsPending } =
    useAllSessions();
  const { data: prefs, isPending: prefsPending } = useUserPrefs();
  const { data: bodyweightKg = null, isPending: bodyweightPending } =
    useLatestBodyweightQuery();
  const { data: metrics = [], isPending: metricsPending } = useMetrics();
  const muscleMap = useMuscleMap();

  const exerciseTypeById = useMemo(
    () => new Map(exercises.map((e) => [e.id, e.exerciseType as ExerciseType])),
    [exercises],
  );
  const shareBlocks = useMemo(
    () =>
      blocks.map((b) => ({
        exerciseId: b.exerciseId,
        exerciseName: b.exerciseName,
        exerciseType: exerciseTypeById.get(b.exerciseId) ?? "weight_reps",
        sets: b.sets,
      })),
    [blocks, exerciseTypeById],
  );
  const ordinal = ordinalFor(allSessions, sessionId, startedAt);
  // The card's lab-report conditions strip — the same display line as the
  // in-session chip (one formatter, lib/share/conditions.ts), or null when
  // the session recorded nothing (the strip never renders empty).
  const conditionsLine = useMemo(
    () =>
      sessionConditionsLine(
        conditionValues,
        metrics.filter((m) => m.scope === "session"),
      ),
    [conditionValues, metrics],
  );
  const buildShareCard = useMemo(
    () => (heroSet?: Parameters<typeof buildSessionCard>[0]["heroSet"]) =>
      buildSessionCard({
        ordinal,
        title: title || "Workout",
        date: formatDate(startedAt),
        durationMs,
        blocks: shareBlocks,
        muscles: muscleMap,
        bodyweightKg,
        unit,
        identity: { displayName: prefs?.displayName ?? null },
        heroSet,
        includeWarmups: prefs?.includeWarmupsInStats ?? false,
        conditionsLine,
      }),
    [
      ordinal,
      title,
      startedAt,
      durationMs,
      shareBlocks,
      muscleMap,
      bodyweightKg,
      unit,
      prefs,
      conditionsLine,
    ],
  );
  // Stable object identity, not an inline literal — an unmemoized `source`
  // would give ShareSheet a new object every render, defeating its own
  // internal memoization (share-sheet.tsx).
  const shareSource = useMemo(
    () => ({
      kind: "session" as const,
      blocks: shareBlocks,
      build: buildShareCard,
    }),
    [shareBlocks, buildShareCard],
  );

  // Every one of these feeds a value the card states as fact — the ordinal,
  // per-exercise volume, the identity handle, the conditions strip. Painting
  // before they land would render (and, once the export blob resolves, let the
  // user share) a card saying "Experiment #1" with a missing volume. Hold the
  // card, not the truth.
  if (
    exercisesPending ||
    sessionsPending ||
    prefsPending ||
    bodyweightPending ||
    metricsPending
  )
    return (
      <button
        type="button"
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-center justify-center bg-bg text-xs text-faint"
        data-testid="share-sheet-loading"
      >
        Building your card…
      </button>
    );

  return (
    <ShareSheet
      source={shareSource}
      sessionId={sessionId}
      filename={`workout-${sessionId.slice(0, 8)}`}
      onClose={onClose}
    />
  );
}

function ShareWorkoutButton(
  props: Omit<Parameters<typeof ShareWorkoutSheet>[0], "onClose">,
) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton
        onClick={() => setOpen(true)}
        title="Share as image"
        data-testid="history-share-btn"
      >
        <ShareNetwork className="size-4" />
      </IconButton>
      {open && <ShareWorkoutSheet {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

export default function HistoryDetailScreen() {
  const { id = "" } = useParams();
  const { t } = useVoice();
  const { unit } = useUnit();
  const { distanceUnit } = useDistanceUnit();
  const repo = useRepo();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [savingRoutine, setSavingRoutine] = useState(false);
  const [routineName, setRoutineName] = useState("");
  const [copying, setCopying] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [edit, setEdit] = useState<EditState | null>(null);
  const [saving, setSaving] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const showSummary = searchParams.get("summary") === "1";
  const sessionQ = useSession(id);
  const blocksQ = useSessionExercises(id);
  const session = sessionQ.data;
  const blocks = blocksQ.data ?? [];
  const { data: metrics = [] } = useMetrics();
  const { data: exercises = [] } = useExercises();
  const exerciseTypeById = useMemo(
    () => new Map(exercises.map((e) => [e.id, e.exerciseType])),
    [exercises],
  );
  const createRoutine = useCreateRoutine();
  const typeOf = (exerciseId: string): ExerciseType =>
    (exerciseTypeById.get(exerciseId) as ExerciseType) ?? "weight_reps";

  function startEdit() {
    if (!session) return;
    setActionError(null);
    setEdit({
      title: session.title ?? "",
      startedAt: toLocalInput(session.startedAt),
      notes: session.notes ?? "",
      drafts: {},
      deleted: [],
      errors: {},
    });
  }

  function cancelEdit() {
    if (!edit || !session) return;
    const dirty =
      edit.title !== (session.title ?? "") ||
      edit.startedAt !== toLocalInput(session.startedAt) ||
      edit.notes !== (session.notes ?? "") ||
      edit.deleted.length > 0 ||
      Object.keys(edit.drafts).length > 0;
    if (dirty) setDiscarding(true);
    else setEdit(null);
  }

  // Nothing is written until Save. Every write is idempotent on its row id, so
  // after a partial failure the page stays in Edit and Save can run again.
  async function saveEdit() {
    if (!edit || !session || saving) return;
    const errors: SetErrors = {};
    const writes: (() => Promise<void>)[] = [];
    for (const b of blocks)
      for (const s of b.sets) {
        if (edit.deleted.includes(s.id)) {
          writes.push(() => repo.deleteSet(s.id));
          continue;
        }
        const draft = edit.drafts[s.id];
        if (!draft) continue;
        const r = patchFor(s, draft, typeOf(b.exerciseId), {
          unit,
          distanceUnit,
        });
        if ("error" in r) errors[s.id] = r.error;
        else if (r.patch) {
          const { patch } = r;
          writes.push(() => repo.updateSet(s.id, patch));
        }
      }
    if (Object.keys(errors).length > 0) {
      setEdit({ ...edit, errors });
      setActionError("Some sets need fixing before this can save.");
      return;
    }
    const title = edit.title.trim() || null;
    if (title !== session.title)
      writes.push(() => repo.updateSessionTitle(id, title));
    const notes = edit.notes.trim() || null;
    if (notes !== (session.notes ?? null))
      writes.push(() => repo.updateSessionNotes(id, notes));
    if (edit.startedAt !== toLocalInput(session.startedAt)) {
      const at = new Date(edit.startedAt).getTime();
      if (!Number.isFinite(at)) {
        setActionError("Pick a start date and time.");
        return;
      }
      // Moving a workout to another day keeps its length.
      const endedAt = session.endedAt;
      if (endedAt != null)
        writes.push(() =>
          repo.updateSessionEndedAt(id, at + (endedAt - session.startedAt)),
        );
      writes.push(() => repo.updateSessionStartedAt(id, at));
    }
    setSaving(true);
    setActionError(null);
    const failed = (await Promise.allSettled(writes.map((w) => w()))).find(
      (r) => r.status === "rejected",
    );
    if (failed) {
      setActionError(
        `Not everything saved. ${userFacingRepoError(failed.reason)}`,
      );
      setSaving(false);
      return;
    }
    // Sets feed the records, charts, coach and last-time values everywhere.
    await qc.invalidateQueries();
    setSaving(false);
    setEdit(null);
  }

  async function deleteSession() {
    try {
      await repo.deleteSession(id);
    } catch (e) {
      setConfirming(false);
      setActionError(userFacingRepoError(e));
      return;
    }
    void qc.invalidateQueries({ queryKey: ["sessions"] });
    void qc.invalidateQueries({ queryKey: ["findings-data"] });
    void qc.invalidateQueries({ queryKey: ["active-session"] });
    void qc.invalidateQueries({ queryKey: ["recent-exercise-ids"] });
    navigate("/history");
  }

  // Save as routine: turn this session's logged sets into a reusable template
  // (logged values become the targets; supersets/rest/notes carried over).
  function saveAsRoutine() {
    const input: NewRoutineInput = {
      name: routineName.trim() || session?.title || "New routine",
      exercises: blocks.map((b, i) => ({
        exerciseId: b.exerciseId,
        orderIndex: i,
        supersetGroup: b.supersetGroup,
        restSec: b.restSec,
        note: b.note,
        // One routine set per *physical* set — a unilateral pair is two rows
        // sharing one set_no, and the left row is the target's template.
        sets: groupSetsBySetNo(b.sets).map(([s], si) => ({
          setNo: si,
          setType: s.setType,
          targetWeightKg: s.weightKg,
          targetReps: s.reps,
          targetRepsMax: null,
          targetDurationSec: s.durationSec,
          targetDistanceM: s.distanceM,
        })),
      })),
    };
    createRoutine.mutate(input);
    setSavingRoutine(false);
    navigate("/routines");
  }

  // Copy workout: start a fresh session with the same exercises and seed each
  // draft grid from this session's sets (passed via navigation state).
  async function copyWorkout() {
    if (copying) return;
    setCopying(true);
    try {
      const s = await repo.startSession(session?.title ?? undefined);
      const seed: Record<string, SeedSet[]> = {};
      for (const b of blocks) {
        const seId = await repo.addExerciseToSession(s.id, b.exerciseId);
        // One draft row per physical set — the copied grid must ask for the
        // same number of sets the source session actually performed. A
        // unilateral pair (two rows, one set_no) copies as a unilateral
        // prescription.
        seed[seId] = groupSetsBySetNo(b.sets).map((rows) => {
          const [x] = rows;
          return {
            setType: (x.setType as SetType) ?? "normal",
            weightKg: x.weightKg,
            reps: x.reps,
            repsMax: null,
            durationSec: x.durationSec,
            distanceM: x.distanceM,
            laterality: rows.length === 2 ? "unilateral" : "bilateral",
          };
        });
      }
      void qc.invalidateQueries({ queryKey: ["active-session"] });
      navigate(`/session/${s.id}`, { state: { seed } });
    } catch (e) {
      setActionError(userFacingRepoError(e));
      setCopying(false);
    }
  }

  const conditions = session?.conditionValues ?? {};
  const conditionLines = metrics
    .filter(
      (m) =>
        m.scope === "session" &&
        conditions[m.id] != null &&
        conditions[m.id] !== "",
    )
    .map((m) => `${m.name}: ${conditions[m.id]}`);

  // Share card for this workout — same Session card type as the post-save
  // summary's hero slide (report §6 step 6: "history-detail → Session").
  const durationMs =
    session?.endedAt != null
      ? Math.max(
          0,
          session.endedAt - session.startedAt - (session.pausedMs ?? 0),
        )
      : 0;

  if (
    sessionQ.isLoadingError ||
    blocksQ.isLoadingError ||
    sessionQ.isPending ||
    blocksQ.isPending ||
    !session
  ) {
    const failed = sessionQ.isLoadingError || blocksQ.isLoadingError;
    return (
      <div className="mx-auto max-w-2xl px-4 py-6 pb-6">
        <BackButton to="/history" label="Back to history" />
        <div className="mt-4 rounded-md bg-surface">
          <QueryState
            isLoading={!failed && (sessionQ.isPending || blocksQ.isPending)}
            isError={failed}
            error={sessionQ.error ?? blocksQ.error}
            onRetry={() => {
              void sessionQ.refetch();
              void blocksQ.refetch();
            }}
            empty
            emptyState={
              <p className="p-4 text-sm text-faint">
                Session not found. It may have been deleted.
              </p>
            }
          >
            {null}
          </QueryState>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 pb-6">
      {edit ? (
        <PageHeader
          title="Edit workout"
          back={{ onClick: cancelEdit, label: "Cancel editing" }}
        />
      ) : (
        <PageHeader
          title={session.title ?? "Workout"}
          sub={[
            formatDateTime(session.startedAt),
            session.endedAt != null && formatDuration(durationMs),
          ]
            .filter(Boolean)
            .join(" · ")}
          back={{ to: "/history", label: "Back to history" }}
          actions={
            <>
              {blocks.length > 0 && (
                <ShareWorkoutButton
                  sessionId={id}
                  title={session.title ?? ""}
                  startedAt={session.startedAt}
                  durationMs={durationMs}
                  conditionValues={session.conditionValues ?? {}}
                  blocks={blocks}
                />
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton
                    title="Workout options"
                    data-testid="history-menu"
                  >
                    <DotsThree className="size-5" weight="bold" />
                  </IconButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-60">
                  <DropdownMenuItem
                    disabled={blocks.length === 0}
                    onSelect={() => {
                      setRoutineName(session.title ?? "");
                      setSavingRoutine(true);
                    }}
                    data-testid="save-as-routine-btn"
                  >
                    <ListPlus className="size-4" />
                    Save as routine
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    danger
                    onSelect={() => setConfirming(true)}
                    data-testid="delete-session-btn"
                  >
                    <Trash className="size-4" />
                    Delete workout
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          }
        />
      )}
      {!edit && actionError && (
        <p role="alert" className="mt-2 text-sm text-neg">
          {actionError}
        </p>
      )}
      <Dialog open={savingRoutine} onOpenChange={setSavingRoutine}>
        <DialogContent title="Save as routine">
          <p className="text-xs text-soft">
            {t(
              "This workout's logged sets become the routine's targets. You can tweak it later in the builder.",
              "This workout's logged sets become the routine's targets. You can tweak it later in the builder. The frog approves of repeatable experiments.",
            )}
          </p>
          <Input
            placeholder="Routine name"
            value={routineName}
            onChange={(e) => setRoutineName(e.target.value)}
            autoFocus
            className="mt-3"
            data-testid="routine-name-input"
            onKeyDown={(e) => {
              if (e.key === "Enter" && blocks.length > 0) saveAsRoutine();
            }}
          />
          <div className="mt-3 flex justify-end gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSavingRoutine(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={saveAsRoutine}
              disabled={blocks.length === 0}
              data-testid="save-as-routine-confirm"
            >
              <ListPlus className="size-4" />
              Create routine
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Delete this workout?"
        description={t(
          "The workout and its sets leave your history, charts and records.",
          "The workout and its sets leave your history, charts and records. The frog will not mention it again.",
        )}
        confirmLabel="Delete workout"
        confirmTestId="confirm-delete-session-btn"
        onConfirm={() => void deleteSession()}
      />
      <ConfirmDialog
        open={discarding}
        onOpenChange={setDiscarding}
        title="Discard your changes?"
        description="The workout stays as it was."
        confirmLabel="Discard changes"
        confirmTestId="history-edit-discard"
        onConfirm={() => {
          setEdit(null);
          setActionError(null);
        }}
      />

      {edit ? (
        <div className="mt-4 flex flex-col gap-3 rounded-md bg-surface p-4">
          <label className="flex flex-col gap-1 text-xs text-soft">
            Name
            <Input
              value={edit.title}
              onChange={(e) => setEdit({ ...edit, title: e.target.value })}
              data-testid="session-title-input"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-soft">
            Started
            <Input
              type="datetime-local"
              className="num"
              value={edit.startedAt}
              onChange={(e) => setEdit({ ...edit, startedAt: e.target.value })}
              data-testid="session-date-input"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-soft">
            Notes
            <Textarea
              rows={2}
              value={edit.notes}
              onChange={(e) => setEdit({ ...edit, notes: e.target.value })}
              data-testid="session-notes-input"
            />
          </label>
        </div>
      ) : (
        <div className="mt-4 flex gap-2">
          {session.endedAt == null ? (
            <Button
              variant="primary"
              size="lg"
              className="flex-1"
              onClick={() => navigate(`/session/${id}`)}
              data-testid="history-resume"
            >
              <Play className="size-4" weight="fill" />
              Resume workout
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                size="lg"
                className="flex-1"
                onClick={startEdit}
                data-testid="history-edit"
              >
                <PencilSimple className="size-4" />
                Edit
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="flex-1"
                onClick={() => void copyWorkout()}
                disabled={blocks.length === 0 || copying}
                data-testid="copy-workout-btn"
              >
                <ArrowClockwise className="size-4" />
                {copying ? "Starting…" : "Do it again"}
              </Button>
            </>
          )}
        </div>
      )}

      {!edit && session.notes && (
        <p className="mt-4 text-sm break-words whitespace-pre-wrap">
          {session.notes}
        </p>
      )}
      {!edit && conditionLines.length > 0 && (
        <p className="num mt-3 text-xs text-soft">
          {conditionLines.join(" · ")}
        </p>
      )}

      {!edit && <SessionPhotoCarousel sessionId={id} />}

      <div className="mt-5 flex flex-col gap-4">
        {blocks.map((block) => (
          <section
            key={block.id}
            className="overflow-hidden rounded-md bg-surface"
          >
            <header className="px-4 pt-3 pb-1">
              <h2 className="text-sm font-semibold">
                {edit ? (
                  block.exerciseName
                ) : (
                  <Link
                    to={`/exercises/${block.exerciseId}`}
                    className="flex min-h-7 items-center justify-between gap-2"
                    data-testid={`history-exercise-${block.exerciseId}`}
                  >
                    <span className="min-w-0 break-words">
                      {block.exerciseName}
                    </span>
                    <CaretRight
                      aria-hidden="true"
                      className="size-4 shrink-0 text-faint"
                    />
                  </Link>
                )}
              </h2>
              {!edit && (
                <p className="num text-xs text-soft">
                  {countSets(block.sets)}{" "}
                  {countSets(block.sets) === 1 ? "set" : "sets"}
                  {avgRestLabel(block.sets) &&
                    ` · average rest ${avgRestLabel(block.sets)}`}
                </p>
              )}
            </header>
            {block.plannedRepsMin != null && (
              <p
                className="num px-4 text-xs text-soft"
                data-testid="planned-line"
              >
                Plan{" "}
                {block.plannedSets != null ? `${block.plannedSets} × ` : ""}
                {block.plannedRepsMin}
                {block.plannedRepsMax != null &&
                block.plannedRepsMax !== block.plannedRepsMin
                  ? `-${block.plannedRepsMax}`
                  : ""}{" "}
                reps
                {block.plannedRirMin != null
                  ? ` @ ${block.plannedRirMin}${block.plannedRirMax != null && block.plannedRirMax !== block.plannedRirMin ? `-${block.plannedRirMax}` : ""} RIR`
                  : ""}
              </p>
            )}
            {edit ? (
              <SessionSetsEditor
                sets={block.sets.filter((s) => !edit.deleted.includes(s.id))}
                type={typeOf(block.exerciseId)}
                unit={unit}
                distanceUnit={distanceUnit}
                drafts={edit.drafts}
                errors={edit.errors}
                onChange={(setId, patch) => {
                  const row = block.sets.find((s) => s.id === setId);
                  if (!row) return;
                  const { [setId]: _fixed, ...errors } = edit.errors;
                  setEdit({
                    ...edit,
                    errors,
                    drafts: {
                      ...edit.drafts,
                      [setId]: {
                        ...(edit.drafts[setId] ??
                          draftOf(row, { unit, distanceUnit })),
                        ...patch,
                      },
                    },
                  });
                }}
                onDelete={(ids) =>
                  setEdit({ ...edit, deleted: [...edit.deleted, ...ids] })
                }
              />
            ) : (
              <SessionSets
                sets={block.sets}
                type={typeOf(block.exerciseId)}
                unit={unit}
                distanceUnit={distanceUnit}
              />
            )}
            {block.sets.length === 0 && (
              <p className="px-4 py-3 text-center text-xs text-faint">
                {t(
                  "No sets logged.",
                  "No sets logged. The frog refuses to speculate.",
                )}
              </p>
            )}
          </section>
        ))}
      </div>

      {edit && (
        <div className="sticky bottom-0 z-10 -mx-4 mt-4 bg-bg px-4 py-3">
          {actionError && (
            <p role="alert" className="mb-2 text-sm text-neg">
              {actionError}
            </p>
          )}
          <div className="flex gap-2">
            <Button size="lg" variant="outline" onClick={cancelEdit}>
              Cancel
            </Button>
            <Button
              size="lg"
              variant="primary"
              className="flex-1"
              disabled={saving}
              onClick={() => void saveEdit()}
              data-testid="history-edit-save"
            >
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </div>
      )}

      {showSummary && (
        <PostSaveSummary
          sessionId={id}
          onDismiss={() => setSearchParams({}, { replace: true })}
        />
      )}
    </div>
  );
}
