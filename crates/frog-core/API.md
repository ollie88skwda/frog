# frog-core engine API (WP0d, S1 freeze candidate)

Audience: screen builders (WP6–WP10), store/sync/view builders (WP1, WP3, WP4), bridge owner (WP5), widget (WP11).
Source of truth: `apps/mobile/src/engine/types.ts` (types, method map `EngineMethods`). Fake: `apps/mobile/src/engine/fake.ts` (same `Engine` interface). Inputs: `inventory.md` §4 (Repo), §2/§2b (screens), `plan-review.md` (B1, B2, M6, M7, M9, M13, M14), `sync-contract.md`.
Changes after the freeze go through the WP5 owner as a small PR; never edit the Swift bridge for a new method.

## 1. Wire shape

One JSON dispatch, so adding a method never touches Swift:

```
boot(argsJson)                      -> Envelope<BootInfo>      sync, never network
call(method, argsJson)              -> Envelope<T>             sync, local SQLite only
callAsync(method, argsJson)         -> Promise<Envelope<T>>    online-only (see §6)
syncRun(jwt)                        -> Promise<Envelope<SyncStatus>>   one push+pull cycle on a Rust thread
addListener("onChange" | "onSyncStatus", cb)
```

`Envelope<T> = {ok:true,value} | {ok:false,error:EngineError}`. The typed TS `Engine` wrapper (WP5, `src/engine/index.ts`) unwraps it and throws `EngineError`. Screens import only `Engine`/types (`useEngine` hook, WP5), never `FrogCore` native.

Conventions: ids uuid strings (client-generated, idempotency keys); times ms epoch; weights kg, distances m (conversion to display units is in the view models via `units`, and in `frog-domain`); local dates `YYYY-MM-DD`; absent == null; all deletes soft. View models are computed in Rust (frog-domain), so screens only render. Reads target < 4 ms p95 (session view < 10 ms) on 21k sets.

## 2. Boot without Clerk (B2)

1. `boot({dbDir, timeZone, firstWeekday})` is synchronous. It opens SQLite, runs migrations, imports the bundled seed, warms statements, returns `BootInfo{userId, hasLocalData, snapshotDone, pendingOps, warmupMs}` from `sync_meta`. It never waits on Clerk or network.
2. `userId != null && hasLocalData` -> render tabs immediately from `today.get`. Do not gate on Clerk `isLoaded`.
3. Clerk loads in parallel. Only `isLoaded && !isSignedIn` while online routes to auth (network errors never do). Offline cold launch works (check C-P2).
4. When Clerk gives a session: `auth.check({sub})`; if `mismatch` and `unpushedOps > 0` warn the user; `auth.signIn({sub})` wipes on mismatch. Then `syncRun(jwt)`.
5. `userId == null` (first launch/after wipe) -> auth screen; `hasLocalData` false.

## 3. User stamping (B1)

- Rust stores the owner in `sync_meta.userId`; every outbox op carries `userId` (stamp at write time).
- `syncRun(jwt)`: Rust decodes the JWT payload `sub` and requires `sub == sync_meta.userId` **and** `op.userId == sub` for every op before each push and pull. Mismatch -> sends nothing, returns state `auth_required`/error `USER_MISMATCH`; JS runs `auth.check` + wipe flow.
- JS passes a fresh token per `syncRun`; Rust asks again only on 401 (never holds the DB lock while waiting, M9). Token minting stays in JS (`getToken({template:"convex"})`), Rust never persists it.
- `auth.signOut{force}`: without `force`, if unpushed ops exist it fails with `kind:"human"`, `code:"INVALID_ARGS"`, `detail.unpushedOps=n`; UI shows "n changes not synced" and offers `syncRun` retry or `force:true`. With `force` (or no unpushed ops) it wipes DB, outbox, file cache and in-memory state, then re-imports the seed.

## 4. Change events and sync status

