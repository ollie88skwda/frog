import { RecordsShare } from "../../features/share/RecordsShare";
import { SubPage } from "../../features/settings/ui";

export default function RecordsRoute() {
  return <SubPage title="Records" testID="screen-records"><RecordsShare /></SubPage>;
}
