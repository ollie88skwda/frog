import {
  EQUIPMENT_LABELS,
  type Exercise,
  formatPrevious,
  formatWeight,
  jointActionLabel,
  type Machine,
  type Metric,
  MUSCLE_REGION_LABELS,
  MUSCLE_REGIONS,
  type MuscleTarget,
  muscleLabel,
  ratingsForMuscle,
  regionOf,
  tierRank,
} from "@frog/core";
import {
  Archive,
  CaretRight,
  Copy,
  DotsThree,
  PencilSimple,
  Plus,
  X,
} from "@phosphor-icons/react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import {
  ExerciseThumb,
  FavoriteButton,
  JointActionChips,
  TierBadge,
  TierLegend,
  tierNameClass,
} from "@/components/anatomy-ui";
import { BulkAddDialog, BulkAddFailures } from "@/components/bulk-add";
import { ExerciseEditor } from "@/components/exercise-editor";
import {
  ExerciseFilterBar,
  FilterField,
  filterExercises,
  isOwnExercise,
  primaryMuscleKey,
  primaryTier,
  type TierFilter,
} from "@/components/exercise-filter";
import { Button } from "@/components/ui/button";
import { ChipGroup, ChipItem, ToggleChip } from "@/components/ui/chip";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { rowClass } from "@/components/ui/row";
import { useUserId } from "@/lib/auth";
import { usePendingExercises } from "@/lib/pending-exercises";
import {
  useResolvedUserPrefs,
  useUpdateUserPrefs,
} from "@/lib/profile-queries";
import {
  copyExerciseOpts,
  useCreateExercise,
  useDeleteExercise,
  useExerciseFavorites,
  useExercises,
  useLastSets,
  useMachines,
  useMetrics,
  useRecentExerciseIds,
  useSetExerciseFavorite,
  useSetMetricExercises,
  useUpdateExercise,
} from "@/lib/queries";
import { useUnit } from "@/lib/settings";
import { useInView } from "@/lib/use-in-view";
import { cn } from "@/lib/utils";
import { useVoice } from "@/lib/voice";

// The exercise library: search first, one Filters button, whole row opens the
// exercise, everything else about a row behind its "..." (docs/DECISIONS.md
// 2026-12-22). Machines and custom metrics are their own pages (`v=`).
const NO_EXERCISES: Exercise[] = [];
/** Rows per step. The seeded library is ~900 rows; more load as you scroll. */
const STEP = 40;

type Section = {
  key: string;
  label: string;
  testId: string;
  items: Exercise[];
  /** Muscle whose "Best for" panel sits in the header. */
  muscle?: string;
};

