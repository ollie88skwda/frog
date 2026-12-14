// Native only (lazy-mounted by AppShell when isNative()). Keeps the iOS
// widget / Live Activity in step with the open session, and writes the sets
// logged from them to Convex. docs/ios-widget.md has the whole loop:
//  1. drain: sets queued in the App Group by the widget's "Looks good" are
//     written with Repo.logSet (idempotent on their client id), acked, and
//     announced to an open session screen (WIDGET_LOGGED);
//  2. publish: the next sets (buildWidgetPlan) go back to the widget, or the
//     widget is cleared when no session is open.
// Runs on mount, on app resume, when an intent ran while the app was alive,
// when the session screen asks (requestWidgetRefresh), and when the open
// session changes.
import type { Exercise, Session } from "@frog/core";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import {
  ackWidgetPending,
  clearWidget,
  onWidgetChanged,
  publishWidgetPlan,
  readWidgetState,
  rememberWidgetLogs,
  WIDGET_REFRESH,
  widgetLoggingEnabled,
} from "@/lib/native-widget";
import { EXERCISES_STALE_MS } from "@/lib/queries";
import { useRepo } from "@/lib/repo";
import { useUnit } from "@/lib/settings";
import {
  buildWidgetPlan,
  type PendingWidgetLog,
  pendingToSetInput,
  type WidgetBlock,
} from "@/lib/widget-plan";

// Same key the session screen writes (screens/session.tsx ACTIVE_KEY).
const ACTIVE_KEY = "frog.session.active.";

