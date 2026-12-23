"use no memo";
import { useLocalSearchParams, useRouter } from "expo-router";
import { DotsThree, Plus } from "phosphor-react-native";
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "../../theme";
import { Button, Header, IconButton } from "../../ui";
import { LibraryList } from "../library/LibraryList";
import { SegBar } from "./SegBar";
import { ProgramsList } from "./Programs";
import { RoutinesList } from "./RoutinesList";

type Seg = "programs" | "routines" | "library";

/** Plan tab: title with + and options, then Routines / Programs / Library. Each list starts right under the tabs. */
export function PlanScreen() {
  const { c } = useTheme();
  const router = useRouter();
  // The segment lives in the URL (?s=), so a link such as You > Exercises opens its own list.
  const { s } = useLocalSearchParams<{ s?: string }>();
  const seg: Seg = s === "programs" || s === "library" ? s : "routines";
  const setSeg = (v: Seg) => router.setParams({ s: v });
  const [menu, setMenu] = useState(false);
  const closeMenu = () => setMenu(false);
  const [reorder, setReorder] = useState(false);
  const newThing = seg === "routines" ? { testID: "routine-new", label: "New routine", to: "/routines/new" as const }
    : seg === "library" ? { testID: "exercise-create", label: "New exercise", to: "/exercises/edit" as const }
    : { testID: "program-new", label: "Build my program", to: "/programs/build" as const };
  return (
    <View testID="screen-plan" style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title="Plan" right={reorder && seg === "routines" ? <Button testID="routine-reorder-done" label="Done" kind="ghost" onPress={() => setReorder(false)} /> : <>
        {seg === "programs" ? null : <IconButton testID={seg === "routines" ? "routines-more" : "library-menu"} icon={DotsThree} label={seg === "routines" ? "More routine actions" : "Library options"} onPress={() => setMenu(true)} />}
        <IconButton testID={newThing.testID} icon={Plus} tone="filled" label={newThing.label} onPress={() => router.push(newThing.to)} />
      </>} />
      <View style={{ paddingHorizontal: 20, paddingBottom: 8 }}>
        <SegBar prefix="plan-segment" value={seg} onChange={(v) => { setMenu(false); setReorder(false); setSeg(v); }} options={[{ value: "routines", label: "Routines" }, { value: "programs", label: "Programs" }, { value: "library", label: "Library" }]} />
      </View>
      {seg === "routines" ? <RoutinesList more={menu} onCloseMore={closeMenu} reorder={reorder} onReorder={() => setReorder(true)} /> : null}
      {seg === "library" ? <LibraryList menu={menu} onCloseMenu={closeMenu} /> : null}
      {seg === "programs" ? <ProgramsList /> : null}
    </View>
  );
}
