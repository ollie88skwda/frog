import {
  type Exercise,
  jointActionLabel,
  type Machine,
  ratingsForExercise,
  type Tier,
} from "@frog/core";
import { Barbell, Star } from "@phosphor-icons/react";
import { type ReactNode, useState } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";

// Exercise quality is encoded by the brightness of the name text: the better
// the exercise (for that muscle), the brighter/lighter the text. No letters on
// the reading path — see TierLegend for the key. (S = best … C = worst.)
const TIER_NAME_CLASS: Record<Tier, string> = {
  S: "text-ink",
  A: "text-ink-2",
  B: "text-soft",
  C: "text-faint",
};

// Untiered (no rating for this muscle — 862 of 882 seed rows, and every
// hand-added custom exercise) must never read as tier S ("Best"): it means
// "unrated", not "top-rated". `text-faint` alone isn't enough — it's byte-
// identical to tier C ("Weak"), so an unrated exercise read as *rated poorly*
// rather than *not rated at all*. Italic is the distinguishing signal: same
// faint brightness (still ranks visually below C, never above), but a
// slant no real tier ever carries, so "unrated" and "Weak" don't collide.
// No literal label — the module's own no-letters-on-the-reading-path rule
// would put a word on ~862 of 882 rows.
const UNTIERED_NAME_CLASS = "text-faint italic";

export function tierNameClass(tier: Tier | null | undefined): string {
  return tier ? TIER_NAME_CLASS[tier] : UNTIERED_NAME_CLASS;
}

// Key explaining the name-brightness scale. Brighter = better exercise.
// Interactive (library): each chip sets/clears a quality filter — the tier
// colors/typography are the legend's encoding, a chip surface marks it as
// pressable, and the active chip is outlined. Plain spans when `onSelect` is
// absent, so other surfaces keep a static key.
const TIER_LEGEND_ITEMS = [
  { value: "S", label: "Best", className: "text-ink" },
  { value: "A", label: "Great", className: "text-ink-2" },
  { value: "B", label: "Good", className: "text-soft" },
  { value: "C", label: "Weak", className: "text-faint" },
  { value: "unrated", label: "Unrated", className: "text-faint italic" },
] as const satisfies readonly {
  value: Tier | "unrated";
  label: string;
  className: string;
}[];

/** What a legend chip stands for: a real tier, or the untiered bucket. */
export type TierLegendValue = Tier | "unrated";

export function TierLegend({
  className,
  active,
  onSelect,
  label = "Exercise quality:",
}: {
  className?: string;
  /** Replaces the text label (e.g. an info icon). */
  label?: ReactNode;
  /** Currently applied quality filter ("" = none). */
  active?: TierLegendValue | "";
  /** When provided, chips are buttons that report their value on click. */
  onSelect?: (value: TierLegendValue) => void;
}) {
  const chips = TIER_LEGEND_ITEMS.map((item) =>
    onSelect ? (
      <button
        key={item.value}
        type="button"
        onClick={() => onSelect(item.value)}
        aria-pressed={active === item.value}
        data-testid={`tier-filter-${item.value}`}
        className={cn(
          "flex h-11 min-w-11 items-center justify-center px-2 font-semibold transition-colors duration-100",
          item.className,
          active === item.value ? "bg-accent-soft" : "bg-surface",
        )}
      >
        {item.label}
      </button>
    ) : (
      <span key={item.value} className={cn("font-semibold", item.className)}>
        {item.label}
      </span>
    ),
  );
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs",
        className,
      )}
    >
      {typeof label === "string" ? (
        <span className="text-faint">{label}</span>
      ) : (
        label
      )}
      {chips}
    </div>
  );
}

// S/A/B/C tier glyph — 16px square, tier encoded by fill strength so it
// stays legible without relying on color alone. Editor/ranking UI only.
export function TierBadge({
  tier,
  className,
}: {
  tier: Tier | null;
  className?: string;
}) {
  if (!tier) return null;
  return (
    <span
      className={cn(
        "num inline-flex size-4 shrink-0 rounded-xs items-center justify-center text-2xs font-semibold leading-none",
        tier === "S" && "bg-accent text-accent-fg",
        tier === "A" && "bg-accent-soft text-ink",
        tier === "B" && "bg-translucent text-soft",
        tier === "C" && "text-faint",
        className,
      )}
      title={`${tier} tier`}
    >
      {tier}
    </span>
  );
}

