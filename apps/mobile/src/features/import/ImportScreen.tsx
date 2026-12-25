"use no memo";
import { count } from "../history/format";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { FileText, Image as ImageIcon } from "phosphor-react-native";
import { type ComponentRef, useEffect, useRef, useState } from "react";
import { Keyboard, type ScrollView, TextInput, View } from "react-native";
import { type ImportResult, useCall } from "../../engine";
import { fontFamily, radius, useTheme } from "../../theme";
import { Button, Card, Text, Page } from "../../ui";
import { type CsvMapping, type FileParseResult, genericCsvToDraft, parseImportFile } from "./core/csv-formats";
import type { ImportDraft, WeightUnit } from "./core/draft";
import { detectInputKind, unsupportedMessage } from "./core/input-kind";
import { parseFitbitSleep } from "./core/fitbit-sleep";
import { ocrLinesToDraft } from "./core/ocr/draft";
import { parseWorkoutText } from "./core/text";
import { xlsxToCsv } from "./core/xlsx";
import { readWithVision } from "./vision";
import { MappingPanel } from "./MappingPanel";
import { Review, type ReviewSummary } from "./Review";

const NO_WORKOUT = "No workout found in that text. Paste at least an exercise name and one set like 100 kg x 8.";

export function ImportScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const call = useCall();
  const [unit] = useState<WeightUnit>(() => {
    try { return call("prefs.get", {})?.weightUnit ?? "kg"; } catch { return "kg"; }
  });
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<ImportDraft | null>(null);
  const [file, setFile] = useState<FileParseResult | null>(null);
  const [mapping, setMapping] = useState<CsvMapping>({});
  const [csvUnit, setCsvUnit] = useState<WeightUnit>(unit);
  const [error, setError] = useState<string | null>(null);
  const [textError, setTextError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"file" | "photo" | null>(null);
  const [done, setDone] = useState<ReviewSummary | null>(null);
  const [sleep, setSleep] = useState<{ map: Map<string, number>; applied: number | null } | null>(null);

  function showDraft(d: ImportDraft) { setDraft(d); setError(null); setTextError(null); }

  // The paste box and its button are the end of the page: show both above the keyboard.
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const typing = useRef(false);
  useEffect(() => {
    const s = Keyboard.addListener("keyboardDidShow", () => { if (typing.current) scroller.current?.scrollToEnd({ animated: true }); });
    return () => s.remove();
  }, []);

  function readText() {
    if (!text.trim()) return;
    Keyboard.dismiss();
    setFile(null); setSleep(null); setError(null); setTextError(null);
    const d = parseWorkoutText(text, { defaultUnit: unit });
    if (d.sessions.length + d.routines.length === 0) { setTextError(NO_WORKOUT); return; }
    showDraft(d);
  }

  async function pick(from: "file" | "photo") {
    setError(null); setTextError(null); setSleep(null);
    setBusy(from);
    try {
      if (from === "photo") {
        // Apple's own picker: Frog gets the one picture chosen and never asks to see the rest.
        const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: false });
        const p = r.canceled ? undefined : r.assets[0];
        if (p) await readFile({ uri: p.uri, name: p.fileName ?? "that picture", mimeType: p.mimeType });
        return;
      }
      const r = await DocumentPicker.getDocumentAsync({
        type: ["image/*", "application/pdf", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "org.openxmlformats.spreadsheetml.sheet", "text/csv", "text/comma-separated-values", "text/tab-separated-values", "application/json", "text/plain", "public.comma-separated-values-text", "public.json", "public.plain-text"],
        copyToCacheDirectory: true,
      });
      if (r.canceled || !r.assets?.[0]) return;
      await readFile(r.assets[0]);
    } catch (e) {
      setError(`Could not read that${e instanceof Error ? `: ${e.message}` : "."}`);
    } finally { setBusy(null); }
  }

  async function readFile(a: { uri: string; name: string; mimeType?: string }) {
    const f = new File(a.uri);
    const head = (await f.bytes()).slice(0, 4096);
    const info = detectInputKind(a.name, a.mimeType ?? "", head);
    if (info.kind === "unsupported") { setError(unsupportedMessage(a.name, info)); return; }
    if (info.kind === "image" || info.kind === "pdf") {
      const lines = await readWithVision(a.uri, info.kind);
      const d = ocrLinesToDraft(lines, unit);
      setFile(null);
      setText(lines.map((l) => l.text).join("\n"));
      if (d.sessions.length + d.routines.length === 0) setError(`Frog read ${a.name} but could not find sets in it. Fix the text below into lines like 'Bench Press' then '100 kg x 8', then tap Read text.`);
      else showDraft(d);
      return;
    }
    if (info.kind === "xlsx") {
      const csv = xlsxToCsv(await f.bytes());
      const parsed = parseImportFile(csv, { defaultUnit: unit });
      setFile(parsed.rows ? parsed : null);
      setMapping(parsed.mapping ?? {});
      setCsvUnit(unit);
      if (parsed.draft.sessions.length > 0) showDraft(parsed.draft);
      else if (parsed.rows) setError("Match the columns below so Frog can read this file.");
      else setError(`Could not find any workouts in ${a.name}.`);
      return;
    }
    const body = await f.text();
    if (info.kind === "json" && body.trimStart().startsWith("[")) {
      const map = parseFitbitSleep([body]);
      if (map.size === 0) { setError(`${a.name} has no sleep nights Frog can use.`); return; }
      setSleep({ map, applied: null }); return;
    }
    if (info.kind === "text") {
      setText(body);
      const d = parseWorkoutText(body, { defaultUnit: unit });
      setFile(null);
      if (d.sessions.length + d.routines.length === 0) setError("Frog read the text but could not find sets in it. Edit it into lines like 'Bench Press' then '100 kg x 8', then tap Read text.");
      else showDraft(d);
      return;
    }
    const parsed = parseImportFile(body, { defaultUnit: unit });
    setFile(parsed.rows ? parsed : null);
    setMapping(parsed.mapping ?? {});
    setCsvUnit(unit);
    if (parsed.draft.sessions.length > 0) showDraft(parsed.draft);
    else if (parsed.rows) setError("Match the columns below so Frog can read this file.");
    else setError(`Could not find any workouts in ${a.name}.`);
  }

  function remap(next: CsvMapping, u: WeightUnit = csvUnit) {
    setMapping(next);
    if (!file?.rows) return;
    const d = genericCsvToDraft(file.rows, { mapping: next, unit: u, source: file.draft.source });
    setDraft(d.sessions.length ? d : null);
    setError(d.sessions.length ? null : "Pick the date and exercise columns to continue.");
  }

  function applySleep() {
    if (!sleep) return;
    try {
      const n = call("condition.applySleep", { sleepHoursByDate: Object.fromEntries(sleep.map) });
      setSleep({ ...sleep, applied: n });
    } catch (e) { setError(`Could not save sleep: ${e instanceof Error ? e.message : "unknown error"}`); }
  }

  // back to the History already open, if there is one, so Back does not show it twice
  const goHistory = () => router.dismissTo("/history");

  if (done) {
    const r: ImportResult = done.sessions;
    return (
      <Page fallback="/you" title="Import workouts" testID="screen-import">
        <Card><View testID="import-done" style={{ gap: 8 }}>
          <Text variant="heading">Imported</Text>
          <Text tone="secondary">
            {`Imported ${count(r.sessionsImported, "workout")} (${count(r.setsImported, "set")}, ${count(r.exercisesCreated, "new exercise")})`}
            {done.routines > 0 ? ` · ${count(done.routines, "routine")}` : ""}
            {r.sessionsSkipped > 0 ? ` · skipped ${r.sessionsSkipped} already in History` : ""}
          </Text>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            <Button label="View History" onPress={goHistory} testID="import-view-history" />
            <Button label="Import more" kind="ghost" onPress={() => { setDone(null); setDraft(null); setFile(null); setText(""); }} />
          </View>
        </View></Card>
      </Page>
    );
  }

  const showMapping = !!(file?.rows && file.mapping && !(draft && file.draft.source === "hevy-csv"));
  const mappingEl = showMapping && file ? (
    <MappingPanel headers={file.headers ?? []} mapping={mapping} unit={csvUnit} onChange={(m) => remap(m)} onUnit={(u) => { setCsvUnit(u); remap(mapping, u); }} />
  ) : null;
  const errorEl = error ? <Text testID="import-error" tone="danger" variant="label">{error}</Text> : null;

  // one Back returns to the file step and keeps the screen
  if (draft) {
    return (
      <Review draft={draft} top={<>{mappingEl}{errorEl}</>} onDraftChange={setDraft} onBack={() => { setDraft(null); setFile(null); }} onDone={setDone} />
    );
  }

  return (
    <Page fallback="/you" scrollRef={scroller} title="Import workouts" testID="screen-import">
      <Card style={{ gap: 12 }}>
        <View style={{ gap: 4 }}>
          <Text variant="heading">File from another app</Text>
          <Text variant="label" weight="regular" tone="secondary">Strong, Hevy, Fitbod, JEFIT or Frog. Any CSV, Excel (.xlsx) or PDF. Fitbit sleep too.</Text>
        </View>
        <Button label="Choose a file" kind="fern" full icon={<FileText size={20} color={c.onAccent} />} loading={busy === "file"} disabled={busy != null} onPress={() => void pick("file")} testID="import-file-btn" />
      </Card>
      <Card style={{ gap: 12 }}>
        <View style={{ gap: 4 }}>
          <Text variant="heading">Photo or screenshot</Text>
          <Text variant="label" weight="regular" tone="secondary">A picture of one workout, from Photos.</Text>
        </View>
        <Button label="Choose a photo" kind="ghost" full icon={<ImageIcon size={20} color={c.text} />} loading={busy === "photo"} disabled={busy != null} onPress={() => void pick("photo")} testID="import-photo-btn" />
      </Card>
      {errorEl}
      {mappingEl}
      <Card style={{ gap: 12 }}>
        <Text variant="heading">Paste text</Text>
        <TextInput
          testID="import-text" onFocus={() => { typing.current = true; }} onBlur={() => { typing.current = false; }} accessibilityLabel="Workout text" multiline value={text} onChangeText={setText}
          placeholder={"Bench Press\n100 kg x 8"} placeholderTextColor={c.text2} autoCapitalize="none" autoCorrect={false}
          style={{ minHeight: 112, textAlignVertical: "top", backgroundColor: c.bg, color: c.text, borderRadius: radius.md, padding: 12, fontSize: 14, fontFamily: fontFamily.regular }}
        />
        <Button label="Read text" kind="ghost" full disabled={!text.trim()} onPress={readText} testID="import-read-text" />
        {textError ? <Text testID="import-error" tone="danger" variant="label" accessibilityRole="alert">{textError}</Text> : null}
      </Card>
      {sleep ? (
        <Card style={{ gap: 8 }}>
          <View testID="import-sleep" style={{ gap: 8 }}>
            <Text variant="heading">Fitbit sleep</Text>
            <Text tone="secondary">{sleep.applied == null ? `Found ${count(sleep.map.size, "night")}. Add them to your sleep condition?` : `Filled ${count(sleep.applied, "day")} of sleep.`}</Text>
            {sleep.applied == null ? <Button label="Apply sleep" onPress={applySleep} testID="import-sleep-apply" /> : null}
          </View>
        </Card>
      ) : null}
      <Text variant="caption" tone="secondary">Read on this phone. Nothing is saved until you tap Import.</Text>
    </Page>
  );
}

