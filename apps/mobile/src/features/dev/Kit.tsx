import { useRouter } from "expo-router";
import { Barbell, Plus, Trash } from "phosphor-react-native";
import { useState } from "react";
import { View } from "react-native";
import { useEngine } from "../../engine";
import { useTheme, type Mode } from "../../theme";
import { Button, Card, Chip, DeltaChip, Dialog, EmptyState, IconButton, Row, Screen, Segmented, SectionHeader, Sheet, Skeleton, SparkRow, StatTile, Text, TextField, useToast, confirmDestructive, MenuRow, NavGroup, NavItem, SearchField, Stepper, Switch2 } from "../../ui";

// Dev-only gallery of every primitive. Reach via /dev/kit.
export function Kit() {
  const { setting, setSetting, c } = useTheme();
  const toast = useToast();
  const router = useRouter();
  const [seg, setSeg] = useState("week");
  const [chip, setChip] = useState(true);
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [n, setN] = useState(4);
  const [name, setName] = useState("");
  const today = useEngine("today.get", {});
  return (
    <Screen title="Kit">
      <Segmented<Mode> value={setting} onChange={setSetting} options={[{ value: "day", label: "Day" }, { value: "night", label: "Night" }, { value: "device", label: "Device" }]} />
      <SectionHeader title="Text" />
      <Text variant="display">Display 34</Text>
      <Text variant="heading">Heading 20</Text>
      <Text>Body 17, the smallest reading size.</Text>
      <Text variant="label" tone="secondary">Label 15 secondary</Text>
      <Text variant="caption" tone="secondary">Caption 13, the floor</Text>
      <SectionHeader title="Buttons" />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button label="Ink" onPress={() => toast("Ink pressed")} />
        <Button label="Fern" kind="fern" icon={<Plus size={20} color={c.onAccent} />} onPress={() => toast("Fern pressed")} />
        <Button label="Ghost" kind="ghost" />
        <Button label="Delete routine" kind="danger" onPress={() => confirmDestructive({ title: "Delete this routine?", message: "Past workouts keep their data.", action: "Delete routine", onConfirm: () => toast("Deleted") })} />
        <Button label="Loading" loading />
        <IconButton icon={Barbell} label="Barbell" tone="filled" />
        <IconButton icon={Trash} label="Delete" onPress={() => toast("Deleted set", () => toast("Restored"))} />
      </View>
      <SectionHeader title="Selection" />
      <Segmented value={seg} onChange={setSeg} options={[{ value: "week", label: "Week" }, { value: "month", label: "Month" }, { value: "year", label: "Year" }]} />
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Chip label="Chest" selected={chip} onPress={() => setChip(!chip)} />
        <Chip label="Back" selected={!chip} onPress={() => setChip(!chip)} />
      </View>
      <TextField label="Exercise name" placeholder="Bench press" value={name} onChangeText={setName} />
      <SearchField value={name} onChangeText={setName} placeholder="Search exercises" />
      <NavGroup title="Rows">
        <NavItem title="Goes somewhere" onPress={() => {}} />
        <MenuRow label="Does something" value="Now" icon={Barbell} onPress={() => toast("Done")} />
        <Switch2 label="On or off" value={chip} onChange={setChip} />
        <Stepper label="Weeks" value={String(n)} onMinus={() => setN(n - 1)} onPlus={() => setN(n + 1)} />
        <MenuRow label="Destroys something" icon={Trash} danger onPress={() => {}} />
      </NavGroup>
      <SectionHeader title="Data" />
      <View style={{ flexDirection: "row", gap: 12 }}>
        <StatTile label="Volume" value="12.4" unit="t" basis="vs last 12 wk" delta={<DeltaChip delta={8} noise={3} unit="%" basis="vs last 12 wk" />} />
        <StatTile label="Best e1RM" value="112" unit="kg" basis="vs last 12 wk" delta={<DeltaChip delta={-6} noise={2} unit="%" basis="vs last 12 wk" goodDirection="up" />} />
      </View>
      <Card padded={false} style={{ paddingHorizontal: 16 }}>
        <SparkRow title="Bench press" sub="3 × 5 @ 100 kg" points={[90, 92, 95, 94, 98, 100]} value="100 kg" delta={<DeltaChip delta={2} noise={3} basis="vs last 12 wk" />} />
        <SparkRow title="Squat" sub="Last: 5 days ago" points={[120, 118, 122, 125, 124, 130]} value="130 kg" />
        <Row title="Plain row" sub={today.data ? "engine ok (fake)" : "engine missing"} />
      </Card>
      <SectionHeader title="Feedback" />
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Button label="Sheet" kind="ghost" onPress={() => setSheet(true)} />
        <Button label="Dialog" kind="ghost" onPress={() => setDialog(true)} />
        <Button label="Toast" kind="ghost" onPress={() => toast("Set logged", () => {})} />
        <Button label="Session modal" kind="ghost" onPress={() => router.push("/session")} />
      </View>
      <Skeleton height={20} width="60%" />
      <Skeleton height={64} />
      <EmptyState icon={Barbell} title="Nothing logged yet" body="Start a workout and it shows up here." action="Start" />
      <Sheet visible={sheet} onClose={() => setSheet(false)} title="Sheet title" footer={<Button label="Save" full onPress={() => setSheet(false)} />}>
        <Text tone="secondary">Bottom sheet content. X, a tap outside or a swipe down on the title closes it.</Text>
        <Button label="Delete" kind="danger" full onPress={() => confirmDestructive({ title: "Above the sheet?", action: "Delete", onConfirm: () => setSheet(false) })} />
      </Sheet>
      <Dialog visible={dialog} onClose={() => setDialog(false)} title="Delete this set?" body="You can undo from the toast." confirm="Delete" danger onConfirm={() => toast("Deleted", () => {})} />
    </Screen>
  );
}
