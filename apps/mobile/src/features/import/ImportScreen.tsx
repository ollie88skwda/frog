"use no memo";
import { count } from "../history/format";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { useRouter } from "expo-router";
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
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<ReviewSummary | null>(null);
  const [sleep, setSleep] = useState<{ map: Map<string, number>; applied: number | null } | null>(null);

  function showDraft(d: ImportDraft) { setDraft(d); setError(null); }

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
    setFile(null); setSleep(null);
    const d = parseWorkoutText(text, { defaultUnit: unit });
    if (d.sessions.length + d.routines.length === 0) { setError(NO_WORKOUT); return; }
    showDraft(d);
  }

  async function pickFile() {
    setError(null); setSleep(null);
    setBusy(true);
    try {
      const r = await DocumentPicker.getDocumentAsync({
        type: ["image/*", "application/pdf", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "org.openxmlformats.spreadsheetml.sheet", "text/csv", "text/comma-separated-values", "text/tab-separated-values", "application/json", "text/plain", "public.comma-separated-values-text", "public.json", "public.plain-text"],
        copyToCacheDirectory: true,
      });
      if (r.canceled || !r.assets?.[0]) return;
      const a = r.assets[0];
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
    } catch (e) {
      setError(`Could not read that${e instanceof Error ? `: ${e.message}` : "."}`);
    } finally { setBusy(false); }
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

  const goHistory = () => router.replace("/history");

  if (done) {
    const r: ImportResult = done.sessions;
    return (
      <Page fallback="/plan" title="Import" testID="screen-import">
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

  if (draft) {
    return (
      <Page fallback="/plan" title="Import" testID="screen-import">
        {mappingEl}
        {errorEl}
        <Review draft={draft} onDraftChange={setDraft} onCancel={() => { setDraft(null); setFile(null); }} onDone={setDone} />
      </Page>
    );
  }

  return (
    <Page fallback="/plan" scrollRef={scroller} title="Import" testID="screen-import">
      <Card style={{ gap: 12 }}>
        <Text variant="heading">From another app</Text>
        <Text variant="label" tone="secondary">Export your data in Hevy, Strong, Fitbod, JEFIT or Frog, then choose that file here. Screenshots, PDFs, spreadsheets and Fitbit sleep files work too.</Text>
        <Button label="Choose a file" kind="fern" full loading={busy} onPress={() => void pickFile()} testID="import-file-btn" />
      </Card>
      {errorEl}
      {mappingEl}
      <Card style={{ gap: 12 }}>
        <Text variant="heading">Paste text</Text>
        <Text variant="label" tone="secondary">Paste a workout from any app or your notes. On iPhone, press and hold text in a screenshot and tap Copy (Live Text), then paste it here.</Text>
        <Text variant="label" tone="secondary">One lift per line, its sets below it: &ldquo;Bench Press&rdquo;, then &ldquo;100 kg x 8&rdquo;.</Text>
        <TextInput
          testID="import-text" onFocus={() => { typing.current = true; }} onBlur={() => { typing.current = false; }} accessibilityLabel="Workout text" multiline value={text} onChangeText={setText}
          placeholder="Paste here" placeholderTextColor={c.text2} autoCapitalize="none" autoCorrect={false}
          style={{ minHeight: 112, textAlignVertical: "top", backgroundColor: c.bg, color: c.text, borderRadius: radius.md, padding: 12, fontSize: 14, fontFamily: fontFamily.regular }}
        />
        <Button label="Read text" kind="ghost" full disabled={!text.trim()} onPress={readText} testID="import-read-text" />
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
      <Text variant="caption" tone="secondary">Files and text are read on this device. Nothing is sent or saved until you review and tap Import.</Text>
    </Page>
  );
}

