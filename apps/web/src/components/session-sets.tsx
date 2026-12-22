import {
  type ExerciseType,
  e1rmOfSet,
  groupSetsBySetNo,
  type LoggedSet,
  supportsEffort,
  TYPE_FIELDS,
  toDisplayDistance,
  toDisplayWeight,
  unitLabel,
  weightLabel,
} from "@frog/core";
import { Trash } from "@phosphor-icons/react";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { SideTag } from "@/components/ui/side-tag";
import { formatMMSS } from "@/lib/format";
import { effortReadout } from "@/lib/rir";
import {
  type DistanceUnit,
  draftOf,
  type SetDraft,
  type SetErrors,
  type Unit,
} from "@/lib/set-edit";

type Units = { unit: Unit; distanceUnit: DistanceUnit };

/** What was done, in one phrase: "100 lbs × 5", "1:30", "2.5 km in 12:00". */
function performance(
  s: LoggedSet,
  type: ExerciseType,
  { unit, distanceUnit }: Units,
): string {
  const f = TYPE_FIELDS[type];
  const sign =
    type === "weighted_bodyweight"
      ? "+"
      : type === "assisted_bodyweight"
        ? "-"
        : "";
  const parts: string[] = [];
  if (f.weight && s.weightKg != null)
    parts.push(
      `${sign}${toDisplayWeight(s.weightKg, unit)} ${unitLabel(unit)}`,
    );
  if (f.reps && s.reps != null)
    parts.push(
      parts.length ? `${s.reps}` : `${s.reps} ${s.reps === 1 ? "rep" : "reps"}`,
    );
  if (f.distance && s.distanceM != null)
    parts.push(
      `${toDisplayDistance(s.distanceM, distanceUnit)} ${distanceUnit}`,
    );
  if (f.duration && s.durationSec != null)
    parts.push(formatMMSS(s.durationSec));
  return parts.join(" × ") || "—";
}

function SetNumber({ group, index }: { group: LoggedSet[]; index: number }) {
  const warmup = group[0].setType === "warmup";
  return (
    <span
      className="num w-6 shrink-0 text-xs text-soft"
      title={warmup ? "Warm-up" : undefined}
    >
      {warmup ? "W" : index}
    </span>
  );
}

/** Physical sets in order; working sets are numbered 1..n, warm-ups say W. */
function numbered(sets: LoggedSet[]) {
  let n = 0;
  return groupSetsBySetNo(sets).map((group) => ({
    group,
    index: group[0].setType === "warmup" ? 0 : ++n,
  }));
}

export function SessionSets({
  sets,
  type,
  ...units
}: { sets: LoggedSet[]; type: ExerciseType } & Units) {
  return (
    <ul className="pb-2">
      {numbered(sets).map(({ group, index }) => (
        <li key={group[0].id} className="flex gap-2 px-4 py-2">
          <SetNumber group={group} index={index} />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            {group.map((s) => {
              const est =
                type === "weight_reps" && s.setType !== "warmup"
                  ? e1rmOfSet(s).value
                  : null;
              const effort = effortReadout(s);
              return (
                <div
                  key={s.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-3"
                >
                  <span className="num text-sm font-medium">
                    {s.side && <SideTag side={s.side} className="mr-2" />}
                    {performance(s, type, units)}
                    {effort && (
                      <span className="ml-2 text-xs font-normal text-soft">
                        {effort.replace(/^@/, "RIR ")}
                      </span>
                    )}
                  </span>
                  {est != null && (
                    <span className="num text-xs text-soft">
                      Est. max {toDisplayWeight(est, units.unit)}
                    </span>
                  )}
                  {s.note && (
                    <span className="w-full text-xs break-words text-soft">
                      {s.note}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function SessionSetsEditor({
  sets,
  type,
  drafts,
  errors,
  onChange,
  onDelete,
  ...units
}: {
  sets: LoggedSet[];
  type: ExerciseType;
  drafts: Record<string, SetDraft>;
  errors: SetErrors;
  onChange: (id: string, patch: Partial<SetDraft>) => void;
  onDelete: (ids: string[]) => void;
} & Units) {
  const f = TYPE_FIELDS[type];
  const fields: { key: keyof SetDraft; label: string; decimal?: boolean }[] = [
    ...(f.weight
      ? [
          {
            key: "weight" as const,
            label: weightLabel(type, unitLabel(units.unit)),
            decimal: true,
          },
        ]
      : []),
    ...(f.reps ? [{ key: "reps" as const, label: "reps" }] : []),
    ...(f.distance
      ? [{ key: "distance" as const, label: units.distanceUnit, decimal: true }]
      : []),
    ...(f.duration ? [{ key: "duration" as const, label: "min:sec" }] : []),
    ...(supportsEffort(type) ? [{ key: "rir" as const, label: "RIR" }] : []),
  ];
  return (
    <div className="pb-3">
      <div className="flex items-center gap-2 px-4 py-1 text-2xs font-medium text-soft">
        <span className="w-6 shrink-0" />
        {fields.map((x) => (
          <span key={x.key} className="min-w-0 flex-1">
            {x.label}
          </span>
        ))}
        <span className="w-11 shrink-0 md:w-8" />
      </div>
      <ul>
        {numbered(sets).map(({ group, index }) => {
          const name = index ? `set ${index}` : "warm-up set";
          return (
            <li key={group[0].id} className="flex items-start gap-2 px-4 py-1">
              <span className="flex h-11 items-center md:h-8">
                <SetNumber group={group} index={index} />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                {group.map((s) => {
                  const d = drafts[s.id] ?? draftOf(s, units);
                  const error = errors[s.id];
                  return (
                    <div key={s.id}>
                      {s.side && (
                        <p className="mb-1 text-2xs text-soft">
                          {s.side === "left" ? "Left" : "Right"}
                        </p>
                      )}
                      <div className="flex gap-2">
                        {fields.map((x) => (
                          <Input
                            key={x.key}
                            className="num flex-1 px-2"
                            inputMode={
                              x.key === "rir" || x.key === "duration"
                                ? "text"
                                : x.decimal
                                  ? "decimal"
                                  : "numeric"
                            }
                            value={d[x.key]}
                            onChange={(e) =>
                              onChange(s.id, { [x.key]: e.target.value })
                            }
                            aria-label={`${x.label}, ${name}${s.side ? `, ${s.side}` : ""}`}
                            aria-invalid={error != null || undefined}
                            data-testid={`edit-${x.key}-${s.id}`}
                          />
                        ))}
                      </div>
                      {error && (
                        <p role="alert" className="mt-1 text-xs text-neg">
                          {error}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
              <IconButton
                danger
                title={`Delete ${name}`}
                onClick={() => onDelete(group.map((s) => s.id))}
                data-testid={`edit-delete-${group[0].id}`}
              >
                <Trash className="size-4" />
              </IconButton>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
