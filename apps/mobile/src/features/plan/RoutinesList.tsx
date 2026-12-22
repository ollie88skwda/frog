"use no memo";
import { count } from "../history/format";
import { useRouter } from "expo-router";
import { CaretDown, CaretRight, DotsThree, FolderSimple, Play } from "phosphor-react-native";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { useCall, useEngine, type Id, type RoutineFolder, type RoutineListItem } from "../../engine";
import { TAB_BAR_CLEAR, useTheme } from "../../theme";
import { ImportLink } from "../history/ImportLink";
import { Button, Dialog, EmptyState, IconButton, Sheet, Text, TextField, useToast } from "../../ui";
import { DragList } from "./DragList";
import { ago } from "./format";
import { MenuRow, useAttempt } from "./parts";

export function useStartRoutine() {
  const call = useCall();
  const router = useRouter();
  const attempt = useAttempt();
  return (routineId: Id) => {
    const s = attempt(() => call("session.startFromRoutine", { routineId }), "Couldn't start.");
    if (s) router.push({ pathname: "/session", params: { id: s.id } });
  };
}

function LinkRow({ title, sub, onPress, testID }: { title: string; sub?: string; onPress: () => void; testID: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: pressed ? c.hover : c.surface })}>
      <View style={{ flex: 1 }}>
        <Text variant="label" weight="semibold">{title}</Text>
        {sub ? <Text variant="caption" tone="secondary">{sub}</Text> : null}
      </View>
      <CaretRight size={18} color={c.text2} />
    </Pressable>
  );
}

