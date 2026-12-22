import {
  buildMeasurementCard,
  inToCm,
  kgToLb,
  lbToKg,
  type Measurement,
  type MeasurementCard,
  type MeasurementPatch,
  toDisplayLength,
  unitLabel,
} from "@frog/core";
import { Camera, Plus, ShareNetwork, Trash } from "@phosphor-icons/react";
import { QueryState } from "@/components/ui/query-state";
import { Select } from "@/components/ui/select";

// Radix Select forbids an empty-string value; the "None" comparison option
// uses a sentinel mapped back to "" (no comparison) at the boundary.
const COMPARE_NONE = "__none__";

import { type ChangeEvent, Fragment, useMemo, useRef, useState } from "react";
import { InfoNote } from "@/components/data";
import { Pick } from "@/components/progress/pick";
import { ShareSheet } from "@/components/share-sheet";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { rowClass } from "@/components/ui/row";
import { formatDate } from "@/lib/format";
import { useGoBack } from "@/lib/go-back";
import {
  useClearProgressPhoto,
  useDeleteMeasurement,
  useMeasurements,
  useProgressPhotoUrl,
  useUploadProgressPhoto,
  useUpsertMeasurement,
} from "@/lib/measure-queries";
import { useUserPrefs } from "@/lib/profile-queries";
import {
  type MeasurementUnit,
  type Unit,
  useMeasurementUnit,
  useUnit,
} from "@/lib/settings";
import { useVoice } from "@/lib/voice";

// ── Metric catalog ────────────────────────────────────────────────────────
// Body weight + body fat + the 14 circumferences, in the schema's order. All
// stored canonically (weight = kg, girths = cm); displayed per the unit setting
// at 0.1 precision.
type MetricKey = keyof MeasurementPatch;
type Kind = "weight" | "pct" | "length";
type MetricDef = { key: MetricKey; label: string; kind: Kind };

const METRICS: MetricDef[] = [
  { key: "bodyweightKg", label: "Body weight", kind: "weight" },
  { key: "bodyfatPct", label: "Body fat", kind: "pct" },
  { key: "neckCm", label: "Neck", kind: "length" },
  { key: "shouldersCm", label: "Shoulders", kind: "length" },
  { key: "chestCm", label: "Chest", kind: "length" },
  { key: "waistCm", label: "Waist", kind: "length" },
  { key: "abdomenCm", label: "Abdomen", kind: "length" },
  { key: "hipsCm", label: "Hips", kind: "length" },
  { key: "bicepLCm", label: "Bicep (L)", kind: "length" },
  { key: "bicepRCm", label: "Bicep (R)", kind: "length" },
  {
    key: "forearmLCm",
    label: "Forearm (L)",
    kind: "length",
  },
  {
    key: "forearmRCm",
    label: "Forearm (R)",
    kind: "length",
  },
  { key: "thighLCm", label: "Thigh (L)", kind: "length" },
  { key: "thighRCm", label: "Thigh (R)", kind: "length" },
  { key: "calfLCm", label: "Calf (L)", kind: "length" },
  { key: "calfRCm", label: "Calf (R)", kind: "length" },
];

const METRIC_LABELS = Object.fromEntries(
  METRICS.map((m) => [m.key, m.label]),
) as Record<MetricKey, string>;

/** Weight unit and girth unit are separate settings. */
type Units = { unit: Unit; mUnit: MeasurementUnit };

const round1 = (n: number) => Math.round(n * 10) / 10;

// Does this entry carry any measurement value (i.e. is it more than a bare
// photo)? Decides the photo-delete path: keep the row vs. drop it entirely.
const hasMeasurements = (m: Measurement) =>
  METRICS.some((d) => m[d.key] != null);

function metricSuffix(kind: Kind, { unit, mUnit }: Units): string {
  if (kind === "weight") return unitLabel(unit);
  if (kind === "pct") return "%";
  return mUnit;
}

// Stored value → display number (unit-converted, 0.1 precision).
function metricValue(
  m: Measurement,
  def: MetricDef,
  { unit, mUnit }: Units,
): number | null {
  const raw = m[def.key];
  if (raw == null) return null;
  if (def.kind === "weight") return round1(unit === "kg" ? raw : kgToLb(raw));
  if (def.kind === "pct") return round1(raw);
  return toDisplayLength(raw, mUnit);
}

function metricDisplay(
  m: Measurement | undefined,
  def: MetricDef,
  units: Units,
) {
  if (!m) return "";
  const v = metricValue(m, def, units);
  return v == null ? "" : String(v);
}

