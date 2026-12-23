import { Redirect } from "expo-router";

/** Old link: sharing records now lives on the Records screen. */
export default function RecordsRoute() {
  return <Redirect href="/records" />;
}
