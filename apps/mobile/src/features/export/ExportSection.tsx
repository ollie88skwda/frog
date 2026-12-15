"use no memo";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { useCall } from "../../engine";
import { Text } from "../../ui";
import { Section, LinkButton } from "../settings/ui";
import { errMsg } from "../plan/parts";
import { measurementsCsv, setsCsv } from "./csv";

const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
type Kind = "json" | "sets" | "measurements";

/** Writes the file into the cache dir and opens the iOS share sheet (Save to Files, AirDrop, ...). */
export async function shareText(name: string, mime: string, uti: string, body: string) {
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  f.create();
  await f.write(body);
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this device.");
  await Sharing.shareAsync(f.uri, { mimeType: mime, UTI: uti, dialogTitle: name });
}

export function ExportSection() {
  const call = useCall();
  const [busy, setBusy] = useState<Kind | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function run(kind: Kind) {
    setBusy(kind); setError(null);
    try {
      const bundle = call("export.all", {});
      const s = stamp();
      if (kind === "json") await shareText(`frog-export-${s}.json`, "application/json", "public.json", JSON.stringify(bundle, null, 2));
      else if (kind === "sets") await shareText(`frog-sets-${s}.csv`, "text/csv", "public.comma-separated-values-text", setsCsv(bundle));
      else await shareText(`frog-measurements-${s}.csv`, "text/csv", "public.comma-separated-values-text", measurementsCsv(bundle.measurements ?? []));
    } catch (e) {
      if (!/cancel|dismiss/i.test(String((e as Error)?.message))) setError(errMsg(e));
    } finally { setBusy(null); }
  }
  return (
    <Section title="Export" hint="Everything stays yours. Weights are exported in kg, distances in meters, measurements in cm." testID="settings-export">
      <LinkButton testID="export-json" label={busy === "json" ? "Preparing…" : "Export everything (JSON)"} onPress={() => void run("json")} />
      <LinkButton testID="export-sets-csv" label={busy === "sets" ? "Preparing…" : "Export sets (CSV)"} onPress={() => void run("sets")} />
      <LinkButton testID="export-measurements-csv" label={busy === "measurements" ? "Preparing…" : "Export measurements (CSV)"} onPress={() => void run("measurements")} />
      {error ? <Text tone="danger" testID="export-error" accessibilityRole="alert">{error}</Text> : null}
    </Section>
  );
}
