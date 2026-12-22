import { Suspense } from "react";
import { useSearchParams } from "react-router";
import { SegmentBar, useSegment } from "@/components/segments";
import { PageHeader } from "@/components/ui/page-header";
import { lazyRoute } from "@/lib/lazy-route";
import { FadeSwap } from "@/lib/motion";

// Plan: what you train. Opens on your routines (the active program is their
// first group), then the exercise library, then programs to pick from
// (docs/DECISIONS.md 2026-12-22). Segment values are deep-linked: never rename.
const RoutinesScreen = lazyRoute(() => import("@/screens/routines"));
const ProgramsScreen = lazyRoute(() => import("@/screens/programs"));
const LibraryExtras = lazyRoute(() => import("@/screens/library-extras"));
const LibraryScreen = lazyRoute(() => import("@/screens/library"));

const SEGMENTS = ["routines", "library", "program"] as const;

export default function PlanScreen() {
  const [segment, setSegment] = useSegment(SEGMENTS, "routines");
  const [params] = useSearchParams();
  const view = params.get("v");
  if (segment === "library" && (view === "machines" || view === "metrics")) {
    return (
      <div className="mx-auto max-w-2xl pb-6">
        <Suspense fallback={null}>
          <LibraryExtras />
        </Suspense>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-2xl pb-6">
      <PageHeader title="Plan" className="px-4 pt-6" />
      <SegmentBar
        value={segment}
        onChange={(v) => setSegment(v as (typeof SEGMENTS)[number])}
        options={[
          { value: "routines", label: "Routines" },
          { value: "library", label: "Exercises" },
          { value: "program", label: "Programs" },
        ]}
      />
      <Suspense fallback={null}>
        <FadeSwap swapKey={segment}>
          {segment === "program" && <ProgramsScreen />}
          {segment === "routines" && <RoutinesScreen />}
          {segment === "library" && <LibraryScreen />}
        </FadeSwap>
      </Suspense>
    </div>
  );
}