export default function WidgetSync({ activeId }: { activeId: string | null }) {
  const repo = useRepo();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { unit } = useUnit();
  const run = useRef<{ busy: boolean; again: boolean }>({
    busy: false,
    again: false,
  });
  const unitRef = useRef(unit);
  unitRef.current = unit;

  // biome-ignore lint/correctness/useExhaustiveDependencies: sync reads live refs; re-created only with repo/qc
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function drain(): Promise<PendingWidgetLog[]> {
      const { plan, pending } = await readWidgetState();
      const done: PendingWidgetLog[] = [];
      for (const p of pending) {
        try {
          await repo.logSet(p.seId, pendingToSetInput(p), p.id, p.setNo);
          done.push(p);
        } catch (e) {
          // Left queued: the next sync retries with the same id (idempotent).
          console.warn("FROG_WIDGET_REPLAY_FAILED", p.id, e);
          break;
        }
      }
      await ackWidgetPending(done.map((p) => p.id));
      if (done.length) {
        // Reopening the app lands on the exercise the widget moved on to.
        const next = plan?.slots[plan.cursor];
        if (plan && next) {
          try {
            localStorage.setItem(ACTIVE_KEY + plan.sessionId, next.seId);
          } catch {
            /* storage unavailable: resume falls back to set state */
          }
        }
        rememberWidgetLogs(
          done.map((p) => ({
            seId: p.seId,
            set: {
              id: p.id,
              setNo: p.setNo,
              ...pendingToSetInput(p),
              setType: p.setType === "warmup" ? "warmup" : "normal",
              durationSec: null,
              distanceM: null,
              rir: null,
              rirMin: null,
              rirMax: null,
              rpe: null,
              note: null,
              restSec: null,
              side: null,
            },
          })),
        );
        void qc.invalidateQueries({ queryKey: ["records-data"] });
        void qc.invalidateQueries({ queryKey: ["recent-exercise-ids"] });
      }
      return done;
    }

    async function publish() {
      const session: Session | null = await repo.activeSession();
      if (!session || !widgetLoggingEnabled()) {
        await clearWidget();
        return;
      }
      const [ses, exercises, prefs, routine] = await Promise.all([
        repo.listSessionExercises(session.id),
        qc.fetchQuery({
          queryKey: ["exercises"],
          queryFn: () => repo.listExercises(),
          staleTime: EXERCISES_STALE_MS,
        }) as Promise<Exercise[]>,
        qc.fetchQuery({
          queryKey: ["user-prefs"],
          queryFn: () => repo.getUserPrefs(),
          staleTime: 60_000,
        }),
        session.routineId
          ? qc.fetchQuery({
              queryKey: ["routine-detail", session.routineId],
              queryFn: () => repo.getRoutineDetail(session.routineId as string),
            })
          : Promise.resolve(null),
      ]);
      const scope =
        prefs?.previousValuesScope === "routine"
          ? (session.routineId ?? undefined)
          : undefined;
      const exById = new Map(exercises.map((e) => [e.id, e]));
      const blocks: WidgetBlock[] = await Promise.all(
        ses.map(async (se) => {
          const ex = exById.get(se.exerciseId);
          const ghost = await qc.fetchQuery({
            queryKey: ["ghost", se.exerciseId, se.id, scope ?? null],
            queryFn: () =>
              repo.lastSetsForExercise(se.exerciseId, se.id, scope),
            staleTime: Number.POSITIVE_INFINITY,
          });
          const rex = se.routineExerciseId
            ? routine?.exercises.find((r) => r.id === se.routineExerciseId)
            : undefined;
          const seeds = (rex?.sets ?? []).map((s) => ({
            setType: s.setType ?? "normal",
            weightKg: s.targetWeightKg,
            reps: s.targetReps,
            laterality: s.laterality,
          }));
          return {
            seId: se.id,
            name: se.exerciseName,
            exerciseType: (ex?.exerciseType ??
              "weight_reps") as WidgetBlock["exerciseType"],
            unilateral:
              ex?.laterality === "unilateral" ||
              seeds.some((s) => s.laterality === "unilateral"),
            committed: se.sets,
            seeds,
            ghost,
          };
        }),
      );
      let activeSeId: string | null = null;
      try {
        activeSeId = localStorage.getItem(ACTIVE_KEY + session.id);
      } catch {
        /* storage unavailable: start from the first exercise */
      }
      await publishWidgetPlan(
        buildWidgetPlan({
          sessionId: session.id,
          unit: unitRef.current,
          blocks,
          activeSeId,
        }),
      );
    }

    async function sync() {
      const r = run.current;
      if (r.busy) {
        r.again = true;
        return;
      }
      r.busy = true;
      try {
        do {
          r.again = false;
          await drain();
          await publish();
        } while (r.again);
      } catch (e) {
        console.warn("FROG_WIDGET_SYNC_FAILED", e);
      } finally {
        r.busy = false;
      }
    }

    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void sync(), 250);
    };

    schedule();
    window.addEventListener(WIDGET_REFRESH, schedule);
    const onVisible = () => {
      if (document.visibilityState === "visible") schedule();
    };
    document.addEventListener("visibilitychange", onVisible);
    let offChanged: (() => void) | undefined;
    let cancelled = false;
    // Native posts "changed" after EVERY setPlan (frogRefreshSurfaces), so
    // resyncing on each one made publish -> changed -> publish a ~3/s loop of
    // sessions:active + sessions:detail. Only a queued widget log needs the
    // app (drain); plan-only changes (stepper) must not trigger a republish.
    const onChanged = () => {
      void readWidgetState().then(
        ({ pending }) => {
          if (pending.length > 0) schedule();
        },
        () => schedule(),
      );
    };
    void onWidgetChanged(onChanged).then((off) => {
      if (cancelled) off();
      else offChanged = off;
    });

    // Tapping the widget / Live Activity opens the session (or Today).
    let offUrl: (() => void) | undefined;
    void import("@capacitor/app").then(({ App }) =>
      App.addListener("appUrlOpen", (e) => {
        const m = /:\/\/widget\/session\/([\w-]+)/.exec(e.url);
        if (m) navigate(`/session/${m[1]}`);
        else if (e.url.includes("://widget/")) navigate("/");
      }).then((sub) => {
        if (cancelled) void sub.remove();
        else offUrl = () => void sub.remove();
      }),
    );

    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener(WIDGET_REFRESH, schedule);
      document.removeEventListener("visibilitychange", onVisible);
      offChanged?.();
      offUrl?.();
    };
  }, [repo, qc]);

  // A session started, finished or discarded; or the unit changed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the deps are the triggers
  useEffect(() => {
    window.dispatchEvent(new Event(WIDGET_REFRESH));
  }, [activeId, unit]);

  return null;
}
