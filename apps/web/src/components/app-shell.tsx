import { APP_NAME } from "@frog/core";
import {
  Barbell,
  CaretRight,
  ChartLineUp,
  ClipboardText,
  ClockCounterClockwise,
  Moon,
  Play,
  Sun,
  User,
} from "@phosphor-icons/react";
import {
  lazy,
  type RefObject,
  Suspense,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { Link, Outlet, useLocation, useNavigationType } from "react-router";
import { FrogMark } from "@/components/frog-mark";
import { IconButton } from "@/components/ui/icon-button";
import { useChangelogHasUnseen } from "@/lib/changelog-prefs";
import { m, SLIDE, useReducedMotion, useRouteFade } from "@/lib/motion";
import { isNative } from "@/lib/native";
import { TABS, type TabPath, tabFor } from "@/lib/nav";
import { useActiveSession } from "@/lib/queries";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

// Lazy: cmdk + the palette stay out of the eager chunk (220 kB gz gate); the
// chunk loads in the background right after mount, so first ⌘K is instant.
const CommandPalette = lazy(() =>
  import("./command-palette").then((m) => ({ default: m.CommandPalette })),
);
// iOS lock-screen widget / Live Activity sync (docs/ios-widget.md). Native
// only, so the web never loads its chunk.
const WidgetSync = lazy(() => import("./widget-sync"));

const ICONS: Record<TabPath, typeof Barbell> = {
  "/": Barbell,
  "/plan": ClipboardText,
  "/history": ClockCounterClockwise,
  "/progress": ChartLineUp,
  "/you": User,
};

export function AppShell() {
  const { theme, toggle } = useTheme();
  const { data: active } = useActiveSession();
  const { pathname, key } = useLocation();
  const navType = useNavigationType();
  const mainRef = useRef<HTMLElement>(null);
  useRouteFade(mainRef, pathname);
  usePageScroll(mainRef, pathname, key, navType);
  // Changelog lives inside Profile → Settings, so its unseen-entry dot
  // surfaces on the Profile nav item instead.
  const hasUnseenChangelog = useChangelogHasUnseen();

  const inSession = pathname.startsWith("/session/");
  // The live workout stays one tap away on every page. Today already leads
  // with Resume, so the bar skips it.
  const showResume = active != null && !inSession && pathname !== "/";
  const current = tabFor(pathname);
  const nav = useMemo(
    () =>
      TABS.map((item) => ({
        ...item,
        icon: ICONS[item.to],
        // Changelog lives under You, so its unseen dot surfaces there.
        badge: item.to === "/you" && hasUnseenChangelog,
        active: item.to === current,
      })),
    [current, hasUnseenChangelog],
  );

  return (
    <div className="flex h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:bg-action focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-on-action"
      >
        Skip to content
      </a>
      <aside className="flex w-56 shrink-0 flex-col bg-sidebar max-md:hidden">
        <div className="flex h-12 items-center justify-between px-3">
          <span className="flex min-w-0 items-center gap-2">
            {/* Frog mark — quiet chrome, never the expressive mascot. */}
            <FrogMark className="size-5" />
            <span className="truncate text-sm font-medium">{APP_NAME}</span>
          </span>
          <IconButton
            onClick={toggle}
            title="Toggle theme"
            aria-label="Toggle theme"
          >
            {theme === "night" ? (
              <Sun className="size-4" />
            ) : (
              <Moon className="size-4" />
            )}
          </IconButton>
        </div>

        <nav aria-label="Main" className="flex flex-col gap-1 px-2 pt-2">
          {nav.map(({ to, label, icon: Icon, active: isActive, badge }) => (
            <Link
              key={to}
              to={to}
              title={label}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "relative flex h-9 items-center gap-2 rounded-sm px-2 text-sm transition-colors duration-150 ease-(--ease-out-quad)",
                isActive
                  ? "text-ink"
                  : "text-soft hover:bg-surface-hover hover:text-ink",
              )}
            >
              {isActive && (
                <NavPill
                  id="side-pill"
                  className="rounded-sm bg-surface-active"
                />
              )}
              <span className="relative z-[1] shrink-0">
                <Icon className="size-4" />
                {badge && (
                  <span className="absolute top-0 right-0 size-1.5 bg-accent" />
                )}
              </span>
              <span className="relative z-[1] min-w-0 flex-1 truncate">
                {label}
              </span>
            </Link>
          ))}
        </nav>

        {showResume && (
          <Link
            to={`/session/${active.id}`}
            className="mx-2 mt-4 flex items-center gap-2 rounded-sm bg-accent p-3 text-sm font-semibold text-on-accent transition-colors duration-150 hover:bg-accent-hover"
          >
            <Play className="size-4 shrink-0" weight="fill" />
            <span className="min-w-0 flex-1 truncate">Resume workout</span>
          </Link>
        )}

        <div className="mt-auto flex items-center gap-2 px-4 py-3 text-2xs text-faint">
          <kbd className="keycap">⌘K</kbd>
          <span>for commands</span>
        </div>
      </aside>

      <main
        ref={mainRef}
        id="main"
        tabIndex={-1}
        className={cn(
          // Opaque, so a route transition's page snapshot is never see-through
          // (styles/page-transitions.css names it only while one runs).
          "min-w-0 flex-1 bg-bg outline-none",
          inSession ? "overflow-hidden" : "overflow-y-auto",
          // Clearance for the tab bar; the workout hides the bar, so
          // its entry panel sits flush with the bottom edge instead.
          // Clears the docked bar exactly (60px, plus 52px while a workout is
          // live); each page's own pb-6 leaves the standard 24px above it.
          !inSession &&
            (showResume
              ? "max-md:pb-[calc(7rem+env(safe-area-inset-bottom))]"
              : "max-md:pb-[calc(3.75rem+env(safe-area-inset-bottom))]"),
        )}
      >
        <Outlet />
      </main>

      {/* Phone tab bar: docked, full width, every tab labelled. A live workout
          is a row joined to its top edge, so it never covers the page. */}
      <div
        data-vt="tab-bar"
        className={cn(
          "fixed inset-x-0 bottom-0 z-40 bg-raised pb-[env(safe-area-inset-bottom)] shadow-(--shadow-lg) md:hidden",
          inSession && "hidden",
        )}
      >
        {showResume && (
          <Link
            to={`/session/${active.id}`}
            data-testid="resume-pill"
            className="flex h-13 items-center gap-3 bg-accent px-4 text-sm font-semibold text-on-accent"
          >
            <Play className="size-4 shrink-0" weight="fill" />
            <span className="shrink-0">Resume workout</span>
            <span className="min-w-0 flex-1 truncate text-right text-xs font-normal">
              {active.title}
            </span>
            <CaretRight className="size-4 shrink-0" />
          </Link>
        )}
        <nav aria-label="Main" className="mx-auto flex h-15 max-w-lg px-1">
          {nav.map(({ to, label, icon: Icon, active: isActive, badge }) => (
            <Link
              key={to}
              to={to}
              title={label}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-2xs font-medium press duration-150",
                isActive ? "text-accent-ink" : "text-soft active:text-ink",
              )}
            >
              <span className="relative flex h-7 w-12 items-center justify-center">
                {isActive && (
                  <NavPill
                    id="tab-pill"
                    className="rounded-sm bg-accent-soft"
                  />
                )}
                <Icon className="relative z-[1] size-5" />
                {badge && (
                  <span className="absolute top-1 right-3 z-[1] size-1.5 bg-accent" />
                )}
              </span>
              <span className="leading-none whitespace-nowrap">{label}</span>
            </Link>
          ))}
        </nav>
      </div>

      <Suspense fallback={null}>
        <CommandPalette />
        {isNative() && <WidgetSync activeId={active?.id ?? null} />}
      </Suspense>
    </div>
  );
}

