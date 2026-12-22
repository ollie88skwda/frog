import {
  lastPerformedByRoutine,
  type Session,
  suggestRoutineId,
  toDisplayWeight,
} from "@frog/core";
import { CaretDown, Check, Play, Plus } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { DeltaChip } from "@/components/data";
import {
  type Readiness,
  ReadinessRow,
  readinessToConditions,
} from "@/components/readiness-strip";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  estimateMinutes,
  formatReps,
  formatRir,
  restartGapDays,
  useCoach,
} from "@/lib/coach-queries";
import { formatDaysAgo, formatTime } from "@/lib/format";
import { useAllSessions } from "@/lib/profile-queries";
import { useActiveProgram } from "@/lib/program-queries";
import { useActiveSession } from "@/lib/queries";
import { useRepo } from "@/lib/repo";
import { userFacingRepoError } from "@/lib/repo-error";
import {
  useRoutineDetail,
  useRoutineFolders,
  useRoutines,
} from "@/lib/routine-queries";
import { useUnit } from "@/lib/settings";
import { useStartRoutineSession } from "@/lib/start-session";
import { cn } from "@/lib/utils";

// Today hero (F5, redesign §8.1). What today is comes from `suggestRoutineId`
// in @frog/core, the same rule the Trainer used (AGENTS.md "What's next"). The
// prescription rows come from useCoach(); readiness entered on this page is written
// onto the session at start (C1/C7/C9d: readiness before the first set).

/** Lifts listed before "Show all": enough to know the day at a glance. */
const MAX_ROWS = 4;

type StartFrom = "routine" | "empty";

const CTA =
  "flex h-14 w-full items-center justify-center gap-2 bg-accent text-base font-semibold text-on-accent transition-colors duration-150 hover:bg-accent-hover disabled:opacity-60";

