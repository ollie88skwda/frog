import {
  APP_NAME,
  FIRST_WEEKDAY,
  type Goal,
  type TrainingStatus,
  weekStart,
} from "@frog/core";
import {
  Check,
  GearSix,
  Lightbulb,
  PencilSimple,
  Ruler,
  Scroll,
  X,
} from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import {
  LabelList,
  Bar as RechartsBar,
  BarChart as RechartsBarChart,
  XAxis,
  YAxis,
} from "recharts";
import { StreakCard } from "@/components/streak-card";
import { Button } from "@/components/ui/button";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { ChipGroup, ChipItem } from "@/components/ui/chip";
import { HintTip } from "@/components/ui/hint-tip";
import { IconButton, IconLink } from "@/components/ui/icon-button";
import { Input, Textarea } from "@/components/ui/input";
import { LinkList } from "@/components/ui/link-list";
import { PageHeader } from "@/components/ui/page-header";
import { useUserInfo } from "@/lib/auth";
import { useChangelogHasUnseen } from "@/lib/changelog-prefs";
import {
  useAllSessions,
  useUpdateUserPrefs,
  useUserPrefs,
} from "@/lib/profile-queries";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const ACTIVITY_WEEKS = 13; // ~3 months

const monthFmt = new Intl.DateTimeFormat(undefined, { month: "short" });
const weekDayFmt = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
});

// Weekly workout-count bars — one accent series, tooltip + per-bar label.
const ACTIVITY_CONFIG = {
  value: { label: "Workouts", color: "var(--chart-1)" },
} satisfies ChartConfig;