- `onChange` -> `ChangeEvent{seq, tables[], source: local|sync|widget|wipe}`. Fired after each commit (local write, pull apply, widget/intent write, wipe: `tables:["*"]`). `useEngine(method,args)` refetches when `tables` intersects `VIEW_TABLES[method]` (coalesced to one read per frame).
- `onSyncStatus` -> `SyncStatus{state, pendingOps, deadOps, lastPushAt, lastPullAt, snapshot{done,progress,label}, lastError}`. States: `idle | syncing | snapshot | offline | auth_required | error | signed_out`. `sync.status` reads it synchronously. Dead ops (5 failed batches) list via `sync.deadOps`; `sync.retryDead` / `sync.discardDead`. Snapshot is priority-ordered (M14): active session, recent sessions, routines, prefs first; `today.get` works as soon as those land.

## 5. Errors

Every failure is an `EngineError{code, op, message, kind, retrySafe, detail?, cause?, source?, next?}` (see types.ts). `kind`: `transient` (retry), `invalid` (fix input), `human` (user acts), `unknown` (outcome unknown; inspect before retry). Codes: NOT_BOOTED, NO_USER, USER_MISMATCH, AUTH_REQUIRED, UNKNOWN_METHOD, INVALID_ARGS, NOT_FOUND, PARENT_MISSING, UNIQUE_CONFLICT, READONLY_ROW, TYPE_LOCKED, OFFLINE_ONLY, NETWORK, SERVER_REJECTED, DB_ERROR, MIGRATION_FAILED, INTERNAL. Writes are idempotent by client id (`set.log` id, `session.addExercise` id, create inputs with `id`); retrying a write with the same id never duplicates. Rust diagnostics log redacted events locally; screens show `message` and the `next` hint.

### Workout start, edit and finish (`store/ops_session.rs`)

- One open workout: `session.start` / `session.startFromRoutine` (and reopening with `patch.endedAt: null`) fail with `SESSION_OPEN` and `detail.openSessionId`. A replay with the same `id` succeeds. Sync can still deliver two; `session.active` / `today.get` pick the newest-started, and nothing closes or deletes the other.
- `session.update` moving `startedAt` of a finished workout moves `endedAt` with it unless the patch has one. Future starts or ends and an end before the start are `INVALID_ARGS`.
- `session.finish` / `session.end` without `endedAt` keep a saved end, else use now, except for a workout entered for an earlier day (its local start date is before its local `createdAt` date and more than 6 h earlier): `END_REQUIRED`. `session.get` reports it as `finishNeedsEndedAt`.

## 6. Online-only methods (`callAsync`)

`media.put`, `media.putSessionPhoto`, `token.create`, `token.revoke`, `exercise.publish`, `account.delete` need the network/Clerk-minted token (file upload, plaintext token, publishing, account delete). Offline they fail with `OFFLINE_ONLY` (retrySafe). Decision M6: offline `exercise.create` always makes a **private** row; `exercise.publish` is a later online step. `media.put` / `media.putSessionPhoto` are local-first: the file is copied into the engine file cache, the row gets `local:<name>` (shown immediately via `media.url`, works offline), and the push of that row is held until the upload succeeds. Upload = `files:generateUploadUrl` -> POST bytes (HttpTransport `bodyFile`) -> `files:claim` -> row patched to the storage id; tried right away when a token is known, else retried on every `syncRun` (idempotent). Returns `{queued:true}` while pending. `media.fetch{path}` (callAsync) downloads a server photo from another device into the cache (`GET <site>/files/<id>`, `saveTo`); `media.url` then resolves it. `HttpRequest` gained optional `bodyFile`/`saveTo` (Swift URLSession uploadTask/downloadTask). `machineSetting` photos have no row to hold, so they upload immediately (online only).

## 7. Mapping: inventory §4 Repo methods -> engine calls (100%)

