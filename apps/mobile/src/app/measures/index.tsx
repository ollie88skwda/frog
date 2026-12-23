import { Camera, CaretDown, CaretLeft, CaretRight, CaretUp, Info, ShareNetwork, Trash } from "phosphor-react-native";
import { useMediaUrl } from "../../features/media/useMediaUrl";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Share, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useEngine, useEngineInstance, useCall, type Measurement } from "../../engine";
import { DayPicker } from "../../features/measures/DayPicker";
import { LineChart } from "../../features/charts/LineChart";
import { addDays, formatDay, hasValues, localDate, METRICS, suffix, toDisp, toStore, type MetricDef } from "../../features/measures/defs";
import { fontFamily, radius, useTheme } from "../../theme";
import { Button, Card, Chip, Dialog, EmptyState, Header, IconButton, Row, Sheet, Text, useToast } from "../../ui";

function Field({ def, entry, units, date, onCommit }: { def: MetricDef; entry: Measurement | undefined; units: import("../../engine").Units; date: string; onCommit: (k: MetricDef["key"], v: number | null) => void }) {
  const { c } = useTheme();
  const initial = (() => { const v = toDisp(entry?.[def.key], def.kind, units); return v == null ? "" : String(v); })();
  const [txt, setTxt] = useState(initial);
  useEffect(() => setTxt(initial), [initial, date]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ width: def.kind === "length" ? "48%" : "100%", flexGrow: 1, gap: 2 }}>
      <Text variant="label" tone="secondary">{def.label} ({suffix(def.kind, units)})</Text>
      <TextInput testID={`measure-field-${def.key}`} accessibilityLabel={def.label} value={txt} onChangeText={setTxt} keyboardType="decimal-pad" selectTextOnFocus placeholder="–" placeholderTextColor={c.text2}
        onEndEditing={() => { const v = txt.trim() === "" ? null : toStore(txt, def.kind, units); if (txt.trim() === "" || v != null) onCommit(def.key, v); }}
        style={{ minHeight: 48, fontSize: 17, fontFamily: fontFamily.medium, color: c.text, borderBottomWidth: 1, borderBottomColor: c.field, fontVariant: ["tabular-nums"] }} />
    </View>
  );
}