// Display string → canonical stored value (kg / cm / %), or null to clear.
function metricStore(
  input: string,
  def: MetricDef,
  { unit, mUnit }: Units,
): number | null {
  const t = input.trim();
  if (t === "") return null;
  const n = Number.parseFloat(t);
  if (Number.isNaN(n)) return null;
  if (def.kind === "weight") return unit === "kg" ? n : lbToKg(n);
  if (def.kind === "length") return mUnit === "cm" ? n : inToCm(n);
  return n;
}

// ── Local dates (measuredOn is a local YYYY-MM-DD, never UTC) ───────────────
function localDate(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
const parseLocal = (on: string) => new Date(`${on}T00:00:00`).getTime();
const formatDay = (on: string) => formatDate(parseLocal(on));

export default function MeasuresScreen() {
  const { t } = useVoice();
  const { unit } = useUnit();
  const { measurementUnit: mUnit } = useMeasurementUnit();
  const units = useMemo(() => ({ unit, mUnit }), [unit, mUnit]);
  const goBack = useGoBack("/progress?s=body");
  const measurementsQ = useMeasurements();
  const measurements = measurementsQ.data ?? [];
  const upsert = useUpsertMeasurement();

  // The day being entered; null while the form is closed.
  const [day, setDay] = useState<string | null>(null);
  const [metricKey, setMetricKey] = useState<MetricKey>("bodyweightKg");
  // Keeps the last day on screen through the sheet's exit.
  const shownDay = useRef(localDate());
  if (day) shownDay.current = day;
  const formDay = day ?? shownDay.current;

  const def = METRICS.find((d) => d.key === metricKey) ?? METRICS[0];
  const photos = useMemo(
    () => measurements.filter((m) => m.photoPath),
    [measurements],
  );
  const formEntry = measurements.find((m) => m.measuredOn === formDay);
  const del = useDeleteMeasurement();
  const [confirmDay, setConfirmDay] = useState<string | null>(null);
  const ready = !measurementsQ.isPending && !measurementsQ.isLoadingError;

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 pb-6">
      <PageHeader
        title="Body measurements"
        back={{ onClick: goBack, label: "Back" }}
        actions={
          <InfoNote title="About measurements">
            <p>
              {t(
                "Body weight, body fat, and girths — one entry per day. Progress photos stay private.",
                "Body weight, body fat, and girths — one entry per day. Progress photos stay private. The frog does not look.",
              )}
            </p>
          </InfoNote>
        }
      />
      {!ready ? (
        <div className="mt-4 rounded-md bg-surface">
          <QueryState
            isLoading={measurementsQ.isPending}
            isError={measurementsQ.isLoadingError}
            error={measurementsQ.error}
            onRetry={() => void measurementsQ.refetch()}
          >
            {null}
          </QueryState>
        </div>
      ) : (
        <>
          <Trends
            measurements={measurements}
            def={def}
            units={units}
            metricKey={metricKey}
            onMetricChange={setMetricKey}
            onAdd={() => setDay(localDate())}
            onEdit={setDay}
          />
          {photos.length > 0 && <PhotoStrip photos={photos} />}
          <Dialog open={day != null} onOpenChange={(o) => !o && setDay(null)}>
            <DialogContent title="Measurements" aria-describedby={undefined}>
              <Editor
                selectedDate={formDay}
                onDateChange={setDay}
                entry={formEntry}
                units={units}
                onCommit={(key, value) =>
                  upsert.mutate({
                    measuredOn: formDay,
                    patch: { [key]: value } as MeasurementPatch,
                  })
                }
              />
              <div className="mt-4 flex gap-2">
                {formEntry && (
                  <Button
                    variant="danger"
                    onClick={() => setConfirmDay(formDay)}
                    data-testid={`measure-delete-${formDay}`}
                  >
                    Delete day
                  </Button>
                )}
                <DialogClose asChild>
                  <Button
                    variant="primary"
                    className="flex-1"
                    data-testid="measure-done"
                  >
                    Done
                  </Button>
                </DialogClose>
              </div>
            </DialogContent>
          </Dialog>
          <ConfirmDialog
            open={confirmDay != null}
            onOpenChange={(o) => !o && setConfirmDay(null)}
            title={confirmDay ? `Delete ${formatDay(confirmDay)}?` : ""}
            description="Everything measured that day goes, including its progress photo."
            confirmLabel="Delete day"
            confirmTestId={`measure-delete-confirm-${confirmDay}`}
            onConfirm={() => {
              if (formEntry) del.mutate(formEntry.id);
              setDay(null);
            }}
          />
        </>
      )}
    </div>
  );
}