export default function ProfileScreen() {
  const hasUnseen = useChangelogHasUnseen();
  const { name: authName, email } = useUserInfo();
  const { data: prefs } = useUserPrefs();
  const { data: sessions = [] } = useAllSessions();

  const displayName = prefs?.displayName || authName;
  const initial = (displayName[0] ?? "?").toUpperCase();

  const starts = useMemo(() => sessions.map((s) => s.startedAt), [sessions]);

  // Weekly workout counts over the last ~3 months, oldest → newest. The week
  // start rides as the unique category key (recharts positions category axes
  // off the value — the sparse "" month labels repeat, so they must be a
  // tickFormatter over it, never the dataKey itself).
  const activity = useMemo(() => {
    const thisWeek = weekStart(Date.now(), FIRST_WEEKDAY);
    const counts = new Map<number, number>();
    for (const t of starts) {
      const ws = weekStart(t, FIRST_WEEKDAY);
      counts.set(ws, (counts.get(ws) ?? 0) + 1);
    }
    const bars: { week: number; label: string; value: number }[] = [];
    let prevMonth = -1;
    for (let i = ACTIVITY_WEEKS - 1; i >= 0; i--) {
      // Re-normalize onto a true week boundary (DST-safe).
      const ws = weekStart(thisWeek - i * WEEK_MS + WEEK_MS / 2, FIRST_WEEKDAY);
      const d = new Date(ws);
      const label = d.getMonth() !== prevMonth ? monthFmt.format(d) : "";
      prevMonth = d.getMonth();
      bars.push({ week: ws, label, value: counts.get(ws) ?? 0 });
    }
    return bars;
  }, [starts]);

  const activityLabelOf = useMemo(
    () => new Map(activity.map((b) => [b.week, b.label])),
    [activity],
  );

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 pb-6">
      <PageHeader
        title="You"
        actions={
          <IconLink
            as={Link}
            to="/you?s=settings"
            title="Settings"
            data-testid="profile-settings"
          >
            <GearSix className="size-4" />
          </IconLink>
        }
      />

      <ProfileHeader
        displayName={displayName}
        email={email}
        initial={initial}
        bio={prefs?.bio ?? null}
      />

      {/* Workout count + streak. */}
      <div className="mt-4 grid grid-cols-2 gap-4">
        <div className="rounded-md flex flex-col bg-surface p-4">
          <div className="text-xs font-semibold text-soft">Workouts</div>
          <p
            className="num mt-1 text-2xl font-semibold"
            data-testid="workout-count"
          >
            {sessions.length}
          </p>
        </div>
        <StreakCard starts={starts} />
      </div>

      <LinkList
        className="mt-4"
        items={[
          {
            to: "/measures",
            label: "Body measurements",
            sub: "Weight, body fat, girths, progress photos",
            icon: <Ruler className="size-5" />,
            testId: "you-body-log",
          },
          {
            to: "/you/rules",
            label: `How ${APP_NAME} decides`,
            sub: "Every coach rule, and training tips",
            icon: <Lightbulb className="size-5" />,
          },
          {
            to: "/changelog",
            label: "Changelog",
            sub: "What changed in the app",
            icon: <Scroll className="size-5" />,
            badge: hasUnseen && (
              <span
                className="size-2 rounded-full bg-accent"
                data-testid="changelog-unseen-dot"
              />
            ),
            testId: "changelog-link",
          },
          {
            to: "/you?s=settings",
            label: "Settings",
            sub: "Units, coach, notifications, your data, account",
            icon: <GearSix className="size-5" />,
          },
        ]}
      />

      {/* 3-month weekly activity. */}
      <div className="rounded-md mt-4 bg-surface p-4">
        <h2 className="text-xs font-semibold text-soft">
          Workouts per week, last 3 months
        </h2>
        <div className="mt-2">
          <ChartContainer
            config={ACTIVITY_CONFIG}
            className="h-40 w-full"
            role="img"
            aria-label="Workouts per week"
            data-testid="activity-bars"
          >
            <RechartsBarChart
              data={activity}
              margin={{ top: 16, right: 4, left: 0, bottom: 0 }}
              accessibilityLayer
            >
              <XAxis
                dataKey="week"
                type="category"
                tickLine={false}
                axisLine={false}
                tickMargin={6}
                tickFormatter={(v) => activityLabelOf.get(Number(v)) ?? ""}
              />
              <YAxis hide width={0} />
              <ChartTooltip
                cursor={false}
                content={
                  <ChartTooltipContent
                    labelFormatter={(_, payload) =>
                      weekDayFmt.format(new Date(payload?.[0]?.payload?.week))
                    }
                  />
                }
              />
              <RechartsBar
                dataKey="value"
                fill="var(--color-value)"
                maxBarSize={40}
              >
                <LabelList
                  dataKey="value"
                  position="top"
                  formatter={(v) => (Number(v) > 0 ? String(v) : "")}
                  className="num"
                  fill="var(--color-text-secondary)"
                  fontSize={10}
                />
              </RechartsBar>
            </RechartsBarChart>
          </ChartContainer>
        </div>
      </div>

      <GoalFields
        goal={prefs?.goal ?? null}
        status={prefs?.trainingStatus ?? null}
      />
    </div>
  );
}

// F13: goal + training status unlock the dormant C17 body-rate flags and the
// builder's starting volume (R11). Both are optional; tapping the active chip
// clears it. Written through the §9.2 prefs patch.
const GOALS: { value: Goal; label: string }[] = [
  { value: "build", label: "Build" },
  { value: "cut", label: "Cut" },
  { value: "bulk", label: "Bulk" },
  { value: "maintain", label: "Maintain" },
];
const STATUSES: { value: TrainingStatus; label: string }[] = [
  { value: "new", label: "New" },
  { value: "intermediate", label: "Intermediate" },
  { value: "experienced", label: "Experienced" },
];

