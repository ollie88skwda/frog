import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import {
  CalendarBlank,
  CaretDown,
  CaretUp,
  DotsThree,
  Image as ImageIcon,
  Trash,
} from "phosphor-react-native";
import { type ComponentRef, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, Share, TextInput, View } from "react-native";
import {
  type Measurement,
  type Units,
  useCall,
  useEngine,
  useEngineInstance,
} from "../../engine";
import { fontFamily, radius, useTheme } from "../../theme";
import {
  Button,
  Card,
  confirmDestructive,
  EmptyState,
  IconButton,
  MenuRow,
  NavGroup,
  NavItem,
  Page,
  Sheet,
  Text,
  useToast,
  useUnsavedGuard,
} from "../../ui";
import { ArrowRow } from "../charts/ArrowRow";
import { ChooseButton } from "../charts/ChooseButton";
import { LineChart } from "../charts/LineChart";
import { InfoNote } from "../lessons/InfoTip";
import { useMediaUrl } from "../media/useMediaUrl";
import { DayPicker } from "./DayPicker";
import {
  addDays,
  formatDay,
  historyLine,
  localDate,
  METRICS,
  type MetricDef,
  measurePoints,
  shareText,
  suffix,
  toDisp,
  toStore,
} from "./defs";

const PAGE = 30;
type Key = MetricDef["key"];

function Field({
  def,
  value,
  placeholder,
  units,
  onChange,
}: {
  def: MetricDef;
  value: string;
  placeholder?: string;
  units: Units;
  onChange: (v: string) => void;
}) {
  const { c } = useTheme();
  const weight = def.key === "bodyweightKg";
  return (
    <View
      style={{
        width: def.kind === "length" ? "48%" : "100%",
        flexGrow: 1,
        gap: 2,
      }}
    >
      <Text variant="label" tone="secondary">
        {def.label} ({suffix(def.kind, units)})
      </Text>
      <TextInput
        testID={`measure-field-${def.key}`}
        accessibilityLabel={def.label}
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        placeholder={placeholder ?? "–"}
        placeholderTextColor={c.text2}
        maxFontSizeMultiplier={1.5}
        style={{
          minHeight: weight ? 56 : 48,
          fontSize: weight ? 28 : 17,
          fontFamily: fontFamily.medium,
          color: c.text,
          borderBottomWidth: 1,
          borderBottomColor: c.field,
          fontVariant: ["tabular-nums"],
        }}
      />
    </View>
  );
}