// ── Entry editor ────────────────────────────────────────────────────────────
function Editor({
  selectedDate,
  onDateChange,
  entry,
  units,
  onCommit,
}: {
  selectedDate: string;
  onDateChange: (d: string) => void;
  entry: Measurement | undefined;
  units: Units;
  onCommit: (key: MetricKey, value: number | null) => void;
}) {
  const upsert = useUpsertMeasurement();
  const uploadPhoto = useUploadProgressPhoto();
  const { data: photoUrl } = useProgressPhotoUrl(entry);

  async function onPhotoPicked(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const resized = await resizePhoto(file, 1280);
    // A photo belongs to the day's entry — create it if this day is empty so
    // there's a measurement id to attach to.
    const id =
      entry?.id ??
      (await upsert.mutateAsync({ measuredOn: selectedDate, patch: {} })).id;
    uploadPhoto.mutate({ measurementId: id, file: resized });
  }

  return (
    <div>
      <p className="mb-2 text-xs text-soft">
        Fill in what you measured. Each value saves as you leave its box.
      </p>
      <div className="flex items-center gap-2">
        <label
          htmlFor="measure-date"
          className="flex h-11 min-w-11 items-center text-xs font-semibold text-soft"
        >
          Date
        </label>
        <Input
          id="measure-date"
          type="date"
          value={selectedDate}
          max={localDate()}
          onChange={(e) => e.target.value && onDateChange(e.target.value)}
          className="num h-11 w-44 md:h-11"
          data-testid="measure-date"
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">
        {METRICS.map((def, i) => (
          <Fragment key={`${selectedDate}-${def.key}`}>
            {def.kind === "length" && METRICS[i - 1]?.kind !== "length" && (
              <h2 className="col-span-2 mt-3 text-xs font-semibold text-soft">
                Girths
              </h2>
            )}
            <Field
              // Remount on date change (the Fragment key) so the field reloads that day's value.
              def={def}
              entry={entry}
              units={units}
              onCommit={onCommit}
              wide={def.kind !== "length"}
            />
          </Fragment>
        ))}
      </div>

      <div className="mt-4 flex items-center gap-2 pt-3">
        {photoUrl && (
          <img
            src={photoUrl}
            alt="Progress"
            loading="lazy"
            className="h-16 w-16 object-cover"
          />
        )}
        <label className="rounded-sm flex h-11 min-h-11 cursor-pointer items-center gap-2 bg-translucent px-3 text-xs text-soft transition-colors duration-150 hover:bg-surface-hover hover:text-ink">
          <Camera className="size-4" />
          {entry?.photoPath ? "Replace photo" : "Add progress photo"}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => void onPhotoPicked(e)}
            className="sr-only"
            data-testid="measure-photo-input"
          />
        </label>
      </div>
    </div>
  );
}

