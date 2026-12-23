import { RecordsShare } from "../../features/share/RecordsShare";
import { Page } from "../../ui";

export default function RecordsRoute() {
  return <Page fallback="/you" title="Records" testID="screen-records"><RecordsShare /></Page>;
}