/** Body weight and size: one entry per day, saved by the Save button. */
export function MeasuresScreen() {
  const { c } = useTheme();
  const toast = useToast();
  const call = useCall();
  const engine = useEngineInstance();
  const today = useEngine("today.get", {}).data;
  const units = today?.units;
  const list = useEngine("measure.list", {});
  const average = (
    useEngine("progress.get", { segment: "overview", range: "all" }).data as
      | { tiles?: { id: string; value: string; delta: number | null }[] }
      | undefined
  )?.tiles?.find((t) => t.id === "bodyweight");
  const [date, setDate] = useState(localDate());
  const [draft, setDraft] = useState<Partial<Record<Key, string>>>({});
  const [metric, setMetric] = useState<Key>("bodyweightKg");
  const [shown, setShown] = useState(PAGE);
  const [more, setMore] = useState<boolean | null>(null);
  const [menu, setMenu] = useState(false);
  const [pickDate, setPickDate] = useState(false);
  const [photo, setPhoto] = useState<Measurement | null>(null);
  const [cmp, setCmp] = useState<"off" | "pick" | "show">("off");
  const [other, setOther] = useState<Measurement | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const rows = useMemo(
    () =>
      (list.data ?? [])
        .filter((m) => m.deletedAt == null)
        .sort((a, b) => b.measuredOn.localeCompare(a.measuredOn)),
    [list.data],
  );
  const entry = rows.find((m) => m.measuredOn === date);
  const initial = (d: MetricDef) => {
    const v = units ? toDisp(entry?.[d.key], d.kind, units) : null;
    return v == null ? "" : String(v);
  };
  const changed = METRICS.filter(
    (d) => draft[d.key] != null && draft[d.key]!.trim() !== initial(d),
  );
  const guard = useUnsavedGuard(changed.length > 0);
  if (list.error)
    return (
      <Page
        fallback="/progress"
        title="Body weight"
        testID="screen-measures"
        backID="measures-back"
      >
        <EmptyState
          title="Couldn't load your measurements"
          body={list.error.message}
          action="Retry"
          onAction={list.refetch}
        />
      </Page>
    );
  if (!units || !list.data) return null;

  const goDate = (d: string) =>
    guard.ask(() => {
      setDraft({});
      setMore(null);
      setDate(d);
    });
  const save = () => {
    const patch: Partial<Record<Key, number | null>> = {};
    for (const d of changed) {
      const text = draft[d.key]!.trim();
      const v = text === "" ? null : toStore(text, d.kind, units);
      if (text !== "" && v == null)
        return toast(
          `${d.label}: "${text}" is not a number. Fix it and tap Save.`,
        );
      patch[d.key] = v;
    }
    try {
      call("measure.upsert", { measuredOn: date, patch });
      setDraft({});
      toast("Saved");
    } catch (e) {
      toast(`Couldn't save: ${(e as Error).message}. Try again.`);
    }
  };
  const addPhoto = async () => {
    try {
      const r = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.8,
      });
      if (r.canceled || !r.assets[0]) return;
      const id =
        entry?.id ?? call("measure.upsert", { measuredOn: date, patch: {} }).id;
      await engine.callAsync("media.put", {
        target: "progress",
        id,
        fileUri: r.assets[0].uri,
      });
      toast("Photo saved");
    } catch (e) {
      toast(
        (e as { message?: string }).message ??
          "Couldn't add the photo. Try again.",
      );
    }
  };
  const share = () => {
    const message = shareText(rows, units);
    setMenu(false);
    if (message)
      setTimeout(
        () =>
          void Share.share({ message }).catch((e: Error) =>
            toast(`Couldn't share: ${e.message}`),
          ),
        350,
      );
  };
  const remove = (m: Measurement) => {
    setMenu(false);
    setTimeout(
      () =>
        confirmDestructive({
          title: "Delete this day?",
          message: `${formatDay(m.measuredOn)}${m.photoPath ? ". Also removes its photo." : ""}`,
          action: "Delete entry",
          onConfirm: () => {
            try {
              call("measure.delete", { id: m.id });
              setDraft({});
              setDate(localDate());
              toast("Entry deleted");
            } catch (e) {
              toast(
                `Couldn't delete the entry: ${(e as Error).message}. Try again.`,
              );
            }
          },
        }),
      350,
    );
  };
  const closePhoto = () => {
    setPhoto(null);
    setCmp("off");
    setOther(null);
  };
  const removePhoto = (m: Measurement) =>
    confirmDestructive({
      title: "Remove photo?",
      message: formatDay(m.measuredOn),
      action: "Remove photo",
      onConfirm: () => {
        try {
          call("media.clear", { target: "progress", id: m.id });
          closePhoto();
          toast("Photo removed");
        } catch (e) {
          closePhoto();
          toast(
            `Couldn't remove the photo: ${(e as Error).message}. Try again.`,
          );
        }
      },
    });

  const def = METRICS.find((m) => m.key === metric)!;
  const has = (k: Key) => rows.some((m) => m[k] != null);
  const options = [
    ...METRICS.filter((m) => has(m.key)),
    ...METRICS.filter((m) => !has(m.key)),
  ].map((m) => ({ value: m.key, label: m.chip }));
  const photos = rows.filter((m) => m.photoPath);
  const fmt = (v: number) => `${v} ${suffix(def.kind, units)}`;
  const earlier = rows.find(
    (m) => m.measuredOn < date && m.bodyweightKg != null,
  );
  // Weight is the daily entry; the other 16 fields open on request, or by themselves on a day that already has them.
  const showAll =
    more ??
    METRICS.some((d) => d.key !== "bodyweightKg" && entry?.[d.key] != null);
  const rate =
    average?.delta == null
      ? ""
      : ` · ${average.delta > 0 ? "+" : average.delta < 0 ? "−" : ""}${Math.abs(Math.round(average.delta * 10) / 10)}% a week`;
  const menuRows = shareText(rows, units) != null || entry != null;

  return (
    <Page
      fallback="/progress"
      title="Body weight"
      testID="screen-measures"
      backID="measures-back"
      scrollRef={scroll}
      right={
        <>
          <InfoNote
            testID="measures-about"
            title="Body weight and size"
            lines={[
              "One entry per day. Progress photos stay private.",
              "Measure girths relaxed, at the same spot each time.",
              "The 7-day average needs 4 weigh-ins.",
            ]}
          />
          {menuRows ? (
            <IconButton
              testID="measures-more"
              icon={DotsThree}
              label="More options for measurements"
              onPress={() => setMenu(true)}
            />
          ) : null}
        </>
      }
      footer={
        <Button
          testID="measure-add"
          full
          label="Save"
          disabled={!changed.length}
          onPress={save}
        />
      }
    >
      <ArrowRow
        testID="measure-date"
        prevLabel="Previous day"
        nextLabel="Next day"
        label={date === localDate() ? "Today" : formatDay(date)}
        labelHint={<CalendarBlank size={20} color={c.text2} />}
        onPressLabel={() => setPickDate(true)}
        onPrev={() => goDate(addDays(date, -1))}
        onNext={date < localDate() ? () => goDate(addDays(date, 1)) : undefined}
      />
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          columnGap: 12,
          rowGap: 8,
        }}
      >
        {METRICS.filter((d) => d.key === "bodyweightKg" || showAll).map((d) => (
          <Field
            key={d.key}
            def={d}
            units={units}
            value={draft[d.key] ?? initial(d)}
            onChange={(v) => setDraft((x) => ({ ...x, [d.key]: v }))}
            placeholder={
              d.key === "bodyweightKg" && earlier
                ? `Last: ${toDisp(earlier.bodyweightKg, "weight", units)}`
                : undefined
            }
          />
        ))}
      </View>
      <Button
        testID="measure-more"
        full
        label={showAll ? "Only body weight" : "Body fat and girths"}
        kind="ghost"
        icon={
          showAll ? (
            <CaretUp size={18} color={c.text} />
          ) : (
            <CaretDown size={18} color={c.text} />
          )
        }
        onPress={() => setMore(!showAll)}
      />
      <Button
        testID="measure-photo-add"
        full
        label={
          entry?.photoPath ? "Replace progress photo" : "Choose progress photo"
        }
        kind="ghost"
        icon={<ImageIcon size={20} color={c.text} />}
        onPress={() => void addPhoto()}
      />
      {photos.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
          style={{ flexGrow: 0 }}
        >
          {photos.map((m) => (
            <View key={m.id} style={{ alignItems: "center", gap: 4 }}>
              <PhotoThumb m={m} onPress={() => setPhoto(m)} />
              <Text
                variant="caption"
                tone="secondary"
                maxFontSizeMultiplier={1.3}
              >
                {shortDay(m.measuredOn)}
              </Text>
            </View>
          ))}
        </ScrollView>
      ) : null}
      {rows.length ? (
        <Card style={{ gap: 12 }}>
          <ChooseButton
            testID="measure-metric"
            title="Measurement"
            options={options}
            value={metric}
            onChange={setMetric}
          />
          {has(metric) ? (
            <LineChart
              testID="progress-chart-measure"
              label={def.label}
              points={measurePoints(rows, metric, units)}
              format={fmt}
            />
          ) : (
            <Text tone="secondary">No data yet. Log a value above.</Text>
          )}
          {metric === "bodyweightKg" && average && average.value !== "–" ? (
            <Text testID="measure-average" variant="label" tone="secondary">
              7-day average {average.value}
              {rate}
            </Text>
          ) : null}
        </Card>
      ) : null}
      {rows.length === 0 ? (
        <EmptyState
          title="No entries yet"
          body="Type your weight above and tap Save."
        />
      ) : (
        <NavGroup title="History">
          {rows.slice(0, shown).map((m) => (
            <NavItem
              key={m.id}
              testID={`measure-row-${m.measuredOn}`}
              title={formatDay(m.measuredOn)}
              sub={historyLine(m, units)}
              onPress={() => {
                goDate(m.measuredOn);
                scroll.current?.scrollTo({ y: 0, animated: true });
              }}
            />
          ))}
        </NavGroup>
      )}
      {rows.length > shown ? (
        <Button
          testID="measure-older"
          full
          kind="ghost"
          label="Show older"
          onPress={() => setShown(shown + PAGE)}
        />
      ) : null}

      <Sheet visible={menu} onClose={() => setMenu(false)} title="Measurements">
        <NavGroup>
          {shareText(rows, units) != null ? (
            <MenuRow
              testID="measures-share-btn"
              label="Share latest measurements"
              onPress={share}
            />
          ) : null}
          {entry ? (
            <MenuRow
              testID={`measure-delete-${entry.measuredOn}`}
              icon={Trash}
              danger
              label={
                date === localDate()
                  ? "Delete today's entry"
                  : `Delete entry for ${shortDay(date)}`
              }
              onPress={() => remove(entry)}
            />
          ) : null}
        </NavGroup>
      </Sheet>
      <Sheet
        visible={pickDate}
        onClose={() => setPickDate(false)}
        title="Pick a date"
      >
        <View testID="measure-date-sheet">
          <DayPicker
            value={date}
            marked={new Set(rows.map((m) => m.measuredOn))}
            onPick={(d) => {
              setPickDate(false);
              setTimeout(() => goDate(d), 350);
            }}
          />
        </View>
      </Sheet>
      <Sheet
        visible={photo != null}
        onClose={closePhoto}
        title={
          !photo
            ? undefined
            : cmp === "pick"
              ? "Compare with…"
              : cmp === "show"
                ? "Compare"
                : `Photo, ${formatDay(photo.measuredOn)}`
        }
      >
        {photo && cmp === "off" ? (
          <>
            <View style={{ alignSelf: "center" }}>
              <PhotoThumb m={photo} big />
              <IconButton
                testID="photo-remove"
                icon={Trash}
                label="Remove photo"
                onPress={() => removePhoto(photo)}
                style={{ position: "absolute", top: 8, right: 8 }}
              />
            </View>
            {photos.length > 1 ? (
              <Button
                testID="photo-compare-open"
                full
                label="Compare"
                kind="ghost"
                onPress={() => setCmp("pick")}
              />
            ) : null}
          </>
        ) : null}
        {photo && cmp === "pick" ? (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
              style={{ flexGrow: 0 }}
            >
              {photos
                .filter((m) => m.id !== photo.id)
                .map((m) => (
                  <View key={m.id} style={{ alignItems: "center", gap: 4 }}>
                    <PhotoThumb
                      m={m}
                      onPress={() => {
                        setOther(m);
                        setCmp("show");
                      }}
                    />
                    <Text
                      variant="caption"
                      tone="secondary"
                      maxFontSizeMultiplier={1.3}
                    >
                      {shortDay(m.measuredOn)}
                    </Text>
                  </View>
                ))}
            </ScrollView>
            <Button
              label="Back to photo"
              full
              kind="ghost"
              onPress={() => setCmp("off")}
            />
          </>
        ) : null}
        {photo && other && cmp === "show" ? (
          <>
            <View
              testID="photo-compare"
              style={{ flexDirection: "row", gap: 8, justifyContent: "center" }}
            >
              {[photo, other]
                .sort((a, b) => a.measuredOn.localeCompare(b.measuredOn))
                .map((m) => (
                  <View
                    key={m.id}
                    style={{ gap: 4, alignItems: "center", flexShrink: 1 }}
                  >
                    <PhotoThumb m={m} size={150} />
                    <Text variant="caption" tone="secondary">
                      {shortDay(m.measuredOn)}
                    </Text>
                  </View>
                ))}
            </View>
            <Button
              label="Back to photo"
              full
              kind="ghost"
              onPress={() => {
                setCmp("off");
                setOther(null);
              }}
            />
          </>
        ) : null}
      </Sheet>
    </Page>
  );
}

const shortDay = (on: string) =>
  new Date(`${on}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(on.slice(0, 4) === localDate().slice(0, 4) ? {} : { year: "numeric" }),
  });

function PhotoThumb({
  m,
  onPress,
  big,
  size: sz,
}: {
  m: Measurement;
  onPress?: () => void;
  big?: boolean;
  size?: number;
}) {
  const { c } = useTheme();
  const url = useMediaUrl(m.photoPath);
  const size = sz ?? (big ? 280 : 72);
  return (
    <Pressable
      testID={`photo-thumb-${m.measuredOn}`}
      accessibilityRole="button"
      accessibilityLabel={`Photo ${formatDay(m.measuredOn)}`}
      onPress={onPress}
      disabled={!onPress}
      style={{
        width: size,
        height: size,
        minWidth: 44,
        minHeight: 44,
        borderRadius: radius.md,
        overflow: "hidden",
        backgroundColor: c.hover,
      }}
    >
      {url ? (
        <Image
          source={{ uri: url }}
          style={{ width: size, height: size }}
          contentFit="cover"
        />
      ) : (
        <View
          style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
        >
          <ImageIcon size={24} color={c.text2} />
        </View>
      )}
    </Pressable>
  );
}
