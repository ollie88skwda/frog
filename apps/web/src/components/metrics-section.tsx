import type { Metric, NewMetricInput } from "@frog/core";
import { X } from "@phosphor-icons/react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/row";
import { Select } from "@/components/ui/select";
import { useCreateMetric, useDeleteMetric } from "@/lib/queries";

const METRIC_TYPES: NewMetricInput["type"][] = [
  "number",
  "scale",
  "text",
  "checkbox",
];

const METRIC_TYPE_LABELS: Record<(typeof METRIC_TYPES)[number], string> = {
  number: "Number",
  scale: "Scale",
  text: "Text",
  checkbox: "Yes or no",
};

/** Custom per-set metrics: create, list, delete. Turned on per exercise from
 * an exercise's options in the Library. */
export function MetricsSection({ metrics }: { metrics: Metric[] }) {
  const create = useCreateMetric();
  const deleteMetric = useDeleteMetric();
  const [name, setName] = useState("");
  const [deleting, setDeleting] = useState<Metric | null>(null);
  const [type, setType] = useState<NewMetricInput["type"]>("number");

  const custom = metrics.filter((m) => m.ownerId !== null);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    create.mutate({ name: trimmed, type, scope: "set" });
    setName("");
  }

  return (
    <div>
      <p className="text-sm text-soft">
        Track something extra on each set, like tempo or seat height. Turn it on
        for an exercise from that exercise's options.
      </p>

      <form
        onSubmit={onSubmit}
        className="mt-4 flex flex-col gap-2 rounded-md bg-surface p-3"
      >
        <Input
          placeholder="Name, for example Tempo"
          aria-label="Metric name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          data-testid="metric-name-input"
        />
        <Select.Root
          value={type}
          onValueChange={(v) => setType(v as NewMetricInput["type"])}
        >
          <Select.Trigger
            className="w-full"
            aria-label="Kind of value"
            data-testid="metric-type-select"
          />
          <Select.Content>
            {METRIC_TYPES.map((t) => (
              <Select.Item key={t} value={t}>
                {METRIC_TYPE_LABELS[t]}
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Root>
        <Button
          type="submit"
          variant="primary"
          disabled={name.trim().length === 0}
          data-testid="add-metric-btn"
        >
          Add metric
        </Button>
      </form>

      {custom.length > 0 && (
        <ul className="mt-4 overflow-hidden rounded-md bg-surface">
          {custom.map((m) => (
            <li key={m.id} data-testid={`metric-row-${m.name}`}>
              <Row interactive={false} className="text-sm">
                <span>{m.name}</span>
                <span className="flex items-center gap-2">
                  <span className="num text-2xs text-faint">
                    {m.type} · {m.exerciseIds?.length ?? 0} exercise
                    {m.exerciseIds?.length === 1 ? "" : "s"}
                  </span>
                  <IconButton
                    danger
                    title="Delete metric"
                    aria-label="Delete metric"
                    onClick={() => setDeleting(m)}
                    data-testid={`delete-metric-${m.name}`}
                  >
                    <X className="size-4" />
                  </IconButton>
                </span>
              </Row>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "metric"}?`}
        description="It stops showing on new sets. Values you already logged are kept."
        confirmLabel="Delete"
        onConfirm={() => deleting && deleteMetric.mutate(deleting.id)}
      />
    </div>
  );
}
