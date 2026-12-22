import { useSearchParams } from "react-router";
import { MachinesSection } from "@/components/machines";
import { MetricsSection } from "@/components/metrics-section";
import { PageHeader } from "@/components/ui/page-header";
import { QueryState } from "@/components/ui/query-state";
import { useMachines, useMetrics } from "@/lib/queries";

/** Plan > Exercises sub-pages: `/plan?s=library&v=machines|metrics`. */
export default function LibraryExtrasScreen() {
  const [params] = useSearchParams();
  const view = params.get("v") === "metrics" ? "metrics" : "machines";
  const machines = useMachines();
  const metrics = useMetrics();
  const q = view === "machines" ? machines : metrics;
  return (
    <div className="px-4 pt-6">
      <PageHeader
        title={view === "machines" ? "My machines" : "Custom metrics"}
        back={{ to: "/plan?s=library", label: "Back to Exercises" }}
        className="mb-4"
      />
      <QueryState
        isLoading={q.isPending}
        isError={q.isLoadingError}
        error={q.error}
        onRetry={() => void q.refetch()}
      >
        {view === "machines" ? (
          <MachinesSection machines={machines.data ?? []} />
        ) : (
          <MetricsSection metrics={metrics.data ?? []} />
        )}
      </QueryState>
    </div>
  );
}