W = write (one SQLite txn: row(s) + outbox op(s) + onChange); R = read; A = async/online-only. "web screen need" notes where the view model replaces client-side assembly.

| Repo method | Engine method | Kind | Notes |
|---|---|---|---|
| `createExercise` | `exercise.create` (private) / `exercise.publish` | W / A | M6 offline private first |
| `listExercises` | `exercise.list` | R | `ExerciseListItem` incl. favorite, unit, tier, recent rank, filters; replaces useExercises + favorites + prefs joins |
| `getExercise` | `exercise.get` | R | full row (How-to fields) |
| `updateExercise` | `exercise.update` | W | seed rows -> `READONLY_ROW`; type change after sets -> `TYPE_LOCKED`; copy-on-write = `exercise.fork` |
| `listMachines` | `machine.list` | R | |
| `searchMachineCatalog` | `machine.catalogSearch` | R | local seeded `machine_catalog` (867) |
| `listMachineCategories` | `machine.catalogCategories` | R | |
| `createMachine` | `machine.create` | W | |
| `updateMachine` | `machine.update` | W | |
| `deleteMachine` | `machine.delete` | W | detaches exercises locally (same outbox ops) |
| `uploadMachinePhoto` | `media.put{target:"machine"}` | A | |
| `machinePhotoUrl` | `media.url{path}` | R | local cache file URI or null |
| `uploadMachineSettingPhoto` | `media.put{target:"machineSetting"}` | A | returns path for the setting's `photoPath` |
| `machineSettingPhotoUrl` | `media.url` | R | |
| `uploadExerciseMedia` | `media.put{target:"exercise",kind}` | A | |
| `exerciseMediaUrl` | `media.url` | R | |
| `clearExerciseMedia` | `media.clear{target:"exercise"}` | W | |
| `startSession` | `session.start` | W | |
| `endSession` | `session.end` / `session.finish` | W | `finish` = end + title/notes + routine values + summary |
| `updateSessionStartedAt` | `session.update{patch.startedAt}` | W | |
| `activeSession` | `session.active` (and `today.get.activeSession`) | R | |
| `addExerciseToSession` | `session.addExercise` | W | optional client id |
| `logSet` | `set.log` | W | returns `SetLogResult` (set, refreshed block, PR hits, next nav); widget/intents call the same Rust fn |
| `updateSet` | `set.update` | W | |
| `deleteSet` | `set.delete` | W | |
| `deleteSessionExercise` | `session.deleteBlock` | W | cascades sets locally |
| (new) | `session.reorderBlocks` | W | `{sessionId, ids}`; writes orderIndex 0..n in one txn (unlisted live blocks follow, order kept); only changed rows patched; foreign id => INVALID_ARGS |
| (new) | `warmup.plan` | R (pure) | `{workingWeightKg, role?, equipment?, method?}` -> `{weightKg,reps}[]`; wraps domain warmup_plan |
| (new) | `voice.parse` | R (pure) | `{text, defaultUnit}` -> `{name, weightDisplay, unit, unitExplicit, reps}` or null; wraps parse_set_utterance |
| `deleteExercise` | `exercise.delete` | W | |
| `deleteMetric` | `metric.delete` | W | |
| `deleteSession` | `session.delete` | W | cascades |
| `importSessions` | `import.sessions` | W | local, idempotent by startedAt (Rust parser later; plan §2 online fallback not needed) |
| `applySleep` | `condition.applySleep` | W | |
| `listSessionExercises` | `session.get` (`SessionView.blocks`) | R | blocks + sets + ghost + prefill + PR baseline + plan |
| `getSession` | `session.get` / `history.detail` | R | |
| `updateSessionConditions` | `session.update{patch.conditionValues}` | W | |
| `updateSessionNotes` | `session.update{patch.notes}` | W | |
| `listSessions` | `history.page` | R | cursor pages of `HistoryRow` |
| `findingsData` | `findings.get` / `progress.get{segment:"lab"}` | R | engine runs the findings engine; JS never gets raw history |
| `recordsData` | `records.get` (+ `SessionBlockView.pr`, `SetLogResult.pr`) | R | live PR + records list computed in Rust |
| `listMetrics` | `metric.list` | R | |
| `createMetric` | `metric.create` | W | |
| `setMetricExercises` | `metric.setExercises` | W | |
| `listTrackedConditions` | `condition.list` (and `SessionView.conditions`, `TodayView.readiness`) | R | |
| `setConditionTracked` | `condition.setTracked` | W | |
| `exportAll` | `export.all` | R | from local DB |
| `listApiTokens` | `token.list` | R | cached; refreshed by sync/`token.create` |
| `createApiToken` | `token.create` | A | plaintext once |
| `revokeApiToken` | `token.revoke` | A | |
| `lastSetsForExercise` | `exercise.ghost` (and `SessionBlockView.ghost`) | R | respects `previousValuesScope`/routineId |
| `recentExerciseIds` | `exercise.recentIds` (and `ExerciseListItem.recentRank`) | R | |
| `updateSessionTitle` | `session.update{patch.title}` | W | |
| `updateSessionEndedAt` | `session.update{patch.endedAt}` | W | |
| `updateSessionPausedMs` | `session.update{patch.pausedMs}` | W | |
| `updateSessionExercise` | `session.updateBlock` | W | `exerciseId` repoint = copy-on-write via `exercise.fork{sessionExerciseId}` |
| `getSessionExercise` | `session.getBlock` | R | |
| `lastNoteForExercise` | `exercise.lastNote` (and `SessionBlockView.lastNote`) | R | |
| `listSessionMedia` | `media.sessionList` (and `SessionView.media`) | R | |
| `uploadSessionPhoto` | `media.putSessionPhoto` | A | |
| `deleteSessionMedia` | `media.deleteSession` | W | |
| (new) reorder photos | `media.reorderSession{sessionId,ids}` | W | positions rewritten 0..n; `history.detail.media` sorted by position |
| (new) Statistics screen | `stats.get{weekOffset?}` | R | consistency, distribution vs prior 30 d, week-by-week muscles, favorites |
| `sessionMediaUrl` | `media.url` | R | |
| `listAllSessionMedia` | `media.recent` | R | |
| `listExerciseFavorites` | `exercise.favorites` (and `ExerciseLite.favorite`) | R | |
| `setExerciseFavorite` | `exercise.setFavorite` | W | |
| `listExercisePrefs` | `exercise.prefs` (and `ExerciseLite.weightUnit`) | R | |
| `setExerciseWeightUnit` | `exercise.setUnit` | W | |
| `setGeneratorExcluded` | `exercise.setExcluded` | W | |
| `recordCoachEvent` | `coach.record` | W | id idempotent |
| `listCoachEvents` | `coach.events` | R | |
| `getUserPrefs` | `prefs.get` | R | |
| `updateUserPrefs` | `prefs.update` | W | |
| `listRoutineFolders` | `routine.folders` | R | |
| `createRoutineFolder` | `routine.createFolder` | W | |
| `renameRoutineFolder` | `routine.renameFolder` | W | |
| `reorderRoutineFolders` | `routine.reorderFolders` | W | |
| `deleteRoutineFolder` | `routine.deleteFolder` | W | routines become unfiled |
| `listRoutines` | `routine.list` | R | `RoutineListItem` with counts + last performed |
| `getRoutineDetail` | `routine.detail` | R | |
| `createRoutine` | `routine.create` | W | |
| `updateRoutine` | `routine.update` | W | replaces child graph |
| `moveRoutine` | `routine.move` | W | |
| `reorderRoutines` | `routine.reorder` | W | |
| `duplicateRoutine` | `routine.duplicate` | W | |
| `deleteRoutine` | `routine.delete` | W | |
| `startRoutineSession` | `session.startFromRoutine` | W | builds planned snapshot locally (needs WP2 `buildSnapshot`); coach prescription overrides applied inside |
| `listPushSubscriptions` | none (web-only; not implemented on iOS) | - | native uses local notifications; no web-push. No caller in app |
| `savePushSubscription` | none (web-only) | - | replaced by rest-reminder local notification (client-side, WP6) |
| `deletePushSubscription` | none (web-only) | - | same |
| `listPrograms` | `program.list` | R | |
| `activeProgram` | `program.active` (and `trainer.get.program`) | R | newest-active-wins rule in frog-domain (m6) |
| `createProgram` | `program.create` | W | |
| `setProgramActive` | `program.setActive` | W | |
| `updateProgramConfig` | `program.updateConfig` | W | |
| `deleteProgram` | `program.delete` | W | |
| `listMeasurements` | `measure.list` | R | |
| `upsertMeasurement` | `measure.upsert` | W | unique (owner, measuredOn) |
| `deleteMeasurement` | `measure.delete` | W | |
| `uploadProgressPhoto` | `media.put{target:"progress"}` | A | |
| `clearProgressPhoto` | `media.clear{target:"progress"}` | W | |
| `progressPhotoUrl` | `media.url` | R | |
| `latestBodyweightKg` | `measure.latestBodyweight` | R | |
| `updateRoutineValues` | `routine.updateValues` (and `session.finish.input.updateRoutineValues`) | W | rep-range sets never auto-updated |