export default function LibraryScreen() {
  const { t } = useVoice();
  const { data, isLoading, isError, refetch } = useExercises();
  // Presence, not query status: a failed background refetch (every bulk run
  // ends in one) flips `status` to error while the fetched list is still in
  // `data` and on screen.
  const exercises = data ?? NO_EXERCISES;
  const libraryLoaded = data !== undefined;
  const { data: metrics = [] } = useMetrics();
  const { data: machines = [] } = useMachines();
  const { data: favorites = [] } = useExerciseFavorites();
  // Rows whose INSERT hasn't landed: favorites, tags, metrics and archive all
  // key off exercise id server-side, so they must wait for the real row.
  const pendingExercises = usePendingExercises();
  const setFavorite = useSetExerciseFavorite();
  const favoriteIds = useMemo(
    () => new Set(favorites.filter((f) => f.favorite).map((f) => f.exerciseId)),
    [favorites],
  );
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState("");
  const [muscle, setMuscle] = useState("");
  const [equipment, setEquipment] = useState("");
  const [tier, setTier] = useState<TierFilter>("");
  const [yoursOnly, setYoursOnly] = useState(false);
  const me = useUserId();
  const [limit, setLimit] = useState(STEP);
  const [managingId, setManagingId] = useState<string | null>(null);
  const managing = exercises.find((e) => e.id === managingId);
  const [editorTarget, setEditorTarget] = useState<
    { mode: "create" } | { mode: "edit"; exercise: Exercise } | null
  >(null);
  // Deep link (`?new=1`) opens straight into the create sheet.
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.get("new") === "1") {
      setEditorTarget({ mode: "create" });
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete("new");
          return next;
        },
        { replace: true },
      );
    }
  }, [searchParams, setSearchParams]);

  // What was here when the page opened, so anything added since can lead the
  // list instead of landing somewhere down the alphabet.
  const [known, setKnown] = useState<Set<string> | null>(null);
  if (known === null && libraryLoaded) {
    setKnown(new Set(exercises.map((e) => e.id)));
  }

  const { exerciseGrouping } = useResolvedUserPrefs();
  const updatePrefs = useUpdateUserPrefs();
  const { data: recentIds = [] } = useRecentExerciseIds(30);

  const q = query.trim().toLowerCase();
  const narrowed = Boolean(
    q || region || muscle || equipment || tier || yoursOnly,
  );
  const sections = useMemo((): Section[] => {
    if (narrowed) {
      const found = filterExercises(
        exercises,
        q,
        muscle,
        tier,
        equipment,
        region,
      ).filter((ex) => !yoursOnly || isOwnExercise(ex, me));
      if (found.length === 0) return [];
      // Best name match first; ties keep the list's name order.
      const rank = (e: Exercise) => {
        const n = e.name.toLowerCase();
        return n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3;
      };
      if (q) found.sort((a, b) => rank(a) - rank(b));
      return [
        {
          key: "results",
          label: muscle && muscle !== "other" ? muscleLabel(muscle) : "Results",
          testId: muscle ? `muscle-group-${muscle}` : "library-results",
          items: found,
          muscle: muscle && muscle !== "other" ? muscle : undefined,
        },
      ];
    }
    const taken = new Set<string>();
    const take = (items: Exercise[]) => {
      const out = items.filter((e) => !taken.has(e.id));
      for (const e of out) taken.add(e.id);
      return out;
    };
    const byId = new Map(exercises.map((e) => [e.id, e]));
    const added = take(
      exercises.filter((e) => e.isCustom && known && !known.has(e.id)),
    );
    const recent = take(
      recentIds.flatMap((id) => {
        const e = byId.get(id);
        return e ? [e] : [];
      }),
    );
    const favs = take(exercises.filter((e) => favoriteIds.has(e.id)));
    const band = (key: string, label: string, items: Exercise[]): Section => ({
      key,
      label,
      testId: `library-band-${key}`,
      items,
    });
    return [
      band("added", "Just added", added),
      band("recent", "Recent", recent),
      band("favorites", "Favorites", favs),
      ...groupRest(take(exercises), exerciseGrouping).map((g) => ({
        ...g,
        testId: `rest-group-${g.key}`,
      })),
    ].filter((s) => s.items.length > 0);
  }, [
    exercises,
    narrowed,
    q,
    region,
    muscle,
    equipment,
    tier,
    yoursOnly,
    me,
    known,
    recentIds,
    favoriteIds,
    exerciseGrouping,
  ]);

  // A new search or filter starts from the top of its own results.
  const listKey = [q, region, muscle, equipment, tier, yoursOnly].join("|");
  const [shownKey, setShownKey] = useState(listKey);
  if (shownKey !== listKey) {
    setShownKey(listKey);
    setLimit(STEP);
  }
  const total = sections.reduce((n, s) => n + s.items.length, 0);
  let left = limit;
  const visible = sections.flatMap((s) => {
    const items = s.items.slice(0, Math.max(0, left));
    left -= items.length;
    return items.length ? [{ ...s, items, count: s.items.length }] : [];
  });

  // Stable identities keep the memoized rows out of the re-render that every
  // optimistic write triggers.
  const favoriteMutate = setFavorite.mutate;
  const onToggleFavorite = useCallback(
    (exerciseId: string, favorite: boolean) =>
      favoriteMutate({ exerciseId, favorite }),
    [favoriteMutate],
  );

  const customMetrics = metrics.filter((m) => m.ownerId !== null);

  return (
    <div className="px-4 pt-2 pb-6">
      <h2 className="sr-only">Exercises</h2>
      <ExerciseFilterBar
        query={query}
        onQuery={setQuery}
        region={region}
        onRegion={setRegion}
        muscle={muscle}
        onMuscle={setMuscle}
        equipment={equipment}
        onEquipment={setEquipment}
        extraCount={(tier ? 1 : 0) + (yoursOnly ? 1 : 0)}
        onClearExtra={() => {
          setTier("");
          setYoursOnly(false);
        }}
      >
        <TierLegend
          label="Quality"
          active={tier}
          onSelect={(v) => setTier((prev) => (prev === v ? "" : v))}
        />
        <ToggleChip
          className="self-start"
          pressed={yoursOnly}
          onClick={() => setYoursOnly((v) => !v)}
          data-testid="library-filter-yours"
        >
          Only my exercises
        </ToggleChip>
        <FilterField label="Group the full list by">
          <ChipGroup
            value={exerciseGrouping}
            onValueChange={(v) =>
              v &&
              updatePrefs.mutate({
                exerciseGrouping: v as typeof exerciseGrouping,
              })
            }
            aria-label="Group exercises by"
          >
            <ChipItem value="joint_action" data-testid="group-joint-action">
              Movement
            </ChipItem>
            <ChipItem value="region" data-testid="group-region">
              Body region
            </ChipItem>
          </ChipGroup>
        </FilterField>
      </ExerciseFilterBar>

      <div className="mt-2 flex gap-2">
        <Button
          variant="outline"
          className="flex-1"
          onClick={() => setEditorTarget({ mode: "create" })}
          data-testid="new-exercise-btn"
        >
          <Plus className="size-4" />
          New exercise
        </Button>
        <BulkAddDialog
          exercises={exercises}
          libraryLoaded={libraryLoaded}
          libraryFailed={isError && !libraryLoaded}
          onRetryLibrary={() => void refetch()}
        />
      </div>
      <BulkAddFailures />

      {!narrowed && (
        <nav
          aria-label="More in Exercises"
          className="mt-4 overflow-hidden rounded-md bg-surface"
        >
          <SubPageLink
            view="machines"
            label="My machines"
            count={machines.length}
          />
          <SubPageLink
            view="metrics"
            label="Custom metrics"
            count={customMetrics.length}
          />
        </nav>
      )}

      {editorTarget && (
        <ExerciseEditor
          open
          onOpenChange={(open) => !open && setEditorTarget(null)}
          mode={editorTarget.mode}
          exercise={
            editorTarget.mode === "edit" ? editorTarget.exercise : undefined
          }
        />
      )}
      <ManageExercise
        exercise={managing}
        setMetrics={customMetrics.filter((m) => m.scope === "set")}
        onClose={() => setManagingId(null)}
        onEdit={(exercise) => {
          setManagingId(null);
          setEditorTarget({ mode: "edit", exercise });
        }}
      />

      <div className="mt-4">
        {isError && !libraryLoaded ? (
          <div
            className="flex flex-col items-center gap-2 rounded-md bg-surface px-4 py-6 text-center"
            data-testid="library-error"
          >
            <p role="alert" className="text-sm text-neg">
              {t(
                "Couldn't reach the server. Your exercises may still be there.",
                "The frog couldn't reach the pond. Your exercises may still be there.",
              )}
            </p>
            <Button
              variant="outline"
              onClick={() => void refetch()}
              data-testid="library-retry"
            >
              Retry
            </Button>
          </div>
        ) : isLoading ? (
          <p className="py-6 text-center text-sm text-soft">
            {t("Loading…", "The frog is thinking…")}
          </p>
        ) : total === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-md bg-surface px-4 py-6 text-center">
            <p className="text-sm text-soft">
              {narrowed
                ? t("No exercises match.", "No specimens match.")
                : t("No exercises yet.", "No specimens yet.")}
            </p>
          </div>
        ) : (
          <>
            {visible.map((s) => (
              <section
                key={s.key}
                data-testid={s.testId}
                className="mb-5 last:mb-0"
              >
                <header className="flex min-h-9 items-center gap-2 px-1">
                  <h3 className="text-sm font-semibold">{s.label}</h3>
                  <span className="num text-xs text-soft">{s.count}</span>
                  {s.muscle && (
                    <span className="ml-auto">
                      <BestForMuscle muscle={s.muscle} exercises={exercises} />
                    </span>
                  )}
                </header>
                <ul className="overflow-hidden rounded-md bg-surface">
                  {s.items.map((ex) => (
                    <ExerciseRow
                      key={ex.id}
                      exercise={ex}
                      machine={machines.find((m) => m.id === ex.machineId)}
                      isFavorite={favoriteIds.has(ex.id)}
                      onToggleFavorite={onToggleFavorite}
                      pending={pendingExercises.has(ex.id)}
                      onManage={setManagingId}
                    />
                  ))}
                </ul>
              </section>
            ))}
            {total > limit && (
              <LoadMore
                key={limit}
                left={total - limit}
                onMore={() => setLimit((n) => n + STEP)}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}

function SubPageLink({
  view,
  label,
  count,
}: {
  view: string;
  label: string;
  count: number;
}) {
  return (
    <Link
      to={`/plan?s=library&v=${view}`}
      className={rowClass()}
      data-testid={`library-${view}-link`}
    >
      <span className="text-sm font-medium">{label}</span>
      <span className="flex items-center gap-2">
        <span className="num text-xs text-soft">{count}</span>
        <CaretRight className="size-4 text-faint" />
      </span>
    </Link>
  );
}

/** Loads the next step when it scrolls into view; also a real button. */
function LoadMore({ left, onMore }: { left: number; onMore: () => void }) {
  const [ref, inView] = useInView<HTMLDivElement>();
  const more = useRef(onMore);
  more.current = onMore;
  useEffect(() => {
    if (inView) more.current();
  }, [inView]);
  return (
    <div ref={ref}>
      <Button
        variant="outline"
        className="w-full"
        onClick={onMore}
        data-testid="library-load-more"
      >
        Show more ({left} left)
      </Button>
    </div>
  );
}

// Default-browse grouping (F14, R12): by first joint action (Frog default) or
// by muscle region of the primary muscle. Exercises with no data land in
// "Other". Within a group the incoming name order is kept.
function groupRest(
  items: Exercise[],
  mode: "joint_action" | "region",
): { key: string; label: string; items: Exercise[] }[] {
  const buckets = new Map<string, Exercise[]>();
  const push = (k: string, ex: Exercise) => {
    const b = buckets.get(k);
    if (b) b.push(ex);
    else buckets.set(k, [ex]);
  };
  for (const ex of items) {
    if (mode === "joint_action") push(ex.jointActions?.[0] ?? "other", ex);
    else {
      const m = ex.muscleTargets?.[0]?.muscle;
      push((m && regionOf(m)) || "other", ex);
    }
  }
  const out: { key: string; label: string; items: Exercise[] }[] = [];
  if (mode === "region") {
    for (const r of MUSCLE_REGIONS) {
      const b = buckets.get(r);
      if (b) out.push({ key: r, label: MUSCLE_REGION_LABELS[r], items: b });
    }
  } else {
    const keys = [...buckets.keys()].filter((k) => k !== "other");
    keys.sort((a, b) => jointActionLabel(a).localeCompare(jointActionLabel(b)));
    for (const k of keys)
      out.push({
        key: k,
        label: jointActionLabel(k),
        items: buckets.get(k) ?? [],
      });
  }
  const other = buckets.get("other");
  if (other) out.push({ key: "other", label: "Other", items: other });
  return out;
}

// Ranked joint actions (with nuance + citations) and the user's best
// exercises for one muscle — the "pick the best exercise" view.
function BestForMuscle({
  muscle,
  exercises,
}: {
  muscle: string;
  exercises: Exercise[];
}) {
  const { t } = useVoice();
  const ratings = ratingsForMuscle(muscle);
  const ranked = exercises
    .map((e) => ({
      exercise: e,
      target: e.muscleTargets?.find((t) => t.muscle === muscle),
    }))
    .filter((x): x is { exercise: Exercise; target: MuscleTarget } =>
      Boolean(x.target),
    )
    .sort((a, b) => tierRank(a.target.tier) - tierRank(b.target.tier));

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" data-testid={`best-for-${muscle}`}>
          Best picks
        </Button>
      </DialogTrigger>
      <DialogContent title={`Best for ${muscleLabel(muscle)}`}>
        <div className="flex max-h-96 flex-col gap-4 overflow-y-auto">
          <div>
            <h3 className="text-2xs font-medium tracking-widest text-faint uppercase">
              Joint actions, ranked
            </h3>
            <ul className="mt-2 flex flex-col gap-2">
              {ratings.map((r) => (
                <li key={r.jointAction} className="flex items-start gap-2">
                  <TierBadge tier={r.tier} />
                  <span className="min-w-0 text-xs">
                    <span className="text-ink">
                      {jointActionLabel(r.jointAction)}
                    </span>
                    {r.note && (
                      <span className="block text-2xs text-soft">{r.note}</span>
                    )}
                    {r.citations && r.citations.length > 0 && (
                      <span className="block truncate text-2xs text-faint">
                        {r.citations.join(" · ")}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-2xs font-medium tracking-widest text-faint uppercase">
              Your exercises
            </h3>
            {ranked.length === 0 ? (
              <p className="mt-2 text-2xs text-faint">
                {t(
                  "Nothing targets this muscle yet.",
                  "Nothing targets this muscle yet. The frog refuses to speculate.",
                )}
              </p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1">
                {ranked.map(({ exercise, target }) => (
                  <li key={exercise.id} className="flex items-center gap-2">
                    <TierBadge tier={target.tier} />
                    <ExerciseThumb
                      imageUrl={exercise.imageUrl}
                      name={exercise.name}
                    />
                    <span className="truncate text-xs">{exercise.name}</span>
                    <JointActionChips actions={exercise.jointActions} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const ExerciseRow = memo(function ExerciseRow({
  exercise,
  machine,
  isFavorite,
  onToggleFavorite,
  pending,
  onManage,
}: {
  exercise: Exercise;
  machine?: Machine;
  isFavorite: boolean;
  onToggleFavorite: (exerciseId: string, favorite: boolean) => void;
  pending: boolean;
  onManage: (exerciseId: string) => void;
}) {
  // Gate the per-row last-set lookup on visibility, or every row on the page
  // fires its own query on open.
  const [rowRef, inView] = useInView<HTMLLIElement>();
  const muscle = primaryMuscleKey(exercise);
  const facts = [
    muscle !== "other" ? muscleLabel(muscle) : null,
    exercise.equipment
      ? EQUIPMENT_LABELS[exercise.equipment as keyof typeof EQUIPMENT_LABELS]
      : null,
    machine
      ? `${machine.brand ? `${machine.brand} ` : ""}${machine.name}`
      : null,
    ...(exercise.tags ?? []),
  ].filter(Boolean);
  return (
    <li
      ref={rowRef}
      className="flex items-center gap-2 pr-2"
      data-testid={`exercise-row-${exercise.name}`}
    >
      <Link
        to={`/exercises/${exercise.id}`}
        className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2 pl-3 transition-colors duration-150 hover:bg-surface-hover"
        data-testid={`open-exercise-${exercise.name}`}
      >
        <ExerciseThumb
          imageUrl={exercise.imageUrl}
          name={exercise.name}
          className="size-11 rounded-sm"
        />
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "line-clamp-2 text-sm font-semibold",
              tierNameClass(primaryTier(exercise)),
            )}
          >
            {exercise.name}
          </span>
          <span className="line-clamp-2 text-xs text-soft">
            {facts.join(" · ")}
          </span>
          {inView && !pending && <LastSetSummary exerciseId={exercise.id} />}
        </span>
        {pending ? (
          <span className="shrink-0 text-xs text-soft">saving…</span>
        ) : (
          exercise.isCustom &&
          (exercise.ownerId === null ? (
            <span
              className="shrink-0 rounded-xs bg-surface-2 px-2 py-1 text-2xs text-soft"
              data-testid={`shared-badge-${exercise.name}`}
            >
              shared
            </span>
          ) : (
            <span className="shrink-0 rounded-xs bg-accent-soft px-2 py-1 text-2xs text-accent-ink">
              yours
            </span>
          ))
        )}
      </Link>
      <FavoriteButton
        favorite={isFavorite}
        onToggle={() => onToggleFavorite(exercise.id, !isFavorite)}
        name={exercise.name}
        disabled={pending}
      />
      <IconButton
        title={`${exercise.name} options`}
        disabled={pending}
        onClick={() => onManage(exercise.id)}
        data-testid={`exercise-row-toggle-${exercise.name}`}
      >
        <DotsThree className="size-5" weight="bold" />
      </IconButton>
    </li>
  );
});

// One sheet for the whole list: custom metrics on this exercise, plus tags,
// edit, copy and archive for the rows you may change.
function ManageExercise({
  exercise: current,
  setMetrics,
  onClose,
  onEdit,
}: {
  exercise: Exercise | undefined;
  setMetrics: Metric[];
  onClose: () => void;
  onEdit: (exercise: Exercise) => void;
}) {
  const toggleMetric = useSetMetricExercises();
  const update = useUpdateExercise();
  const deleteExercise = useDeleteExercise();
  const createExercise = useCreateExercise();
  const [confirming, setConfirming] = useState(false);
  // Keep the last exercise so the sheet doesn't blank during its exit.
  const [held, setHeld] = useState(current);
  if (current && current !== held) setHeld(current);
  const exercise = current ?? held;
  if (!exercise) return null;
  const own = exercise.isCustom && exercise.ownerId !== null;
  return (
    <>
      <Dialog open={!!current} onOpenChange={(o) => !o && onClose()}>
        <DialogContent title={exercise.name}>
          <div className="flex flex-col gap-5">
            <section>
              <h3 className="text-sm font-semibold">Track on every set</h3>
              {setMetrics.length === 0 ? (
                <p className="mt-1 text-sm text-soft">
                  No custom metrics yet.{" "}
                  <Link
                    to="/plan?s=library&v=metrics"
                    className="text-accent-ink underline"
                  >
                    Add one
                  </Link>
                </p>
              ) : (
                setMetrics.map((m) => {
                  const enabled = m.exerciseIds?.includes(exercise.id) ?? false;
                  return (
                    <label
                      key={m.id}
                      className="flex min-h-11 items-center gap-3 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={() =>
                          toggleMetric.mutate({
                            metricId: m.id,
                            exerciseIds: enabled
                              ? (m.exerciseIds ?? []).filter(
                                  (id) => id !== exercise.id,
                                )
                              : [...(m.exerciseIds ?? []), exercise.id],
                          })
                        }
                        className="size-5 accent-(--color-accent-mark)"
                        data-testid={`enable-metric-${m.name}-${exercise.name}`}
                      />
                      <span className="flex-1">{m.name}</span>
                      <span className="text-xs text-soft">{m.type}</span>
                    </label>
                  );
                })
              )}
            </section>

            {own && (
              <section>
                <h3 className="mb-2 text-sm font-semibold">Tags</h3>
                <TagEditor exercise={exercise} update={update} />
              </section>
            )}

            {own ? (
              <div className="flex flex-col gap-2">
                <Button
                  variant="outline"
                  onClick={() => onEdit(exercise)}
                  data-testid={`edit-exercise-${exercise.name}`}
                >
                  <PencilSimple className="size-4" />
                  Edit exercise
                </Button>
                <Button
                  variant="ghost"
                  className="text-neg"
                  onClick={() => setConfirming(true)}
                  data-testid={`archive-exercise-${exercise.name}`}
                >
                  <Archive className="size-4" />
                  Archive exercise
                </Button>
              </div>
            ) : (
              <div>
                <p className="mb-2 text-sm text-soft">
                  {exercise.isCustom
                    ? "Shared with everyone, so it can't be edited. A private copy can."
                    : "Built in, so it can't be edited. A private copy can."}
                </p>
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => {
                    // A fork is never itself published (share: false).
                    createExercise.mutate({
                      name: `${exercise.name} (copy)`,
                      opts: { ...copyExerciseOpts(exercise), share: false },
                    });
                    onClose();
                  }}
                  data-testid={`fork-exercise-${exercise.name}`}
                >
                  <Copy className="size-4" />
                  Make a private copy
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Archive ${exercise.name}?`}
        description="It leaves your library and the exercise picker. Past workouts keep it."
        confirmLabel="Archive"
        confirmTestId={`confirm-archive-${exercise.name}`}
        onConfirm={() => {
          deleteExercise.mutate(exercise.id);
          onClose();
        }}
      />
    </>
  );
}

// "Last set" line — reuses the ghost-prefill lookup (most recent prior
// session's sets), no separate history query needed. useLastSets already
// scopes to the single most recent session; the set_logs rows come back
// grouped by set_no ascending (set 1, 2, …), so the last entry is the last
// set they did — that one line, not the whole session (Note 15).
function LastSetSummary({ exerciseId }: { exerciseId: string }) {
  const { unit } = useUnit();
  const { data: sets = [] } = useLastSets(exerciseId);
  if (sets.length === 0) return null;
  const summary = formatPrevious(sets[sets.length - 1], (kg) =>
    formatWeight(kg, unit),
  );
  if (!summary) return null;
  return (
    <span className="num block truncate text-xs text-soft">
      Last: {summary}
    </span>
  );
}

function TagEditor({
  exercise,
  update,
}: {
  exercise: Exercise;
  update: ReturnType<typeof useUpdateExercise>;
}) {
  const [tagDraft, setTagDraft] = useState("");
  // Hold the latest tags so a rapid second add appends to the first instead of
  // reading stale props (the optimistic cache update lags a render behind).
  const tagsRef = useRef(exercise.tags ?? []);
  tagsRef.current = exercise.tags ?? [];

  function addTag(raw: string = tagDraft) {
    const tag = raw.trim().replace(/,+$/, "");
    setTagDraft("");
    if (!tag) return;
    const current = tagsRef.current;
    if (current.includes(tag)) return;
    const nextTags = [...current, tag];
    tagsRef.current = nextTags;
    update.mutate({ exerciseId: exercise.id, patch: { tags: nextTags } });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {(exercise.tags ?? []).map((t) => (
        <span
          key={t}
          className="rounded-sm flex items-center gap-1 bg-surface-2 pl-3 text-2xs text-soft"
        >
          {t}
          <button
            type="button"
            title={`Remove tag ${t}`}
            aria-label={`Remove tag ${t}`}
            onClick={() =>
              update.mutate({
                exerciseId: exercise.id,
                patch: { tags: (exercise.tags ?? []).filter((x) => x !== t) },
              })
            }
            className="flex size-11 items-center justify-center rounded-xs md:size-8 bg-surface-2 text-faint hover:text-neg"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <Input
        value={tagDraft}
        onChange={(e) => {
          if (e.target.value.endsWith(",")) {
            addTag(e.target.value);
          } else {
            setTagDraft(e.target.value);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            addTag();
          }
        }}
        placeholder="+ tag"
        aria-label="Add tag"
        className="w-28"
        data-testid={`tag-input-${exercise.name}`}
      />
    </div>
  );
}