export function RoutinesList({ more, onCloseMore }: { more: boolean; onCloseMore: () => void }) {
  const { c } = useTheme();
  const router = useRouter();
  const call = useCall();
  const toast = useToast();
  const attempt = useAttempt();
  const start = useStartRoutine();
  const routines = useEngine("routine.list", {}).data ?? [];
  const folders = useEngine("routine.folders", {}).data ?? [];
  const prog = useEngine("program.active", {}).data ?? null;
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState<RoutineListItem | null>(null);
  const [moving, setMoving] = useState<RoutineListItem | null>(null);
  const [delR, setDelR] = useState<RoutineListItem | null>(null);
  const [folderMenu, setFolderMenu] = useState<RoutineFolder | null>(null);
  const [newFolder, setNewFolder] = useState(false);
  const [renaming, setRenaming] = useState<RoutineFolder | null>(null);
  const [delF, setDelF] = useState<RoutineFolder | null>(null);
  const [name, setName] = useState("");
  const [reorder, setReorder] = useState(false);
  const { width, fontScale } = useWindowDimensions();
  const rowRoom = width - 40 - 24 - 104; // page padding, row padding, the two buttons

  const menuId = menu?.routine?.id;
  const menuName = menu?.routine?.name;
  const byFolder = useMemo(() => {
    const m = new Map<string | null, RoutineListItem[]>();
    for (const r of routines) if (r?.routine) m.set(r.routine.folderId, [...(m.get(r.routine.folderId) ?? []), r]);
    return m;
  }, [routines]);
  const loose = byFolder.get(null) ?? [];
  // The active program leads; the rest keep their own order.
  const ordered = [...folders.filter((f) => f.id === prog?.folderId), ...folders.filter((f) => f.id !== prog?.folderId)];

  const row = (r: RoutineListItem) => !r?.routine ? null : (
    <View key={r.routine.id} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Pressable testID={`routine-row-${r.routine.id}`} accessibilityRole="button" accessibilityLabel={`${r.routine.name}, ${r.exerciseCount} exercises`} onPress={() => router.push(`/routines/${r.routine.id}`)}
        style={({ pressed }) => [{ flex: 1, minHeight: 64, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, justifyContent: "center" }, pressed && { backgroundColor: c.hover }]}>
        <Text variant="bodyStrong" wordWidth={rowRoom} numberOfLines={1}>{r.routine.name}</Text>
        <Text variant="label" tone="secondary" wordWidth={rowRoom} numberOfLines={1}>{count(r.exerciseCount, "lift")} · {count(r.setCount, "set")} · {ago(r.lastPerformedAt)}</Text>
        {r.exerciseNames.length ? <Text variant="caption" tone="secondary" wordWidth={rowRoom} numberOfLines={1}>{r.exerciseNames.join(", ")}</Text> : null}
      </Pressable>
      <IconButton testID={`routine-start-${r.routine.id}`} icon={Play} label={`Start ${r.routine.name}`} tone="filled" onPress={() => start(r.routine.id)} />
      <IconButton testID={`routine-menu-${r.routine.id}`} icon={DotsThree} label={`${r.routine.name} options`} onPress={() => setMenu(r)} />
    </View>
  );

  return (
    <>
      <ScrollView testID="screen-plan-scroll" contentContainerStyle={{ paddingTop: 4, paddingHorizontal: 20, paddingBottom: 32 + TAB_BAR_CLEAR, gap: 8 }}>
        {reorder ? <View style={{ flexDirection: "row" }}><Button testID="routine-reorder-done" label="Done" kind="ink" onPress={() => setReorder(false)} /></View> : null}
        {!reorder && !prog ? (
          <LinkRow testID="plan-build-btn" title="Build my program" sub="Pick how you train. Takes a minute." onPress={() => router.push("/programs/build")} />
        ) : null}
        {!reorder && prog && !folders.some((f) => f.id === prog.folderId) ? <LinkRow testID="plan-trainer-btn" title="Program and progression" onPress={() => router.push("/trainer")} /> : null}
        {reorder ? (
          <View testID="routine-reorder" style={{ gap: 8 }}>
            {folders.length > 1 ? (
              <View>
                <Text variant="label" tone="secondary" weight="semibold" style={{ minHeight: 32 }}>Folders</Text>
                <DragList testPrefix="reorder-folder" items={folders.map((f) => ({ key: f.id, f }))} render={(it) => <Text variant="bodyStrong" style={{ paddingLeft: 12 }} numberOfLines={1}>{it.f.name}</Text>}
                  onReorder={(ids) => attempt(() => call("routine.reorderFolders", { ids }))} />
              </View>
            ) : null}
            {[...folders.map((f) => ({ id: f.id as string | null, name: f.name })), { id: null, name: "No folder" }].map((g) => {
              const list = byFolder.get(g.id) ?? [];
              if (list.length < 2) return null;
              return (
                <View key={g.id ?? "none"}>
                  <Text variant="label" tone="secondary" weight="semibold" style={{ minHeight: 32 }}>{g.name}</Text>
                  <DragList testPrefix={`reorder-routine-${g.id ?? "none"}`} items={list.map((r) => ({ key: r.routine.id, r }))}
                    render={(it) => <Text variant="bodyStrong" style={{ paddingLeft: 12 }} numberOfLines={1}>{it.r.routine.name}</Text>}
                    onReorder={(ids) => attempt(() => call("routine.reorder", { ids }))} />
                </View>
              );
            })}
            <Text variant="caption" tone="secondary">Hold the handle, then drag.</Text>
          </View>
        ) : null}
        {!reorder && routines.length === 0 && folders.length === 0 ? (
          <>
          <EmptyState title="No routines yet" body="Build one to make every session start pre-filled." action="Build a routine" onAction={() => router.push("/routines/new")} />
          <ImportLink />
          </>
        ) : null}
        {!reorder ? ordered.map((f) => {
          const list = byFolder.get(f.id) ?? [];
          const closed = collapsed[f.id];
          return (
            <View key={f.id} testID={`folder-${f.id}`} style={{ marginTop: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Pressable testID={`folder-toggle-${f.id}`} accessibilityRole="button" accessibilityLabel={`${f.name}, ${list.length} routines`} accessibilityState={{ expanded: !closed }} onPress={() => setCollapsed((x) => ({ ...x, [f.id]: !closed }))}
                  style={{ flex: 1, minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8 }}>
                  {closed ? <CaretRight size={20} color={c.text2} /> : <CaretDown size={20} color={c.text2} />}
                  {/* at the accessibility sizes the tag goes under the name, which needs the whole line */}
                  <View style={fontScale > 1.35 ? { flex: 1 } : { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text variant="heading" wordWidth={rowRoom} numberOfLines={1} style={{ flexShrink: 1 }}>{f.name}</Text>
                    {prog?.folderId === f.id ? <Text variant="caption" tone="accent" weight="semibold">PROGRAM</Text> : null}
                  </View>
                  <Text variant="label" tone="secondary">{list.length}</Text>
                </Pressable>
                <IconButton testID={`folder-menu-${f.id}`} icon={DotsThree} label={`${f.name} folder options`} onPress={() => setFolderMenu(f)} />
              </View>
              {prog?.folderId === f.id ? <LinkRow testID="plan-trainer-btn" title="Program and progression" onPress={() => router.push("/trainer")} /> : null}
              {!closed ? (list.length ? list.map(row) : <Text tone="secondary" style={{ paddingVertical: 8, paddingHorizontal: 12 }}>Empty folder</Text>) : null}
            </View>
          );
        }) : null}
        {!reorder && loose.length > 0 ? (
          <View style={{ marginTop: 8 }}>
            {folders.length > 0 ? <Text variant="label" tone="secondary" style={{ minHeight: 32 }}>No folder</Text> : null}
            {loose.map(row)}
          </View>
        ) : null}
      </ScrollView>

      <Sheet visible={more} onClose={onCloseMore} title="Routines">
        <MenuRow testID="routines-menu-folder" label="New folder" onPress={() => { onCloseMore(); setName(""); setNewFolder(true); }} />
        <MenuRow testID="routines-menu-reorder" label="Reorder" sub="Drag routines and folders" onPress={() => { onCloseMore(); setReorder(true); }} />
      </Sheet>
      <Sheet visible={!!menu} onClose={() => setMenu(null)} title={menuName}>
        <MenuRow testID="routine-menu-edit" label="Edit" onPress={() => { setMenu(null); if (menuId) router.push(`/routines/${menuId}`); }} />
        <MenuRow testID="routine-menu-duplicate" label="Duplicate" onPress={() => { setMenu(null); if (menuId) attempt(() => call("routine.duplicate", { routineId: menuId }), "Couldn't duplicate."); }} />
        <MenuRow testID="routine-menu-move" label="Move to folder" onPress={() => { setMoving(menu); setMenu(null); }} />
        <MenuRow testID="routine-menu-delete" label="Delete" danger onPress={() => { setDelR(menu); setMenu(null); }} />
      </Sheet>
      <Sheet visible={!!moving} onClose={() => setMoving(null)} title={moving?.routine ? `Move "${moving?.routine?.name}"` : undefined}>
        <MenuRow label="No folder" selected={!moving || moving?.routine?.folderId == null} onPress={() => { const mid = moving?.routine?.id; setMoving(null); if (mid) attempt(() => call("routine.move", { routineId: mid, folderId: null })); }} />
        {folders.map((f) => (
          <MenuRow key={f.id} label={f.name} selected={!!moving && moving?.routine?.folderId === f.id} onPress={() => { const mid = moving?.routine?.id; setMoving(null); if (mid) attempt(() => call("routine.move", { routineId: mid, folderId: f.id })); }} />
        ))}
        {folders.length === 0 ? <Text tone="secondary">No folders yet. Make one first.</Text> : null}
      </Sheet>
      <Dialog visible={!!delR} onClose={() => setDelR(null)} title="Delete routine?" body={delR?.routine ? `"${delR?.routine?.name}" will be removed. Past sessions keep their data.` : undefined} confirm="Delete" danger
        onConfirm={() => { const did = delR?.routine?.id; if (did) attempt(() => call("routine.delete", { routineId: did })); toast("Routine deleted"); }} />
      <Sheet visible={!!folderMenu} onClose={() => setFolderMenu(null)} title={folderMenu?.name}>
        <MenuRow testID="folder-menu-rename" label="Rename folder" onPress={() => { setName(folderMenu?.name ?? ""); setRenaming(folderMenu); setFolderMenu(null); }} />
        <MenuRow testID="folder-menu-delete" label="Delete folder" danger onPress={() => { setDelF(folderMenu); setFolderMenu(null); }} />
      </Sheet>
      <Dialog visible={!!delF} onClose={() => setDelF(null)} title="Delete folder?" body="Routines inside are deleted with it." confirm="Delete" danger onConfirm={() => { const fid = delF?.id; if (fid) attempt(() => call("routine.deleteFolder", { id: fid })); }} />
      <NameSheet visible={newFolder} title="New folder" value={name} onChange={setName} confirm="Create" testID="folder-name-input" confirmID="folder-create-btn" onClose={() => setNewFolder(false)}
        onSubmit={() => { attempt(() => call("routine.createFolder", { name: name.trim() })); setNewFolder(false); }} />
      <NameSheet visible={!!renaming} title="Rename folder" value={name} onChange={setName} confirm="Save" testID="folder-rename-input" confirmID="folder-rename-btn" onClose={() => setRenaming(null)}
        onSubmit={() => { const fid = renaming?.id; if (fid) attempt(() => call("routine.renameFolder", { id: fid, name: name.trim() })); setRenaming(null); }} />
    </>
  );
}

function NameSheet({ visible, title, value, onChange, confirm, onSubmit, onClose, testID, confirmID }: {
  visible: boolean; title: string; value: string; onChange: (v: string) => void; confirm: string; onSubmit: () => void; onClose: () => void; testID: string; confirmID: string;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <TextField testID={testID} label="Folder name" value={value} onChangeText={onChange} autoFocus returnKeyType="done" onSubmitEditing={() => value.trim() && onSubmit()} />
      <Button testID={confirmID} label={confirm} disabled={!value.trim()} onPress={onSubmit} full />
    </Sheet>
  );
}