## 8. Mapping: screen data needs (inventory §2/§2b) -> view models and writes

| Screen / need | Reads | Writes |
|---|---|---|
| Today (hero, readiness strip, coach cards, week meters, last session, streak, resume) | `today.get` (`TodayView`) | `session.startFromRoutine`, `session.start`, `session.update{conditionValues}` (readiness), `coach.record`, `prefs.update` |
| Session screen (dock, spotlight, number pad, ghost/PREVIOUS, plan, PR banner, plates, rest, conditions) | `session.get` (`SessionView`: blocks, planned, ghost, prefill, pr baseline, nudge, conditions, media, units, plateConfig, resumeBlockIndex, workMs), `session.spotlight`, `exercise.list` (picker) | `set.log`, `set.update`, `set.delete`, `session.addExercise`, `session.updateBlock`, `session.deleteBlock`, `session.update` (title, notes, startedAt, pausedMs), `exercise.fork`, `machine.*`, `exercise.setUnit`, `session.finish`, `session.delete`, `media.putSessionPhoto` |
| Finish / post-save summary / vs-plan | `session.summary`, `history.detail.vsPlan` | `session.finish` (title, notes, update routine values default true) |
| Session draft persistence (unlogged keystrokes) | none: client-side (WP6 local storage), not engine state | none |
| History list, calendar, retro-log | `history.page`, `history.calendar` | `session.start{startedAt}` + `session.addExercise` + `set.log` (retro-log), `session.update{endedAt}` |
| History detail, share | `history.detail`, `share.card` | `session.update`, `session.delete` |
| Library / exercise detail / editor | `exercise.list`, `exercise.detail`, `machine.list`, `machine.catalogSearch/Categories`, `exercise.favorites/prefs` | `exercise.create/update/fork/delete`, `exercise.setFavorite/setUnit/setExcluded`, `machine.*`, `media.put/clear`, `exercise.publish` |
| Plan, routines, routine editor, folders | `routine.list`, `routine.detail`, `routine.folders`, `exercise.list` | `routine.*` |
| Programs, program builder, Trainer | `trainer.get`, `program.list/active`, `routine.list` | `program.*`, `routine.create`, `routine.createFolder`, `coach.record` |
| Progress (overview, strength, lab) | `progress.get{segment,range}`, `findings.get`, `records.get` | none |
| Stats / reports | `report.monthly`, `report.year`, `progress.get` | none |
| Measures | `measure.list`, `measure.latestBodyweight`, `share.card{measures}` | `measure.upsert/delete`, `media.put{progress}`, `media.clear{progress}` |
| Records | `records.get`, `share.card{records}` | none |
| Settings / You / profile | `prefs.get`, `metric.list`, `condition.list`, `token.list`, `sync.status`, `meta.version` | `prefs.update`, `metric.create/delete/setExercises`, `condition.setTracked`, `token.create/revoke`, `export.all`, `import.sessions`, `condition.applySleep`, `auth.signOut`, `account.delete` |
| Auth / boot / offline | `boot`, `auth.check`, `sync.status`, `sync.deadOps` | `auth.signIn`, `auth.signOut`, `syncRun`, `sync.retryDead/discardDead` |
| Widget / Live Activity / intents (WP11, same process) | Rust singleton: `today.get`, `session.get`; app writes `widget-plan.json` | `set.log` (intent), emits `onChange` (source `widget`) |
| Client-side only (not engine): theme, keep-awake, haptics, voice register, local rest notification, session drafts, number-pad/drum logic | local prefs store (WP5/WP6) | none |