export default function Measures() {
  const { c } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const call = useCall();
  const engine = useEngineInstance();
  const units = useEngine("today.get", {}).data?.units;
  const list = useEngine("measure.list", {});
  const [date, setDate] = useState(localDate());
  const [metric, setMetric] = useState<MetricDef["key"]>("bodyweightKg");
  const [del, setDel] = useState<Measurement | null>(null);
  const [photo, setPhoto] = useState<Measurement | null>(null);
  const [share, setShare] = useState(false);
  const [about, setAbout] = useState(false);
  const [more, setMore] = useState<boolean | null>(null);
  const [pickDate, setPickDate] = useState(false);
  const [rmPhoto, setRmPhoto] = useState<Measurement | null>(null);
  const [cmp, setCmp] = useState<"off" | "pick" | "show">("off");
  const [other, setOther] = useState<Measurement | null>(null);
  const closePhoto = () => { setPhoto(null); setCmp("off"); setOther(null); };
  const rows = useMemo(() => (list.data ?? []).filter((m) => m.deletedAt == null).sort((a, b) => b.measuredOn.localeCompare(a.measuredOn)), [list.data]);
  if (list.error) return <EmptyState title="Couldn't load measures" body={list.error.message} action="Retry" onAction={list.refetch} />;
  if (!units || !list.data) return null;
  const entry = rows.find((m) => m.measuredOn === date);
  const def = METRICS.find((m) => m.key === metric)!;
  const pts = [...rows].reverse().flatMap((m) => { const v = toDisp(m[metric], def.kind, units); return v == null ? [] : [{ t: Date.parse(m.measuredOn), v }]; });
  const photos = rows.filter((m) => m.photoPath);
  const fmt = (v: number) => `${v} ${suffix(def.kind, units)}`;
  const commit = (k: MetricDef["key"], v: number | null) => { try { call("measure.upsert", { measuredOn: date, patch: { [k]: v } }); } catch (e) { toast((e as Error).message); } };
  const addPhoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (r.canceled || !r.assets[0]) return;
    try {
      const id = entry?.id ?? call("measure.upsert", { measuredOn: date, patch: {} }).id;
      await engine.callAsync("media.put", { target: "progress", id, fileUri: r.assets[0].uri });
      toast("Photo saved");
    } catch (e) { toast((e as { message?: string }).message ?? "Photo upload failed"); }
  };
  const doShare = () => { try { const card = call("share.card", { kind: "measures" }); void Share.share({ message: [card.title, ...card.lines].join("\n") }); } catch (e) { toast((e as Error).message); } };
  // Weight is the daily entry; the other 16 fields open on request, or by themselves on a day that already has them.
  const showAll = more ?? METRICS.some((d) => d.key !== "bodyweightKg" && entry?.[d.key] != null);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
    <Header title="Measures" backID="measures-back" onBack={() => (router.canGoBack() ? router.back() : router.replace("/progress"))} right={<>
      <IconButton testID="measures-about" icon={Info} label="About measures" onPress={() => setAbout(true)} />
      <IconButton testID="measures-share-btn" icon={ShareNetwork} label="Share measurements" onPress={() => setShare(true)} />
    </>} />
    <ScrollView testID="screen-measures-scroll" style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 8, paddingHorizontal: 20, paddingBottom: 48, gap: 16 }} keyboardShouldPersistTaps="handled">
      <View testID="screen-measures" style={{ gap: 16 }}>
        {photos.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ flexGrow: 0 }}>
            {photos.map((m) => <PhotoThumb key={m.id} m={m} onPress={() => setPhoto(m)} />)}
          </ScrollView>
        ) : null}
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <IconButton testID="measure-date-prev" icon={CaretLeft} label="Previous day" onPress={() => setDate(addDays(date, -1))} />
            <Pressable testID="measure-date" accessibilityRole="button" accessibilityLabel={`Date ${formatDay(date)}, tap to pick a date`} onPress={() => setPickDate(true)} style={{ minHeight: 44, justifyContent: "center" }}>
              <Text variant="bodyStrong">{date === localDate() ? "Today" : formatDay(date)}</Text>
            </Pressable>
            <IconButton testID="measure-date-next" icon={CaretRight} label="Next day" onPress={() => date < localDate() && setDate(addDays(date, 1))} />
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 8 }}>
            {METRICS.filter((d) => d.key === "bodyweightKg" || showAll).map((d) => <Field key={d.key} def={d} entry={entry} units={units} date={date} onCommit={commit} />)}
          </View>
          <Button testID="measure-more" label={showAll ? "Only body weight" : "Body fat and girths"} kind="ghost" icon={showAll ? <CaretUp size={18} color={c.text} /> : <CaretDown size={18} color={c.text} />} onPress={() => setMore(!showAll)} />
          <Button testID="measure-photo-add" label={entry?.photoPath ? "Replace photo" : "Add progress photo"} kind="ghost" icon={<Camera size={20} color={c.text} />} onPress={() => void addPhoto()} />
        </Card>
        <View testID="measure-add" accessibilityLabel="Entries save as you type" accessible><Text variant="caption" tone="secondary">Values save when you leave a field.</Text></View>
        {rows.length ? <>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }} style={{ marginHorizontal: -20, flexGrow: 0 }}>
          {METRICS.map((m) => <Chip key={m.key} label={m.chip} selected={m.key === metric} onPress={() => setMetric(m.key)} />)}
        </ScrollView>
        <Card>
          <Text variant="label" tone="secondary" style={{ marginBottom: 8 }}>{def.label}</Text>
          {pts.length === 0 ? <Text tone="secondary">No data yet. Log a value above.</Text> : <LineChart testID="progress-chart-measure" label={def.label} points={pts} format={fmt} />}
        </Card>
        </> : null}
        <Card padded={false} style={{ paddingHorizontal: 16 }}>
          {rows.length === 0 ? <EmptyState title="No entries yet" body="Log a value above." /> : rows.slice(0, 30).map((m) => (
            <Row key={m.id} title={formatDay(m.measuredOn)} sub={METRICS.filter((d) => m[d.key] != null).slice(0, 3).map((d) => `${d.chip} ${toDisp(m[d.key], d.kind, units)}`).join(" · ") || "Photo only"}
              onPress={() => setDate(m.measuredOn)} right={<IconButton testID={`measure-delete-${m.measuredOn}`} icon={Trash} label={`Delete entry ${m.measuredOn}`} onPress={() => setDel(m)} />} />
          ))}
        </Card>
      </View>
      <Dialog visible={del != null} onClose={() => setDel(null)} title="Delete entry?" body={del ? `${formatDay(del.measuredOn)}${hasValues(del) ? "" : ""}` : ""} confirm="Delete" danger
        onConfirm={() => { if (del) { call("measure.delete", { id: del.id }); toast("Entry deleted"); } }} />
      <Dialog visible={share} onClose={() => setShare(false)} title="Share this measurement?" body="Your latest measurements turn into a shareable summary. Nothing is shared automatically, and this asks every time." confirm="Continue" onConfirm={doShare} />
      <Sheet visible={about} onClose={() => setAbout(false)} title="About measures">
        <Text tone="secondary">One entry per day. Progress photos stay private. Measure girths relaxed, at the same spot each time.</Text>
      </Sheet>
      <Sheet visible={pickDate} onClose={() => setPickDate(false)} title="Pick a date">
        <View testID="measure-date-sheet"><DayPicker value={date} marked={new Set(rows.map((m) => m.measuredOn))} onPick={(d) => { setDate(d); setPickDate(false); }} /></View>
      </Sheet>
      <Dialog visible={rmPhoto != null} onClose={() => setRmPhoto(null)} title="Remove photo?" body={rmPhoto ? `${formatDay(rmPhoto.measuredOn)}. This can't be undone.` : ""} confirm="Remove" danger
        onConfirm={() => { if (rmPhoto) { call("media.clear", { target: "progress", id: rmPhoto.id }); toast("Photo removed"); } setRmPhoto(null); closePhoto(); }} />
      <Sheet visible={photo != null} onClose={closePhoto} title={!photo ? "" : cmp === "pick" ? "Compare with…" : cmp === "show" ? "Compare" : `Photo, ${formatDay(photo.measuredOn)}`}>
        {photo && cmp === "off" ? <>
          <PhotoThumb m={photo} big />
          <Button label="Compare" kind="ghost" onPress={() => setCmp(photos.length > 1 ? "pick" : "off")} disabled={photos.length < 2} />
          <Button label="Remove photo" kind="danger" onPress={() => setRmPhoto(photo)} />
        </> : null}
        {photo && cmp === "pick" ? <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ flexGrow: 0 }}>
            {photos.filter((m) => m.id !== photo.id).map((m) => <PhotoThumb key={m.id} m={m} onPress={() => { setOther(m); setCmp("show"); }} />)}
          </ScrollView>
          <Button label="Back" kind="ghost" onPress={() => setCmp("off")} />
        </> : null}
        {photo && other && cmp === "show" ? <>
          <View testID="photo-compare" style={{ flexDirection: "row", gap: 8, justifyContent: "center" }}>
            {[photo, other].sort((a, b) => a.measuredOn.localeCompare(b.measuredOn)).map((m) => (
              <View key={m.id} style={{ gap: 4, alignItems: "center" }}>
                <PhotoThumb m={m} size={150} />
                <Text variant="caption" tone="secondary">{formatDay(m.measuredOn)}</Text>
              </View>
            ))}
          </View>
          <Button label="Back" kind="ghost" onPress={() => { setCmp("off"); setOther(null); }} />
        </> : null}
      </Sheet>
    </ScrollView>
    </View>
  );
}

function PhotoThumb({ m, onPress, big, size: sz }: { m: Measurement; onPress?: () => void; big?: boolean; size?: number }) {
  const { c } = useTheme();
  const url = useMediaUrl(m.photoPath);
  const size = sz ?? (big ? 280 : 72);
  return (
    <Pressable testID={`photo-thumb-${m.measuredOn}`} accessibilityRole="button" accessibilityLabel={`Photo ${m.measuredOn}`} onPress={onPress} disabled={!onPress}
      style={{ width: size, height: size, minWidth: 44, minHeight: 44, borderRadius: radius.md, overflow: "hidden", backgroundColor: c.hover, alignSelf: big ? "center" : undefined }}>
      {url ? <Image source={{ uri: url }} style={{ width: size, height: size }} contentFit="cover" /> : <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Camera size={24} color={c.text2} /></View>}
    </Pressable>
  );
}