// Reference diagram thumbnail (seed exercises only — docs/DECISIONS.md).
// Fixed white backing since source diagrams are transparent/white-background
// line art and must stay legible on the dark theme. "sm" (24px) for dense
// logging-path lists (session picker, block header); "lg" (64px) for the
// library ribbon, where the image is the primary visual anchor.
//
// Custom exercises never have a reference diagram, so a bare `null` here read
// as broken/missing rather than "no photo yet" — swap in a neutral dumbbell
// glyph instead. Deliberately monochrome (no per-muscle hue): the app has a
// single accent color (docs/brand/archive/frog-brand-identity.html), so this reuses
// the same faint/surface-2 treatment as an untiered exercise name rather than
// inventing a color-coded palette.
export function ExerciseThumb({
  imageUrl,
  name,
  size = "sm",
  className,
}: {
  imageUrl: string | null | undefined;
  name: string;
  size?: "sm" | "lg";
  className?: string;
}) {
  // A dead image URL (third-party host 404) shows the same glyph as "no photo".
  const [failed, setFailed] = useState<string | null>(null);
  const shown = imageUrl && failed !== imageUrl ? imageUrl : null;
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center",
        shown ? "bg-white" : "bg-surface-2",
        size === "sm" ? "size-6" : "size-16",
        className,
      )}
    >
      {shown ? (
        <img
          src={shown}
          alt={name}
          loading="lazy"
          onError={() => setFailed(shown)}
          className="size-full object-contain"
        />
      ) : (
        <Barbell
          className={cn("text-faint", size === "sm" ? "size-3.5" : "size-6")}
          aria-hidden
        />
      )}
    </span>
  );
}

// Per-exercise joint-action tiers (docs/DECISIONS.md ACTION_RATINGS): "S Knee
// extension", "S Hip extension" — the tier is looked up for THIS exercise's
// own target muscles, not a generic per-muscle list.
export function JointActionRatings({
  exercise,
  className,
}: {
  exercise: {
    jointActions: string[] | null;
    muscleTargets: { muscle: string; tier: Tier | null }[] | null;
  };
  className?: string;
}) {
  const ratings = ratingsForExercise(exercise);
  if (ratings.length === 0) return null;
  return (
    <span
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1",
        className,
      )}
    >
      {ratings.map((r) => (
        <span key={r.jointAction} className="shrink-0 text-2xs text-soft">
          {jointActionLabel(r.jointAction)}
        </span>
      ))}
    </span>
  );
}

// Favorite toggle — plain icon button rather than a menu: it's the only
// per-exercise quick action today, and a one-item dropdown/menu primitive
// isn't worth the extra dependency weight (bundle budget, docs/DECISIONS.md).
export function FavoriteButton({
  favorite,
  onToggle,
  name,
  disabled,
  className,
}: {
  favorite: boolean;
  onToggle: () => void;
  name: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <IconButton
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      disabled={disabled}
      title={
        disabled
          ? `${name} is still saving`
          : favorite
            ? `Unfavorite ${name}`
            : `Favorite ${name}`
      }
      aria-pressed={favorite}
      active={favorite}
      className={className}
    >
      <Star className="size-4" weight={favorite ? "fill" : "regular"} />
    </IconButton>
  );
}

// The exercise "ribbon": big reference diagram anchors the row, the name
// carries the most weight, joint-action tiers sit right under it, and the
// machine (if any) is the smallest/faintest metadata. Shared by the Library
// list and the session exercise picker so both read the same way.
export function ExerciseRibbon({
  exercise,
  tier,
  machine,
  className,
}: {
  exercise: Exercise;
  tier?: Tier | null;
  machine?: Machine | null;
  className?: string;
}) {
  return (
    <div className={cn("flex w-full items-start gap-3", className)}>
      <ExerciseThumb
        imageUrl={exercise.imageUrl}
        name={exercise.name}
        size="lg"
      />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              "line-clamp-2 text-sm font-semibold",
              tierNameClass(tier),
            )}
          >
            {exercise.name}
          </span>
        </div>
        <JointActionRatings exercise={exercise} className="mt-2" />
        {machine && (
          <div className="mt-2 flex min-w-0 items-center gap-1 text-2xs text-faint">
            <Barbell className="size-3 shrink-0" />
            <span className="line-clamp-2 min-w-0">
              {machine.brand ? `${machine.brand} · ` : ""}
              {machine.name}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export function JointActionChips({
  actions,
  className,
}: {
  actions: string[] | null;
  className?: string;
}) {
  if (!actions?.length) return null;
  return (
    <span className={cn("flex min-w-0 items-center gap-1", className)}>
      {actions.map((a) => (
        <span
          key={a}
          className="rounded-xs truncate bg-translucent px-1 text-2xs text-faint"
        >
          {jointActionLabel(a)}
        </span>
      ))}
    </span>
  );
}