## 9. Open points for root review

1. `session.finish` bundles end + title/notes + `routine.updateValues` + summary in one txn; web did these as separate calls. Say if screens need finer control (`session.end` + `routine.updateValues` remain available).
2. `Prefill.rir` is never blank when history exists; optional `Prefill.rirSource` = `session` (previous set this block) > `last` (same set no. last time) > `plan` (routine target, rirMin) > `history` (newest logged RIR for the exercise); omitted when `rir` is null. Widget `PendingLog` has an optional `rir` (single value, written as rir/rirMin/rirMax). View-model internals (`PrBaseline`, `Prefill`, nudge, `tier`, findings shapes) are the Rust-side contract; WP4 may widen optional fields but not rename. Parity target is the TS screen helper output on the same fixture.
3. `import.sessions` is local in Rust (parse stays in TS/JS for now: JS parses file -> `ImportedSession[]`).
4. `auth.signOut` unpushed-ops guard: see §3.
5. No server-only calls (`findingsData`, `recordsData`, `exportAll` raw graphs) are exposed to JS; views replace them.

## gap-plan additions (fm/frog-gap-plan)

All in `crates/frog-core/src/engine/plan.rs`; logic stays in `frog-domain` (generator, program, swap, overload, parse_routine). Types in `apps/mobile/src/engine/types.ts`; tests in `tests/engine_plan.rs`.