/**
 * One scroller (`<main>`) serves every page, so without this a new page opened
 * at the old page's scroll offset. A new page (push, tab) starts at the top; a
 * history back/forward returns to where that entry was left, like a native
 * stack. Runs in a layout effect, before the page transition captures the new
 * page, so the slide never jumps mid-flight. Query-only changes (?s=
 * segments) keep their offset.
 */
function usePageScroll(
  ref: RefObject<HTMLElement | null>,
  pathname: string,
  key: string,
  navType: string,
) {
  const saved = useRef(new Map<string, number>());
  const prevPath = useRef(pathname);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => saved.current.set(key, el.scrollTop);
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [ref, key]);
  useLayoutEffect(() => {
    if (prevPath.current === pathname) return;
    prevPath.current = pathname;
    const el = ref.current;
    if (!el) return;
    el.scrollTop = navType === "POP" ? (saved.current.get(key) ?? 0) : 0;
  }, [ref, pathname, key, navType]);
}

/**
 * The active-tab fill. One shared `layoutId` per nav, so switching tabs slides
 * the fill to the new tab instead of blinking it across. A layout move is not
 * covered by MotionConfig's reducedMotion, so reduced motion jumps it here.
 * The tab's icon and label sit at z-[1] so the travelling fill passes under
 * the neighbouring tabs instead of painting over them mid-slide.
 */
function NavPill({ id, className }: { id: string; className: string }) {
  const reduced = useReducedMotion();
  return (
    <m.span
      layoutId={id}
      aria-hidden
      className={cn("absolute inset-0", className)}
      transition={reduced ? { duration: 0 } : SLIDE}
    />
  );
}