export function HomeHero() {
  const navigate = useNavigate();
  const repo = useRepo();
  const qc = useQueryClient();
  const { unit } = useUnit();
  const { data: active } = useActiveSession();
  const { data: routines = [] } = useRoutines();
  const { data: folders = [] } = useRoutineFolders();
  const { data: program } = useActiveProgram();
  const { data: sessions = [] } = useAllSessions();
  const startRoutine = useStartRoutineSession();
  const writeReadiness = useMutation({
    mutationFn: (v: { sessionId: string; values: Record<string, number> }) =>
      repo.updateSessionConditions(v.sessionId, v.values),
    onSuccess: (_d, v) =>
      qc.invalidateQueries({ queryKey: ["session", v.sessionId] }),
  });
  const [picked, setPicked] = useState<string | null>(null);
  const [readiness, setReadiness] = useState<Readiness>({});
  const [switching, setSwitching] = useState(false);
  const [showLifts, setShowLifts] = useState(false);
  const [starting, setStarting] = useState<StartFrom | null>(null);
  const [startError, setStartError] = useState<{
    from: StartFrom;
    message: string;
  } | null>(null);

  const lastPerformed = useMemo(
    () => lastPerformedByRoutine(sessions),
    [sessions],
  );
  const suggestedId = useMemo(
    () => suggestRoutineId(routines, lastPerformed, program?.folderId),
    [routines, lastPerformed, program?.folderId],
  );
  const selectedId =
    picked && routines.some((r) => r.id === picked) ? picked : suggestedId;
  const selected = routines.find((r) => r.id === selectedId) ?? null;
  const { data: detail } = useRoutineDetail(active ? null : selectedId);
  const coach = useCoach(active ? null : selectedId);

  const programFolder =
    program && selected?.folderId === program.folderId
      ? (folders.find((f) => f.id === program.folderId) ?? null)
      : null;

  // C15: 2+ weeks since any completed session.
  const lastEnded = useMemo(
    () =>
      sessions.reduce<number | null>(
        (m, s) =>
          s.endedAt != null && (m == null || s.endedAt > m) ? s.endedAt : m,
        null,
      ),
    [sessions],
  );
  const gap = restartGapDays(lastEnded);

  async function begin(from: StartFrom, create: () => Promise<Session>) {
    if (starting) return;
    setStarting(from);
    setStartError(null);
    let session: Session;
    try {
      session = await create();
    } catch (e) {
      setStartError({ from, message: userFacingRepoError(e) });
      setStarting(null);
      return;
    }
    navigate(`/session/${session.id}`);
    const values = readinessToConditions(readiness);
    if (Object.keys(values).length === 0) return;
    writeReadiness.mutate({ sessionId: session.id, values });
  }

  function startSelected() {
    if (!selected) return;
    const id = selected.id;
    void begin("routine", () => startRoutine(id, coach.overrides));
  }

  function startEmpty() {
    void begin("empty", async () => {
      const session = await repo.startSession();
      void qc.invalidateQueries({ queryKey: ["active-session"] });
      return session;
    });
  }

  if (active) {
    return (
      <section
        className="mt-4 rounded-md bg-surface p-4"
        data-testid="home-hero"
      >
        <p className="text-2xs font-medium tracking-widest text-faint uppercase">
          Workout in progress
        </p>
        <h2 className="mt-1 truncate text-2xl font-semibold tracking-tight">
          {active.title ?? "Workout"}
        </h2>
        <p className="num mt-1 text-2xs text-faint">
          started {formatTime(active.startedAt)}
        </p>
        <button
          type="button"
          className={cn(CTA, "mt-4")}
          onClick={() => navigate(`/session/${active.id}`)}
          data-testid="hero-resume-btn"
        >
          <Play className="size-5" /> Resume workout
        </button>
      </section>
    );
  }

  if (routines.length === 0) {
    return (
      <section
        className="mt-4 rounded-md bg-surface p-4"
        data-testid="home-hero"
      >
        <h2 className="text-2xl font-semibold tracking-tight">
          Pick how you train
        </h2>
        <p className="mt-1 text-sm text-soft">Takes a minute.</p>
        <button
          type="button"
          className={cn(CTA, "mt-4")}
          onClick={() => navigate("/plan/build")}
          data-testid="hero-build-btn"
        >
          <Plus className="size-5" /> Build my program
        </button>
        <Button
          variant="outline"
          className="mt-2 w-full"
          disabled={starting != null}
          onClick={startEmpty}
          data-testid="start-session-btn"
        >
          {starting === "empty" ? "Starting…" : "Start empty workout"}
        </Button>
        {startError?.from === "empty" && (
          <p className="mt-2 text-xs text-neg">{startError.message}</p>
        )}
      </section>
    );
  }

  const more = coach.prescriptions.length - MAX_ROWS;
  const rows = showLifts
    ? coach.prescriptions
    : coach.prescriptions.slice(0, MAX_ROWS);
  const lastAt = selected ? lastPerformed.get(selected.id) : undefined;

  return (
    <>
      {gap != null && (
        <div
          className="mt-4 rounded-md bg-attn-soft px-4 py-3 text-sm text-attn"
          data-testid="restart-banner"
        >
          <span className="num font-semibold">{gap} days</span> since your last
          session. Consider restarting near 80-90% of your previous loads and
          rebuilding.
        </div>
      )}

      <section
        className="mt-4 overflow-hidden rounded-md bg-surface"
        data-testid="home-hero"
      >
        <div className="bg-accent-soft px-4 py-2">
          <span className="text-2xs font-medium tracking-widest text-accent-ink uppercase">
            {programFolder
              ? `Next in ${programFolder.name}`
              : "Today's session"}
          </span>
        </div>
        <div className="px-4 pt-3">
          <h2
            className="line-clamp-2 text-2xl leading-tight font-semibold tracking-tight"
            data-testid="hero-plan-name"
          >
            {selected?.name}
          </h2>
          <p className="num mt-1 text-xs text-soft">
            {detail
              ? `~${estimateMinutes(detail)} min · ${detail.exercises.length} lift${detail.exercises.length === 1 ? "" : "s"} · `
              : ""}
            {lastAt == null ? "not done yet" : `last ${formatDaysAgo(lastAt)}`}
          </p>

          {/* Fixed height while loading so the hero never jumps under the thumb. */}
          {coach.isLoading && (
            <ul className="mt-3 flex flex-col gap-2" aria-hidden>
              {[0, 1, 2].map((i) => (
                <li key={i} className="h-11 w-full bg-translucent" />
              ))}
            </ul>
          )}

          <ul className="mt-3 flex flex-col">
            {rows.map((p) => {
              const reps = formatReps(p);
              const rir = formatRir(p);
              return (
                <li
                  key={p.routineExerciseId}
                  className="flex min-h-9 items-center justify-between gap-3 py-1"
                  data-testid="prescription-row"
                >
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">
                    {p.exerciseName}
                  </span>
                  <span className="num shrink-0 text-xs text-soft">
                    {p.loadKg != null && (
                      <>
                        {toDisplayWeight(p.loadKg, unit)} {unit}{" "}
                      </>
                    )}
                    {p.sets}
                    {reps ? ` × ${reps}` : " sets"}
                    {rir ? ` ${rir}` : ""}
                  </span>
                  {p.deltaKg != null && (
                    <DeltaChip
                      delta={p.deltaKg}
                      unit={unit}
                      basis="vs last session"
                    />
                  )}
                </li>
              );
            })}
          </ul>
          {more > 0 && (
            <button
              type="button"
              onClick={() => setShowLifts((v) => !v)}
              aria-expanded={showLifts}
              data-testid="hero-lifts-toggle"
              className="num -mx-2 flex h-11 items-center gap-1 rounded-sm bg-surface px-2 text-xs font-semibold text-soft press duration-150 hover:bg-surface-hover"
            >
              {showLifts ? "Show fewer" : `Show ${more} more`}
              <CaretDown
                className={cn("size-4", showLifts && "rotate-180")}
                aria-hidden
              />
            </button>
          )}

          <button
            type="button"
            className={cn(CTA, "mt-3 rounded-sm")}
            disabled={!selected || starting != null}
            onClick={startSelected}
            data-testid="home-start-btn"
          >
            <Play className="size-5 shrink-0" />
            <span className="truncate">
              {starting === "routine"
                ? "Starting…"
                : `Start ${selected?.name ?? ""}`}
            </span>
          </button>
          {startError?.from === "routine" && (
            <p className="mt-2 text-xs text-neg">{startError.message}</p>
          )}
        </div>

        <div className="p-4 pt-2">
          {routines.length > 1 && (
            <Button
              variant="ghost"
              className="w-full"
              onClick={() => setSwitching(true)}
              data-testid="hero-switch"
            >
              Choose another routine
            </Button>
          )}
        </div>
      </section>
      <Button
        variant="outline"
        className="mt-3 w-full"
        disabled={starting != null}
        onClick={startEmpty}
        data-testid="start-session-btn"
      >
        {starting === "empty" ? "Starting…" : "Start empty workout"}
      </Button>
      {startError?.from === "empty" && (
        <p className="mt-2 text-xs text-neg">{startError.message}</p>
      )}

      <ReadinessRow value={readiness} onChange={setReadiness} />

      <Dialog open={switching} onOpenChange={setSwitching}>
        <DialogContent title="Choose a routine" aria-describedby={undefined}>
          <ul className="flex flex-col gap-1">
            {routines.map((r) => {
              const at = lastPerformed.get(r.id);
              const isSelected = r.id === selectedId;
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setPicked(r.id);
                      setSwitching(false);
                    }}
                    aria-pressed={isSelected}
                    data-testid={`hero-pick-${r.name}`}
                    className={cn(
                      "flex min-h-14 w-full items-center gap-3 rounded-sm px-3 py-2 text-left transition-colors duration-150",
                      isSelected
                        ? "bg-accent-soft"
                        : "bg-surface-2 hover:bg-surface-hover",
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 block text-sm font-medium">
                        {r.name}
                      </span>
                      <span className="num block text-xs text-soft">
                        {at == null
                          ? "not done yet"
                          : `last ${formatDaysAgo(at)}`}
                      </span>
                    </span>
                    {isSelected && (
                      <Check className="size-4 shrink-0 text-accent-ink" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