| Method | R/W | Notes |
|---|---|---|
| `program.preview {templateId?, answers, philosophy?, overrides?, everyWeeks?}` | R | builder review model: sessions/slots (resolved exercise, group labels), weekly meter, per-session, minutes, findings (+fix patches), unresolved, fitPatch. `kind:"legacy"` when no template covers the schedule |
| `program.build {...same, regenerateProgramId?}` | W | folder + routines + program row in one transaction; with `regenerateProgramId` replaces that program's routines in place |
| `program.swapOptions {...same, session, slot}` | R | ranked swap candidates for a slot (frog-domain `rank_swaps`) |
| `trainer.alternatives {routineExerciseId}` | R | ranked replacements |
| `trainer.applyProgression {routineId}` | W | writes overload next weights into `routine_sets.targetWeightKg` |
| `trainer.get` | R | now also returns optional `routines[]` (per program routine overload read model) and `report` (web Progress report: `totals{workouts,durationMs,volumeKg,sets}`, 8-week `consistency`, 7-day `regionSets`, `exerciseFlags`) |
| `routine.parse {text}` | R | `parse_routine_text` + confident/untied name match, 50 exercise / 20 set caps |
| `routine.meter {folderId, routineId?, draft}` | R | weekly-sets meter for a routine draft vs its program folder siblings |
