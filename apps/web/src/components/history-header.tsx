import { useNavigate } from "react-router";
import { ScopeChips } from "@/components/data";
import { ImportWorkoutsLink } from "@/components/import-workouts-link";
import { PageHeader } from "@/components/ui/page-header";

/** History's one header: the list and the calendar are two views of the same
 *  workouts, each on its own long-standing route. */
export function HistoryHeader({ view }: { view: "list" | "calendar" }) {
  const navigate = useNavigate();
  return (
    <>
      <PageHeader title="History" actions={<ImportWorkoutsLink compact />} />
      <ScopeChips
        className="mt-3"
        value={view}
        onChange={(v) =>
          navigate(v === "calendar" ? "/calendar" : "/history", {
            replace: true,
          })
        }
        options={[
          { value: "list", label: "List" },
          { value: "calendar", label: "Calendar" },
        ]}
      />
    </>
  );
}