function GoalFields({
  goal,
  status,
}: {
  goal: Goal | null;
  status: TrainingStatus | null;
}) {
  const update = useUpdateUserPrefs();
  return (
    <div className="rounded-md mt-4 bg-surface p-4" data-testid="goal-fields">
      <p className="flex items-center gap-2 text-xs font-medium">
        Goal
        <HintTip title="Goal">
          Optional. Weight-rate notes only appear when your goal is cut or bulk.
        </HintTip>
      </p>
      <ChipGroup
        className="mt-2"
        value={goal ?? ""}
        onValueChange={(v) =>
          update.mutate({ goal: (v || null) as Goal | null })
        }
        aria-label="Goal"
      >
        {GOALS.map((g) => (
          <ChipItem
            key={g.value}
            value={g.value}
            data-testid={`goal-${g.value}`}
          >
            {g.label}
          </ChipItem>
        ))}
      </ChipGroup>
      <p className="mt-3 text-xs font-medium">Training experience</p>
      <ChipGroup
        className="mt-2"
        value={status ?? ""}
        onValueChange={(v) =>
          update.mutate({
            trainingStatus: (v || null) as TrainingStatus | null,
          })
        }
        aria-label="Training experience"
      >
        {STATUSES.map((g) => (
          <ChipItem
            key={g.value}
            value={g.value}
            data-testid={`status-${g.value}`}
          >
            {g.label}
          </ChipItem>
        ))}
      </ChipGroup>
    </div>
  );
}

// Short self-description shown under the name; capped so the header stays
// compact on a phone.
const MAX_BIO_LENGTH = 160;

function ProfileHeader({
  displayName,
  email,
  initial,
  bio,
}: {
  displayName: string;
  email: string;
  initial: string;
  bio: string | null;
}) {
  const update = useUpdateUserPrefs();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(displayName);
  const [draftBio, setDraftBio] = useState(bio ?? "");

  function save() {
    const next = draft.trim();
    const nextBio = draftBio.trim();
    update.mutate({
      displayName: next || null,
      bio: nextBio || null,
    });
    setEditing(false);
  }

  return (
    <div className="rounded-md mt-6 bg-surface p-4">
      <div className="flex items-center gap-3">
        <span className="rounded-sm flex size-12 shrink-0 items-center justify-center bg-accent text-lg font-semibold text-accent-fg">
          {initial}
        </span>
        {editing ? (
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex items-center gap-2">
              <Input
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") save();
                  if (e.key === "Escape") setEditing(false);
                }}
                className="flex-1"
                data-testid="profile-name-input"
              />
              <Button
                variant="primary"
                size="icon"
                onClick={save}
                aria-label="Save name"
                data-testid="profile-name-save"
              >
                <Check className="size-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setEditing(false)}
                aria-label="Cancel editing"
              >
                <X className="size-4" />
              </Button>
            </div>
            <Textarea
              aria-label="Bio"
              value={draftBio}
              onChange={(e) => setDraftBio(e.target.value)}
              onKeyDown={(e) => {
                // Enter inserts a newline; ⌘/Ctrl+Enter saves, Escape cancels.
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
                if (e.key === "Escape") setEditing(false);
              }}
              placeholder="Short bio — lifts, goals, noise"
              rows={2}
              maxLength={MAX_BIO_LENGTH}
              className="mt-2"
              data-testid="profile-bio-input"
            />
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex min-w-0 items-center gap-2">
              <p
                className="min-w-0 text-sm font-medium break-words"
                data-testid="profile-name"
              >
                {displayName}
              </p>
              <IconButton
                title="Edit profile"
                aria-label="Edit profile"
                onClick={() => {
                  setDraft(displayName);
                  setDraftBio(bio ?? "");
                  setEditing(true);
                }}
                className="ml-auto"
                data-testid="profile-name-edit"
              >
                <PencilSimple className="size-4" />
              </IconButton>
            </div>
            <p className="mt-1 truncate text-2xs text-soft">{email}</p>
            {bio && (
              <p
                className="mt-1 whitespace-pre-line text-xs text-soft"
                data-testid="profile-bio"
              >
                {bio}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