function Field({
  def,
  entry,
  units,
  onCommit,
  wide,
}: {
  def: MetricDef;
  entry: Measurement | undefined;
  units: Units;
  onCommit: (key: MetricKey, value: number | null) => void;
  wide: boolean;
}) {
  const initial = metricDisplay(entry, def, units);

  function commit(el: HTMLInputElement) {
    if (el.value.trim() === initial) return; // no change → no write
    onCommit(def.key, metricStore(el.value, def, units));
  }

  return (
    <label
      htmlFor={`measure-field-${def.key}`}
      className={wide ? "col-span-2 block" : "block"}
    >
      <span className="text-xs text-soft">{def.label}</span>
      <div className="relative mt-1">
        <Input
          id={`measure-field-${def.key}`}
          defaultValue={initial}
          inputMode="decimal"
          onBlur={(e) => commit(e.currentTarget)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          className="num h-11 pr-9 md:h-11"
          data-testid={`measure-field-${def.key}`}
        />
        <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-2xs text-soft">
          {metricSuffix(def.kind, units)}
        </span>
      </div>
    </label>
  );
}

// ── Trend graph + metric switcher + value list ──────────────────────────────
function Trends({
  measurements,
  def,
  units,
  metricKey,
  onMetricChange,
  onAdd,
  onEdit,
}: {
  measurements: Measurement[];
  def: MetricDef;
  units: Units;
  metricKey: MetricKey;
  onMetricChange: (k: MetricKey) => void;
  onAdd: () => void;
  onEdit: (d: string) => void;
}) {
  const [shown, setShown] = useState(8);

  // Entries carrying the selected metric, with its display value attached.
  const rows = useMemo(() => {
    return measurements
      .map((m) => ({ m, value: metricValue(m, def, units) }))
      .filter((r): r is { m: Measurement; value: number } => r.value != null);
  }, [measurements, def, units]);

  // Chart wants chronological; the list is newest-first (measurements already
  // arrive sorted desc).
  const series = useMemo(
    () =>
      [...rows].sort((a, b) => a.m.measuredOn.localeCompare(b.m.measuredOn)),
    [rows],
  );
  const latest = rows[0]?.value ?? null;
  const suffix = metricSuffix(def.kind, units);
  const { data: prefs } = useUserPrefs();

  const card = useMemo(() => {
    if (latest == null) return null;
    const changeSince = (days: number): string | null => {
      if (series.length < 2) return null;
      const latestEntry = series[series.length - 1];
      const cutoff = parseLocal(latestEntry.m.measuredOn) - days * 86_400_000;
      // Latest entry at or before the cutoff — the closest prior baseline.
      let baseline: number | null = null;
      for (const r of series) {
        if (parseLocal(r.m.measuredOn) > cutoff) break;
        baseline = r.value;
      }
      if (baseline == null) return null;
      const delta = round1(latestEntry.value - baseline);
      return `${delta > 0 ? "+" : ""}${delta} ${suffix}`;
    };
    return buildMeasurementCard({
      metricLabel: def.label,
      heroValue: String(latest),
      heroUnit: suffix,
      change30d: changeSince(30),
      change90d: changeSince(90),
      sparkline: series.map((r) => ({
        at: parseLocal(r.m.measuredOn),
        value: r.value,
      })),
      identity: { displayName: prefs?.displayName ?? null },
    });
  }, [latest, def, suffix, series, prefs]);

  return (
    <div className="overflow-hidden rounded-md mt-4 bg-surface">
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <Pick
            options={METRICS.map((m) => m.key)}
            value={metricKey}
            onChange={onMetricChange}
            labels={METRIC_LABELS}
            label="Measurement"
            testId="metric-select"
          />
          {card && (
            <MeasurementShareGate card={card} filename={`measure-${def.key}`} />
          )}
        </div>
        <p
          className="num mt-3 text-2xl font-semibold"
          data-testid="trend-latest"
        >
          {latest == null ? "—" : `${latest} ${suffix}`}
        </p>
        {rows[0] && (
          <p className="text-xs text-soft">{formatDay(rows[0].m.measuredOn)}</p>
        )}
        <TrendChart series={series} />
        <Button
          variant="primary"
          className="mt-4 w-full"
          onClick={onAdd}
          data-testid="measure-add"
        >
          <Plus className="size-4" /> Add measurements
        </Button>
      </div>

      {/* Dated value list, newest first */}
      {rows.length > 0 && (
        <ul className="[&>*+*]:mt-2">
          {rows.slice(0, shown).map(({ m, value }) => (
            <li key={m.measuredOn} data-testid={`measure-row-${m.measuredOn}`}>
              <button
                type="button"
                onClick={() => onEdit(m.measuredOn)}
                className={rowClass({ className: "w-full text-left" })}
              >
                <span className="truncate text-sm">
                  {formatDay(m.measuredOn)}
                </span>
                <span className="num shrink-0 text-sm text-soft">
                  {value} {suffix}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {rows.length > shown && (
        <div className="p-3">
          <Button
            variant="outline"
            className="w-full"
            onClick={() => setShown((n) => n + 30)}
          >
            Show older
          </Button>
        </div>
      )}
    </div>
  );
}

// Bodyweight/measurement sharing (report §5.2 "not a card type" / §7.2): kept,
// but never auto-offered and never in a default carousel, and gated behind a
// confirm every time — this is the most personal number in the app. Renders
// the sheet itself (ShareSheet, not ShareButton) so the confirm step sits
// between the trigger and the sheet opening.
function MeasurementShareGate({
  card,
  filename,
}: {
  card: MeasurementCard;
  filename: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [open, setOpen] = useState(false);
  // Stable object identity, not an inline literal — an unmemoized `source`
  // would give ShareSheet a new object every render (any Trends re-render: a
  // measurement query settling, a delete, a unit change), defeating its own
  // internal memoization and re-encoding a 1080×1920 PNG mid-interaction.
  const source = useMemo(() => ({ kind: "static" as const, card }), [card]);

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setConfirming(true)}
        title="Share as image"
        data-testid="measures-share-btn"
      >
        <ShareNetwork className="size-4" />
      </Button>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent title="Share this measurement?">
          <p className="text-xs text-soft">
            {card.eyebrow} turns into a shareable image — nothing is shared
            automatically, and this asks every time.
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setConfirming(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setConfirming(false);
                setOpen(true);
              }}
              data-testid="measures-share-confirm"
            >
              Continue
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {open && (
        <ShareSheet
          source={source}
          filename={filename}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

// Hand-rolled SVG line chart — no chart library (CLAUDE.md: minimal deps).
// Theme tokens for stroke/fill; tabular numerals on the date axis.
const axisFmt = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
});

function TrendChart({
  series,
}: {
  series: { m: Measurement; value: number }[];
}) {
  const { t } = useVoice();
  const W = 320;
  const H = 120;
  const padX = 10;
  const padTop = 10;
  const padBottom = 20;

  if (series.length === 0) {
    return (
      <div className="mt-2 flex h-[110px] items-center justify-center text-xs text-soft">
        {t(
          "No data yet — add your first.",
          "No data yet. The frog refuses to speculate — add your first.",
        )}
      </div>
    );
  }

  const values = series.map((s) => s.value);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const days = series.map((s) => parseLocal(s.m.measuredOn));
  const t0 = days[0];
  const span = days[days.length - 1] - t0 || 1;
  const x = (t: number) =>
    series.length === 1 ? W / 2 : padX + ((t - t0) / span) * (W - padX * 2);
  const y = (v: number) =>
    padTop + (1 - (v - min) / (max - min)) * (H - padTop - padBottom);

  const pts = series.map((s, i) => `${x(days[i])},${y(s.value)}`).join(" ");

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="mt-2 w-full"
      role="img"
      aria-label="Measurement trend"
      data-testid="trend-chart"
    >
      <line
        x1={padX}
        y1={H - padBottom}
        x2={W - padX}
        y2={H - padBottom}
        stroke="var(--color-bg-active)"
        strokeWidth="1"
      />
      {series.length > 1 && (
        <polyline
          points={pts}
          fill="none"
          stroke="var(--chart-1)"
          strokeWidth="1.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}
      {series.map((s, i) => (
        <circle
          key={s.m.id}
          cx={x(days[i])}
          cy={y(s.value)}
          r="2.5"
          fill="var(--chart-1)"
        />
      ))}
      <text
        x={padX}
        y={H - 6}
        className="num"
        fontSize="9"
        fill="var(--color-text-secondary)"
      >
        {axisFmt.format(days[0])}
      </text>
      {series.length > 1 && (
        <text
          x={W - padX}
          y={H - 6}
          textAnchor="end"
          className="num"
          fontSize="9"
          fill="var(--color-text-secondary)"
        >
          {axisFmt.format(days[days.length - 1])}
        </text>
      )}
    </svg>
  );
}

// ── Progress photos ─────────────────────────────────────────────────────────
function PhotoStrip({ photos }: { photos: Measurement[] }) {
  const [viewerId, setViewerId] = useState<string | null>(null);
  const viewing = photos.find((p) => p.id === viewerId) ?? null;

  return (
    <div className="mt-4">
      <h2 className="text-xs font-semibold text-soft">Progress photos</h2>
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
        {photos.map((m) => (
          <PhotoThumb
            key={m.id}
            measurement={m}
            onOpen={() => setViewerId(m.id)}
          />
        ))}
      </div>

      <Dialog
        open={viewing != null}
        onOpenChange={(o) => !o && setViewerId(null)}
      >
        {viewing && (
          <PhotoViewer
            measurement={viewing}
            others={photos.filter((p) => p.id !== viewing.id)}
            onClose={() => setViewerId(null)}
          />
        )}
      </Dialog>
    </div>
  );
}

function PhotoThumb({
  measurement,
  onOpen,
}: {
  measurement: Measurement;
  onOpen: () => void;
}) {
  const { data: url } = useProgressPhotoUrl(measurement);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="rounded-sm relative size-20 shrink-0 bg-surface-2"
      data-testid={`photo-thumb-${measurement.measuredOn}`}
    >
      {url && (
        <img
          src={url}
          alt={`Progress ${measurement.measuredOn}`}
          loading="lazy"
          className="size-full object-cover"
        />
      )}
      <span className="num absolute inset-x-0 bottom-0 bg-scrim px-1 py-1 text-center text-2xs text-ink">
        {formatDay(measurement.measuredOn)}
      </span>
    </button>
  );
}

function PhotoImg({
  measurement,
  className,
}: {
  measurement: Measurement;
  className?: string;
}) {
  const { data: url } = useProgressPhotoUrl(measurement);
  return url ? (
    <img
      src={url}
      alt={`Progress ${measurement.measuredOn}`}
      className={className}
    />
  ) : (
    <div className={className} />
  );
}

function PhotoViewer({
  measurement,
  others,
  onClose,
}: {
  measurement: Measurement;
  others: Measurement[];
  onClose: () => void;
}) {
  const uploadPhoto = useUploadProgressPhoto();
  const clearPhoto = useClearProgressPhoto();
  const deleteEntry = useDeleteMeasurement();
  const [compareId, setCompareId] = useState<string>("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const compare = others.find((o) => o.id === compareId) ?? null;

  // Photo-only entry → drop the whole row; otherwise keep the day's data and
  // just clear the photo (brief + Hevy: attached measurements survive).
  const keepsData = hasMeasurements(measurement);
  function onDelete() {
    if (keepsData) clearPhoto.mutate(measurement.id);
    else deleteEntry.mutate(measurement.id);
    onClose();
  }

  async function onReplace(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const resized = await resizePhoto(file, 1280);
    uploadPhoto.mutate({ measurementId: measurement.id, file: resized });
  }

  return (
    <DialogContent title={`Photo — ${formatDay(measurement.measuredOn)}`}>
      <div className="flex flex-col gap-3">
        <div className={compare ? "grid grid-cols-2 gap-2" : ""}>
          <figure>
            <PhotoImg
              measurement={measurement}
              className="max-h-[50dvh] w-full object-contain"
            />
            <figcaption className="num mt-1 text-center text-2xs text-soft">
              {formatDay(measurement.measuredOn)}
            </figcaption>
          </figure>
          {compare && (
            <figure>
              <PhotoImg
                measurement={compare}
                className="max-h-[50dvh] w-full object-contain"
              />
              <figcaption className="num mt-1 text-center text-2xs text-soft">
                {formatDay(compare.measuredOn)}
              </figcaption>
            </figure>
          )}
        </div>

        {others.length > 0 && (
          <span className="flex items-center gap-2 text-xs text-soft">
            Compare with
            <Select.Root
              value={compareId || COMPARE_NONE}
              onValueChange={(v) => setCompareId(v === COMPARE_NONE ? "" : v)}
            >
              <Select.Trigger
                className="flex-1"
                aria-label="Compare with"
                data-testid="photo-compare-select"
              />
              <Select.Content>
                <Select.Item value={COMPARE_NONE}>None</Select.Item>
                {others.map((o) => (
                  <Select.Item key={o.id} value={o.id}>
                    {formatDay(o.measuredOn)}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </span>
        )}

        <div className="flex items-center gap-2 pt-3">
          <label className="rounded-sm flex h-11 cursor-pointer items-center gap-2 bg-translucent px-3 text-xs text-soft transition-colors duration-150 hover:bg-surface-hover hover:text-ink">
            <Camera className="size-4" />
            Replace
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void onReplace(e)}
              className="sr-only"
              data-testid="photo-replace-input"
            />
          </label>
          {confirmDelete ? (
            <>
              <Button
                variant="danger"
                size="lg"
                onClick={onDelete}
                data-testid="photo-delete-confirm"
              >
                Confirm delete
              </Button>
              <Button
                variant="ghost"
                size="lg"
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </Button>
            </>
          ) : (
            <Button
              variant="danger"
              size="lg"
              className="ml-auto"
              onClick={() => setConfirmDelete(true)}
              data-testid="photo-delete"
            >
              <Trash className="size-4" />
              Delete
            </Button>
          )}
        </div>
        <p className="text-2xs text-soft">
          {keepsData
            ? "Deleting removes only the photo — this day's measurements are kept."
            : "This entry is photo-only, so deleting removes the whole entry."}
        </p>
      </div>
    </DialogContent>
  );
}

// Downscale to fit maxDim and re-encode as JPEG — keeps uploads small without a
// dependency (mirrors components/machines.tsx).
async function resizePhoto(file: File, maxDim: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.type === "image/jpeg") return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return await new Promise<Blob>((resolve) =>
    canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", 0.85),
  );
}
