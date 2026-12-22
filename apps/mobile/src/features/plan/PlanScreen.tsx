"use no memo";
import { useLocalSearchParams, useRouter } from "expo-router";
import { DotsThree, Plus } from "phosphor-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useTheme } from "../../theme";
import { Header, IconButton } from "../../ui";
import { LibraryList } from "../library/LibraryList";
import { SegBar } from "./SegBar";
import { ProgramsList } from "./Programs";
import { RoutinesList } from "./RoutinesList";

type Seg = "programs" | "routines" | "library";

/** Plan tab: title with + and options, then Routines / Programs / Library. Each list starts right under the tabs. */
export function PlanScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const [seg, setSeg] = useState<Seg>("routines");
  const { s } = useLocalSearchParams<{ s?: string }>();
  // A link such as You > Exercises opens its own list; clearing the param lets the same link work again.
  useEffect(() => { if (s === "routines" || s === "programs" || s === "library") { setSeg(s); router.setParams({ s: undefined }); } }, [s, router]);
  const [menu, setMenu] = useState(false);
  const closeMenu = () => setMenu(false);
  return (
    <View testID="screen-plan" style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title="Plan" right={seg === "programs" ? undefined : <>
        <IconButton testID={seg === "routines" ? "routines-more" : "library-menu"} icon={DotsThree} label={seg === "routines" ? "More routine actions" : "Library options"} onPress={() => setMenu(true)} />
        <IconButton testID={seg === "routines" ? "routine-new" : "exercise-create"} icon={Plus} tone="filled" label={seg === "routines" ? "New routine" : "New exercise"} onPress={() => router.push(seg === "routines" ? "/routines/new" : "/exercises/edit")} />
      </>} />
      <View style={{ paddingHorizontal: 20, paddingBottom: 8 }}>
        <SegBar prefix="plan-segment" value={seg} onChange={(v) => { setMenu(false); setSeg(v); }} options={[{ value: "routines", label: "Routines" }, { value: "programs", label: "Programs" }, { value: "library", label: "Library" }]} />
      </View>
      {seg === "routines" ? <RoutinesList more={menu} onCloseMore={closeMenu} /> : null}
      {seg === "library" ? <LibraryList menu={menu} onCloseMenu={closeMenu} /> : null}
      {seg === "programs" ? <ProgramsList /> : null}
    </View>
  );
}
