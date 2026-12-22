import type { Routine, RoutineFolder } from "@frog/core";
import {
  Barbell,
  CaretDown,
  CaretRight,
  Copy,
  DotsThree,
  Folder,
  FolderPlus,
  PencilSimple,
  Play,
  Plus,
  SlidersHorizontal,
  Trash,
} from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ImportWorkoutsLink } from "@/components/import-workouts-link";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { QueryState } from "@/components/ui/query-state";
import { useActiveProgram } from "@/lib/program-queries";
import { userFacingRepoError } from "@/lib/repo-error";
import {
  formatRoutineSummary,
  type RoutineSummary,
  useCreateRoutineFolder,
  useDeleteRoutine,
  useDeleteRoutineFolder,
  useDuplicateRoutine,
  useMoveRoutine,
  useRenameRoutineFolder,
  useRoutineFolders,
  useRoutineSummaries,
  useRoutines,
} from "@/lib/routine-queries";
import { useStartRoutineSession } from "@/lib/start-session";
import { cn } from "@/lib/utils";
import { useVoice } from "@/lib/voice";

// Plan › Routines. The active program is the first group and carries its own
// actions (change it, coach settings); every other folder follows. A card opens
// its routine; Start stays one tap away.

export default function RoutinesScreen() {
  const navigate = useNavigate();
  const { t } = useVoice();
  const foldersQ = useRoutineFolders();
  const routinesQ = useRoutines();
  const activeProgram = useActiveProgram();
  const programFolderId = activeProgram.data?.folderId;
  // The program you are on comes first; the rest keep their order.
  const folders = useMemo(
    () =>
      [...(foldersQ.data ?? [])].sort(
        (a, b) =>
          Number(b.id === programFolderId) - Number(a.id === programFolderId),
      ),
    [foldersQ.data, programFolderId],
  );
  const routines = routinesQ.data ?? [];
  const isError = foldersQ.isLoadingError || routinesQ.isLoadingError;
  const isLoading = !isError && (foldersQ.isPending || routinesQ.isPending);
  const summaries = useRoutineSummaries(routines);
  const createFolder = useCreateRoutineFolder();
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [folderName, setFolderName] = useState("");

  const byFolder = useMemo(() => {
    const map = new Map<string | null, Routine[]>();
    for (const r of routines) {
      const key = r.folderId;
      map.set(key, [...(map.get(key) ?? []), r]);
    }
    return map;
  }, [routines]);

  const unfiled = byFolder.get(null) ?? [];

  return (
    <div className="px-4 pt-2 pb-6">
      <h1 className="sr-only">Routines</h1>
      <div className="flex items-center gap-2">
        <Button
          variant="primary"
          size="lg"
          className="flex-1"
          onClick={() => navigate("/routines/new")}
          data-testid="new-routine-btn"
        >
          <Plus className="size-4" /> New routine
        </Button>
        <Button
          variant="outline"
          size="icon-lg"
          title="New folder"
          onClick={() => setNewFolderOpen(true)}
          data-testid="new-folder-btn"
        >
          <FolderPlus className="size-5" />
        </Button>
      </div>

      {/* Folders */}
      <QueryState
        isLoading={isLoading}
        isError={isError}
        error={foldersQ.error ?? routinesQ.error}
        onRetry={() => {
          void foldersQ.refetch();
          void routinesQ.refetch();
        }}
      >
        <div className="mt-4 flex flex-col gap-5">
          {!activeProgram.isPending && !activeProgram.data && (
            <section
              className="flex items-center gap-3 rounded-md bg-surface p-4"
              data-testid="plan-program-card"
            >
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-semibold">Pick how you train</h2>
                <p className="text-xs text-soft">
                  A few questions, then a full program.
                </p>
              </div>
              <Button
                variant="accent"
                onClick={() => navigate("/plan/build")}
                data-testid="plan-build-btn"
              >
                Build program
              </Button>
            </section>
          )}
          {folders.map((f) => (
            <FolderSection
              key={f.id}
              folder={f}
              routines={byFolder.get(f.id) ?? []}
              folders={folders}
              summaries={summaries}
              isProgram={programFolderId === f.id}
            />
          ))}

          {unfiled.length > 0 && (
            <div data-testid="unfiled-routines">
              {folders.length > 0 && (
                <p className="mb-2 text-2xs font-medium tracking-widest text-faint uppercase">
                  Other routines
                </p>
              )}
              <div className="flex flex-col gap-2">
                {unfiled.map((r) => (
                  <RoutineCard
                    key={r.id}
                    routine={r}
                    folders={folders}
                    summary={summaries.get(r.id)}
                  />
                ))}
              </div>
            </div>
          )}

          {routines.length === 0 && folders.length === 0 && (
            <div className="rounded-md bg-surface p-6 text-center">
              <p className="text-sm text-soft">
                {t(
                  "No routines yet. Build one to make every session start pre-filled.",
                  "The lab is empty. The frog is waiting.",
                )}
              </p>
              <Button
                variant="outline"
                className="mt-3"
                onClick={() => navigate("/routines/new")}
              >
                <Plus className="size-4" /> Create your first routine
              </Button>
            </div>
          )}
          <ImportWorkoutsLink />
        </div>
      </QueryState>

      <Dialog open={newFolderOpen} onOpenChange={setNewFolderOpen}>
        <DialogContent title="New folder">
          <Input
            placeholder="Folder name"
            value={folderName}
            onChange={(e) => setFolderName(e.target.value)}
            autoFocus
            data-testid="folder-name-input"
            onKeyDown={(e) => {
              if (e.key === "Enter" && folderName.trim()) {
                createFolder.mutate(folderName.trim());
                setFolderName("");
                setNewFolderOpen(false);
              }
            }}
          />
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setNewFolderOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!folderName.trim()}
              onClick={() => {
                createFolder.mutate(folderName.trim());
                setFolderName("");
                setNewFolderOpen(false);
              }}
              data-testid="folder-create-btn"
            >
              Create
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FolderSection({
  folder,
  routines,
  folders,
  summaries,
  isProgram,
}: {
  folder: RoutineFolder;
  routines: Routine[];
  folders: RoutineFolder[];
  summaries: Map<string, RoutineSummary>;
  isProgram: boolean;
}) {
  const { t } = useVoice();
  const [open, setOpen] = useState(true);
  const navigate = useNavigate();
  const [renaming, setRenaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [name, setName] = useState(folder.name);
  const rename = useRenameRoutineFolder();
  const del = useDeleteRoutineFolder();

  return (
    <div
      data-testid={`folder-${folder.name}`}
      data-program={isProgram ? "true" : undefined}
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-sm px-1 text-left hover:bg-surface-2"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
        >
          {open ? (
            <CaretDown className="size-4 text-faint" />
          ) : (
            <CaretRight className="size-4 text-faint" />
          )}
          <span className="line-clamp-2 min-w-0 text-sm font-semibold">
            {folder.name}
          </span>
          <span className="num text-2xs text-faint">{routines.length}</span>
          {isProgram && (
            <span className="inline-flex h-5 items-center rounded-xs bg-accent-soft px-2 text-2xs font-semibold text-accent-ink">
              Your program
            </span>
          )}
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton title={`${folder.name} options`}>
              <DotsThree className="size-5" weight="bold" />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56">
            {isProgram && (
              <>
                <DropdownMenuItem
                  onSelect={() => navigate("/programs/edit")}
                  data-testid="program-edit-menu"
                >
                  <SlidersHorizontal className="size-4 text-soft" />
                  Change program
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => navigate("/trainer")}
                  data-testid="program-coach-menu"
                >
                  <Barbell className="size-4 text-soft" />
                  Weights and progress
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuItem onSelect={() => setRenaming(true)}>
              <PencilSimple className="size-4 text-soft" />
              Rename folder
            </DropdownMenuItem>
            <DropdownMenuItem danger onSelect={() => setConfirmDelete(true)}>
              <Trash className="size-4" />
              Delete folder
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete folder “${folder.name}”?`}
        description="Its routines stay (unfiled)."
        confirmLabel="Delete folder"
        onConfirm={() => del.mutate(folder.id)}
      />
      {renaming && (
        <div className="mt-1 flex gap-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-11 flex-1"
            autoFocus
          />
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              if (name.trim())
                rename.mutate({ id: folder.id, name: name.trim() });
              setRenaming(false);
            }}
          >
            Save
          </Button>
        </div>
      )}

      {open && (
        <div className="mt-1 flex flex-col gap-2">
          {routines.map((r) => (
            <RoutineCard
              key={r.id}
              routine={r}
              folders={folders}
              summary={summaries.get(r.id)}
            />
          ))}
          {routines.length === 0 && (
            <p className="text-xs text-faint">
              {t("Empty folder", "Empty. The frog checked.")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function RoutineCard({
  routine,
  folders,
  summary,
}: {
  routine: Routine;
  folders: RoutineFolder[];
  summary?: RoutineSummary;
}) {
  const navigate = useNavigate();
  const start = useStartRoutineSession();
  const [moveOpen, setMoveOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [startingR, setStartingR] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const duplicate = useDuplicateRoutine();
  const move = useMoveRoutine();
  const del = useDeleteRoutine();

  async function startRoutine() {
    if (startingR) return;
    setStartingR(true);
    setStartError(null);
    try {
      const session = await start(routine.id);
      navigate(`/session/${session.id}`);
    } catch (e) {
      setStartError(userFacingRepoError(e));
    } finally {
      setStartingR(false);
    }
  }

  return (
    <div
      className="flex flex-wrap items-center gap-2 rounded-md bg-surface p-2"
      data-testid={`routine-card-${routine.name}`}
    >
      <Link
        to={`/routines/${routine.id}/edit`}
        aria-label={`Open ${routine.name}`}
        className="flex min-h-14 min-w-0 flex-1 flex-col justify-center rounded-sm px-2 py-1 transition-colors duration-150 hover:bg-surface-hover"
        data-testid={`routine-open-${routine.name}`}
      >
        <span className="line-clamp-2 text-sm font-medium">{routine.name}</span>
        {summary && (
          <span
            className="num text-xs text-soft"
            data-testid={`routine-summary-${routine.name}`}
          >
            {formatRoutineSummary(summary)}
          </span>
        )}
        {routine.description && (
          <span className="truncate text-xs text-soft">
            {routine.description}
          </span>
        )}
      </Link>
      <Button
        variant="outline"
        size="sm"
        disabled={startingR}
        onClick={() => void startRoutine()}
        data-testid={`routine-start-${routine.name}`}
      >
        <Play className="size-4" /> {startingR ? "Starting…" : "Start"}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
            title={`${routine.name} options`}
            data-testid={`routine-menu-${routine.name}`}
          >
            <DotsThree className="size-5" weight="bold" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          className="w-56"
          data-testid={`routine-menu-${routine.name}-popup`}
        >
          <DropdownMenuItem
            onSelect={() => navigate(`/routines/${routine.id}/edit`)}
          >
            <PencilSimple className="size-4 text-soft" />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => duplicate.mutate(routine.id)}>
            <Copy className="size-4 text-soft" />
            Duplicate
          </DropdownMenuItem>
          {folders.length > 0 && (
            <DropdownMenuItem onSelect={() => setMoveOpen(true)}>
              <Folder className="size-4 text-soft" />
              Move to folder
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            danger
            onSelect={() => setConfirmDelete(true)}
            data-testid={`routine-delete-${routine.name}`}
          >
            <Trash className="size-4" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {startError && (
        <p role="alert" className="w-full px-2 text-xs text-neg">
          Workout not started. {startError}
        </p>
      )}
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete routine “${routine.name}”?`}
        confirmLabel="Delete routine"
        onConfirm={() => del.mutate(routine.id)}
      />
      <Dialog open={moveOpen} onOpenChange={setMoveOpen}>
        <DialogContent title={`Move “${routine.name}”`}>
          <div className="mt-2 flex flex-col gap-1">
            <button
              type="button"
              className="flex h-11 items-center rounded-sm px-2 text-left text-sm hover:bg-surface-2"
              onClick={() => {
                move.mutate({ routineId: routine.id, folderId: null });
                setMoveOpen(false);
              }}
            >
              No folder
            </button>
            {folders.map((f) => (
              <button
                key={f.id}
                type="button"
                className={cn(
                  "flex h-11 items-center gap-2 rounded-sm px-2 text-left text-sm hover:bg-surface-2",
                  f.id === routine.folderId && "text-accent-ink",
                )}
                onClick={() => {
                  move.mutate({ routineId: routine.id, folderId: f.id });
                  setMoveOpen(false);
                }}
              >
                <Folder className="size-4 text-faint" /> {f.name}
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
