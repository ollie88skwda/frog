"use no memo";
import { count } from "../history/format";
import { useRouter } from "expo-router";
import { CaretDown, CaretRight, DotsThree, Play } from "phosphor-react-native";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useCall, useEngine, type Id, type RoutineFolder, type RoutineListItem } from "../../engine";
import { TAB_BAR_CLEAR, edge, radius, useTheme } from "../../theme";
import { ImportLink } from "../history/ImportLink";
import { Button, confirmDestructive, EmptyState, IconButton, ListName, MenuRow, NavGroup, NavItem, Sheet, Text, TextField, useToast } from "../../ui";
import { DragList } from "./DragList";
import { ago } from "./format";
import { useAttempt } from "./parts";
import { useStartFromPlan } from "./start";

export function RoutinesList({ more, onCloseMore, reorder, onReorder }: { more: boolean; onCloseMore: () => void; /** drag mode; the header shows Done */ reorder: boolean; onReorder: () => void }) {
  const { c } = useTheme();
  const router = useRouter();
  const call = useCall();
  const toast = useToast();
  const attempt = useAttempt();
  const start = useStartFromPlan();
  const routines = useEngine("routine.list", {}).data ?? [];
  const folders = useEngine("routine.folders", {}).data ?? [];
  const prog = useEngine("program.active", {}).data ?? null;
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState<RoutineListItem | null>(null);
  const [moving, setMoving] = useState<RoutineListItem | null>(null);
  const [folderMenu, setFolderMenu] = useState<RoutineFolder | null>(null);
  const [newFolder, setNewFolder] = useState(false);
  const [renaming, setRenaming] = useState<RoutineFolder | null>(null);
  const [name, setName] = useState("");
  const [moveAfter, setMoveAfter] = useState<Id | null>(null);

  const startRename = (f: RoutineFolder) => { setName(f.name); setRenaming(f); setFolderMenu(null); };
  const deleteRoutine = (r: RoutineListItem) => confirmDestructive({
    title: "Delete routine?", message: `"${r.routine.name}" will be removed. Past workouts keep their data.`, action: "Delete routine",
    onConfirm: () => { if (attempt(() => (call("routine.delete", { routineId: r.routine.id }), true), "Couldn't delete the routine.")) toast("Routine deleted"); },
  });
  const deleteFolder = (f: RoutineFolder) => confirmDestructive({
    title: "Delete folder?", message: "Its routines move to No folder.", action: "Delete folder",
    onConfirm: () => { attempt(() => call("routine.deleteFolder", { id: f.id }), "Couldn't delete the folder."); },
  });
  const newFolderSheet = (move: Id | null) => { setName(""); setMoveAfter(move); setNewFolder(true); };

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
    <View key={r.routine.id} style={{ borderRadius: radius.lg, borderWidth: edge, borderColor: c.border, backgroundColor: c.surface, padding: 12, gap: 8, marginBottom: 8 }}>
      <Pressable testID={`routine-row-${r.routine.id}`} accessibilityRole="button" accessibilityLabel={`${r.routine.name}, ${r.exerciseCount} exercises`} onPress={() => router.push(`/routines/${r.routine.id}`)}
        style={({ pressed }) => [{ minHeight: 48, padding: 4, borderRadius: radius.sm, justifyContent: "center", gap: 4 }, pressed && { backgroundColor: c.hover }]}>
        <ListName>{r.routine.name}</ListName>
        <Text variant="label" tone="secondary" weight="regular">{count(r.exerciseCount, "exercise")} · {count(r.setCount, "set")} · {ago(r.lastPerformedAt)}</Text>
      </Pressable>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button testID={`routine-start-${r.routine.id}`} label="Start" accessibilityLabel={`Start ${r.routine.name}`} kind="ghost" icon={<Play size={18} color={c.text} weight="fill" />} onPress={() => start(r.routine.id)} style={{ flex: 1 }} />
        <IconButton testID={`routine-menu-${r.routine.id}`} icon={DotsThree} label={`${r.routine.name} options`} onPress={() => setMenu(r)} />
      </View>
    </View>
  );

  return (
    <>
      <ScrollView testID="screen-plan-scroll" contentContainerStyle={{ paddingTop: 4, paddingHorizontal: 20, paddingBottom: 32 + TAB_BAR_CLEAR, gap: 8 }}>
        {!reorder && !prog ? (
          <NavGroup><NavItem testID="plan-build-btn" title="Build my program" sub="Pick how you train. Takes a minute." onPress={() => router.push("/programs/build")} /></NavGroup>
        ) : null}
        {!reorder && prog && !folders.some((f) => f.id === prog.folderId) ? <NavGroup><NavItem testID="plan-trainer-btn" title="My program" onPress={() => router.push("/trainer")} /></NavGroup> : null}
        {reorder ? (
          <View testID="routine-reorder" style={{ gap: 8 }}>
            {folders.length > 1 ? (
              <View>
                <Text variant="label" tone="secondary" weight="semibold" style={{ minHeight: 32 }}>Folders</Text>
                <DragList testPrefix="reorder-folder" items={folders.map((f) => ({ key: f.id, f }))} render={(it) => <Text variant="bodyStrong" style={{ paddingLeft: 12, flex: 1 }} numberOfLines={2}>{it.f.name}</Text>}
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
                    render={(it) => <Text variant="bodyStrong" style={{ paddingLeft: 12, flex: 1 }} numberOfLines={2}>{it.r.routine.name}</Text>}
                    onReorder={(ids) => attempt(() => call("routine.reorder", { ids }))} />
                </View>
              );
            })}
          </View>
        ) : null}
        {!reorder && routines.length === 0 && folders.length === 0 ? (
          <>
          <EmptyState title="No routines yet" body="Build one to start each workout with your exercises ready." action="Build a routine" onAction={() => router.push("/routines/new")} />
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
                  <View style={{ flex: 1 }}>
                    <Text variant="heading" numberOfLines={2} style={{ flexShrink: 1 }}>{f.name}</Text>
                    {prog?.folderId === f.id ? <Text variant="caption" tone="accent" weight="semibold">Current program</Text> : null}
                  </View>
                  <Text variant="label" tone="secondary" style={{ paddingRight: 12 }}>{list.length}</Text>
                </Pressable>
                <IconButton testID={`folder-menu-${f.id}`} icon={DotsThree} label={`${f.name} folder options`} onPress={() => setFolderMenu(f)} />
              </View>
              {prog?.folderId === f.id ? <NavGroup><NavItem testID="plan-trainer-btn" title="My program" onPress={() => router.push("/trainer")} /></NavGroup> : null}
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

      <Sheet scroll visible={more} onClose={onCloseMore} title="Routines">
        <MenuRow testID="routines-menu-folder" label="New folder" onPress={() => { onCloseMore(); newFolderSheet(null); }} />
        <MenuRow testID="routines-menu-reorder" label="Reorder" sub="Drag routines and folders" onPress={() => { onCloseMore(); onReorder(); }} />
      </Sheet>
      <Sheet scroll visible={!!menu} onClose={() => setMenu(null)} title={menuName}>
        <MenuRow testID="routine-menu-edit" label="Edit" onPress={() => { setMenu(null); if (menuId) router.push(`/routines/${menuId}`); }} />
        <MenuRow testID="routine-menu-duplicate" label="Duplicate" onPress={() => { setMenu(null); if (menuId) attempt(() => call("routine.duplicate", { routineId: menuId }), "Couldn't duplicate."); }} />
        <MenuRow testID="routine-menu-move" label="Move to folder" onPress={() => { setMoving(menu); setMenu(null); }} />
        <MenuRow testID="routine-menu-delete" label="Delete routine" danger onPress={() => { const r = menu!; setMenu(null); deleteRoutine(r); }} />
      </Sheet>
      <Sheet scroll visible={!!moving} onClose={() => setMoving(null)} title={moving?.routine ? `Move "${moving.routine.name}"` : undefined}>
        <MenuRow label="No folder" selected={!moving || moving?.routine?.folderId == null} onPress={() => { const mid = moving?.routine?.id; setMoving(null); if (mid) attempt(() => call("routine.move", { routineId: mid, folderId: null })); }} />
        {folders.map((f) => (
          <MenuRow key={f.id} label={f.name} selected={!!moving && moving?.routine?.folderId === f.id} onPress={() => { const mid = moving?.routine?.id; setMoving(null); if (mid) attempt(() => call("routine.move", { routineId: mid, folderId: f.id })); }} />
        ))}
        <MenuRow testID="move-new-folder" label="New folder…" onPress={() => { const mid = moving?.routine?.id ?? null; setMoving(null); newFolderSheet(mid); }} />
      </Sheet>
      <Sheet scroll visible={!!folderMenu} onClose={() => setFolderMenu(null)} title={folderMenu?.name}>
        <MenuRow testID="folder-menu-new-routine" label="New routine here" onPress={() => { if (!folderMenu) return; const fid = folderMenu.id; setFolderMenu(null); router.push({ pathname: "/routines/[id]", params: { id: "new", folder: fid } }); }} />
        <MenuRow testID="folder-menu-rename" label="Rename folder" onPress={() => { if (folderMenu) startRename(folderMenu); }} />
        <MenuRow testID="folder-menu-delete" label="Delete folder" danger onPress={() => { if (!folderMenu) return; const f = folderMenu; setFolderMenu(null); deleteFolder(f); }} />
      </Sheet>
      <NameSheet visible={newFolder} title="New folder" value={name} onChange={setName} confirm="Create folder" testID="folder-name-input" confirmID="folder-create-btn" onClose={() => setNewFolder(false)}
        onSubmit={() => {
          attempt(() => {
            const f = call("routine.createFolder", { name: name.trim() });
            if (moveAfter) call("routine.move", { routineId: moveAfter, folderId: f.id });
          });
          setNewFolder(false);
        }} />
      <NameSheet visible={!!renaming} title="Rename folder" value={name} onChange={setName} confirm="Save name" testID="folder-rename-input" confirmID="folder-rename-btn" onClose={() => setRenaming(null)}
        onSubmit={() => { const fid = renaming?.id; if (fid) attempt(() => call("routine.renameFolder", { id: fid, name: name.trim() })); setRenaming(null); }} />
    </>
  );
}

function NameSheet({ visible, title, value, onChange, confirm, onSubmit, onClose, testID, confirmID }: {
  visible: boolean; title: string; value: string; onChange: (v: string) => void; confirm: string; onSubmit: () => void; onClose: () => void; testID: string; confirmID: string;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title} footer={<Button testID={confirmID} label={confirm} disabled={!value.trim()} onPress={onSubmit} full />}>
      <TextField testID={testID} label="Folder name" value={value} onChangeText={onChange} autoFocus returnKeyType="done" onSubmitEditing={() => value.trim() && onSubmit()} />
    </Sheet>
  );
}
