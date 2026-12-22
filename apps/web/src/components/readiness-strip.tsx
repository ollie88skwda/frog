import { isConditionTracked, SEED_CONDITIONS } from "@frog/core";
import { CaretRight, Minus, Plus } from "@phosphor-icons/react";
import { InfoTip } from "@/components/lesson";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from "@/components/ui/dialog";
import { IconButton } from "@/components/ui/icon-button";
import { rowClass } from "@/components/ui/row";
import { ScaleSlider } from "@/components/ui/scale-slider";
import { useTrackedConditions } from "@/lib/queries";

/** Today's check-in (F5, C7/C9d: readiness before the first set). Values are
 * keyed by seeded condition metric id, the same shape as
 * `sessions.conditionValues`, so they are written straight onto the session at
 * start. Optional: leaving it untouched writes nothing. */
export type Readiness = Record<string, number | undefined>;

const SLEEP = SEED_CONDITIONS.sleepH;
const STRESS = SEED_CONDITIONS.stress;
const CAFFEINE = SEED_CONDITIONS.caffeineMg;

/** Drop undefined entries so the written values are exactly what was entered. */
export function readinessToConditions(r: Readiness): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(r)) if (v != null) out[k] = v;
  return out;
}

/** One optional row on Today: shows what was entered, opens the check-in as a
 *  sheet. Never stands between the user and Start. */
export function ReadinessRow({
  value,
  onChange,
}: {
  value: Readiness;
  onChange: (next: Readiness) => void;
}) {
  const { data: prefs = [] } = useTrackedConditions();
  const prefsSimple = prefs.map((p) => ({
    metricId: p.metricId,
    tracked: p.tracked,
  }));
  const caffeineOn = isConditionTracked(CAFFEINE, prefsSimple, []);
  const sleep = value[SLEEP];
  const stress = value[STRESS];
  const set = (id: string, v: number | undefined) =>
    onChange({ ...value, [id]: v });
  const stepSleep = (d: number) =>
    set(SLEEP, Math.min(14, Math.max(0, (sleep ?? 7.5) + d)));

  const caffeine = value[CAFFEINE];
  const summary = [
    sleep != null && `${sleep} h sleep`,
    stress != null && `stress ${stress}/10`,
    caffeine != null && `${caffeine} mg caffeine`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Dialog>
      <DialogTrigger
        className={rowClass({
          className: "mt-3 h-auto min-h-14 w-full rounded-md bg-surface py-2",
        })}
        data-testid="readiness-row"
      >
        <span className="min-w-0 flex-1 text-left">
          <span className="block text-sm font-medium text-ink">
            How do you feel today?
          </span>
          <span className="num block text-xs text-soft">
            {summary || "Optional: sleep and stress"}
          </span>
        </span>
        <CaretRight className="size-4 shrink-0 text-soft" />
      </DialogTrigger>
      <DialogContent title="Before you train" aria-describedby={undefined}>
        <div data-testid="readiness-strip">
          <div className="flex items-center gap-2 text-xs text-soft">
            Saved with the workout you start today.
            <InfoTip lessonId="readiness" />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-sm text-ink">Sleep</span>
            <div className="flex items-center gap-2">
              <IconButton title="Less sleep" onClick={() => stepSleep(-0.5)}>
                <Minus className="size-4" />
              </IconButton>
              <span
                className="num w-16 text-center text-sm font-semibold text-ink"
                role="status"
                aria-label={
                  sleep == null ? "Sleep not set" : `Sleep ${sleep} hours`
                }
                data-testid="readiness-sleep"
              >
                {sleep == null ? "–" : `${sleep} h`}
              </span>
              <IconButton title="More sleep" onClick={() => stepSleep(0.5)}>
                <Plus className="size-4" />
              </IconButton>
            </div>
          </div>

          <div className="mt-3">
            <div className="flex min-h-11 items-center justify-between gap-2 md:min-h-8">
              <span className="text-sm text-ink">Stress</span>
              <div className="flex items-center gap-2">
                <span className="num text-sm font-semibold text-ink">
                  {stress == null ? (
                    <span className="font-normal text-faint">Not set</span>
                  ) : (
                    <>
                      {stress}
                      <span className="font-normal text-faint"> / 10</span>
                    </>
                  )}
                </span>
                {stress != null && (
                  <button
                    type="button"
                    onClick={() => set(STRESS, undefined)}
                    className="inline-flex h-11 items-center rounded-sm bg-secondary px-3 text-xs font-semibold text-on-secondary md:h-8"
                    data-testid="readiness-stress-clear"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <ScaleSlider
              label="Stress, 1 calm to 10 maxed out"
              value={stress}
              onChange={(v) => set(STRESS, v)}
              testId="readiness-stress"
            />
          </div>

          {caffeineOn && (
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-sm text-ink">Caffeine</span>
              <div className="flex items-center gap-2">
                <IconButton
                  title="Less caffeine"
                  onClick={() =>
                    set(CAFFEINE, Math.max(0, (value[CAFFEINE] ?? 0) - 50))
                  }
                >
                  <Minus className="size-4" />
                </IconButton>
                <span className="num w-16 text-center text-sm font-semibold text-ink">
                  {value[CAFFEINE] ?? 0} mg
                </span>
                <IconButton
                  title="More caffeine"
                  onClick={() => set(CAFFEINE, (value[CAFFEINE] ?? 0) + 50)}
                >
                  <Plus className="size-4" />
                </IconButton>
              </div>
            </div>
          )}
        </div>
        <div className="mt-6 flex gap-2">
          {summary && (
            <Button
              variant="ghost"
              onClick={() => onChange({})}
              data-testid="readiness-clear"
            >
              Clear
            </Button>
          )}
          <DialogClose asChild>
            <Button className="flex-1" data-testid="readiness-done">
              Done
            </Button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
