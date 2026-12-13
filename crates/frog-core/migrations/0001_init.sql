-- frog local store v1: server rows verbatim (camelCase columns) + _dirty. Generated from convex/schema.ts; see store/schema.rs for how declared types map.

CREATE TABLE "machines" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "brand" TEXT,
  "catalogKey" TEXT,
  "settings" TEXT_JSON,
  "notes" TEXT,
  "photoPath" TEXT,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "machines_dirty" ON "machines"(_dirty) WHERE _dirty=1;

CREATE TABLE "machine_catalog" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT,
  "brand" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "aliases" TEXT_JSON,
  "category" TEXT NOT NULL,
  "mechanism" TEXT,
  "muscleTargets" TEXT_JSON,
  "weightStackKg" REAL,
  "plateCapacityKg" REAL,
  "dimensions" TEXT_JSON,
  "productUrl" TEXT,
  "introducedYear" REAL,
  "discontinuedYear" REAL,
  "sourceUrl" TEXT,
  "sourceNote" TEXT,
  "createdBy" TEXT,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "machine_catalog_i0" ON "machine_catalog" (category);
CREATE INDEX "machine_catalog_dirty" ON "machine_catalog"(_dirty) WHERE _dirty=1;

CREATE TABLE "exercises" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT,
  "createdBy" TEXT,
  "name" TEXT NOT NULL,
  "tags" TEXT_JSON,
  "isCustom" BOOLEAN NOT NULL,
  "machineId" TEXT,
  "jointActions" TEXT_JSON,
  "muscleTargets" TEXT_JSON,
  "imageUrl" TEXT,
  "imageAttribution" TEXT,
  "exerciseType" TEXT NOT NULL,
  "equipment" TEXT,
  "instructions" TEXT_JSON,
  "imageUrls" TEXT_JSON,
  "mechanic" TEXT,
  "movementPattern" TEXT,
  "laterality" TEXT,
  "defaultRepsMin" REAL,
  "defaultRepsMax" REAL,
  "defaultRestSec" REAL,
  "notes" TEXT,
  "aliases" TEXT_JSON,
  "mediaPath" TEXT,
  "mediaType" TEXT,
  "stability" TEXT,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "exercises_i0" ON "exercises" (ownerId);
CREATE INDEX "exercises_i1" ON "exercises" (createdBy);
CREATE INDEX "exercises_i2" ON "exercises" (machineId);
CREATE INDEX "exercises_dirty" ON "exercises"(_dirty) WHERE _dirty=1;

CREATE TABLE "metrics" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT,
  "name" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "scope" TEXT NOT NULL,
  "unit" TEXT,
  "exerciseIds" TEXT_JSON,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "metrics_dirty" ON "metrics"(_dirty) WHERE _dirty=1;

CREATE TABLE "tracked_conditions" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT NOT NULL,
  "metricId" TEXT NOT NULL,
  "tracked" BOOLEAN NOT NULL,
  "position" REAL,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "tracked_conditions_i0" ON "tracked_conditions" (metricId);
CREATE INDEX "tracked_conditions_dirty" ON "tracked_conditions"(_dirty) WHERE _dirty=1;

CREATE TABLE "exercise_favorites" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT NOT NULL,
  "exerciseId" TEXT NOT NULL,
  "favorite" BOOLEAN NOT NULL,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "exercise_favorites_i0" ON "exercise_favorites" (exerciseId);
CREATE INDEX "exercise_favorites_dirty" ON "exercise_favorites"(_dirty) WHERE _dirty=1;

CREATE TABLE "routine_folders" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "position" REAL NOT NULL,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "routine_folders_dirty" ON "routine_folders"(_dirty) WHERE _dirty=1;

CREATE TABLE "routines" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "folderId" TEXT,
  "position" REAL NOT NULL,
  "description" TEXT,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "routines_i0" ON "routines" (folderId);
CREATE INDEX "routines_dirty" ON "routines"(_dirty) WHERE _dirty=1;

CREATE TABLE "routine_exercises" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT NOT NULL,
  "routineId" TEXT NOT NULL,
  "exerciseId" TEXT NOT NULL,
  "orderIndex" REAL NOT NULL,
  "supersetGroup" REAL,
  "restSec" REAL,
  "note" TEXT,
  "repClass" TEXT,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "routine_exercises_i0" ON "routine_exercises" (routineId);
CREATE INDEX "routine_exercises_dirty" ON "routine_exercises"(_dirty) WHERE _dirty=1;

CREATE TABLE "routine_sets" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT NOT NULL,
  "routineExerciseId" TEXT NOT NULL,
  "setNo" REAL NOT NULL,
  "setType" TEXT NOT NULL,
  "targetWeightKg" REAL,
  "targetReps" REAL,
  "targetRepsMax" REAL,
  "targetDurationSec" REAL,
  "targetDistanceM" REAL,
  "targetRirMin" REAL,
  "targetRirMax" REAL,
  "laterality" TEXT,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "routine_sets_i0" ON "routine_sets" (routineExerciseId);
CREATE INDEX "routine_sets_dirty" ON "routine_sets"(_dirty) WHERE _dirty=1;

CREATE TABLE "programs" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "libraryKey" TEXT,
  "config" TEXT_JSON,
  "folderId" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "programs_dirty" ON "programs"(_dirty) WHERE _dirty=1;

CREATE TABLE "sessions" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT NOT NULL,
  "title" TEXT,
  "startedAt" REAL NOT NULL,
  "endedAt" REAL,
  "conditionValues" TEXT_JSON,
  "notes" TEXT,
  "routineId" TEXT,
  "pausedMs" REAL NOT NULL,
  "shareSlug" TEXT,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "sessions_i0" ON "sessions" (startedAt);
CREATE INDEX "sessions_i1" ON "sessions" (endedAt, startedAt);
CREATE INDEX "sessions_i2" ON "sessions" (routineId);
CREATE INDEX "sessions_dirty" ON "sessions"(_dirty) WHERE _dirty=1;

CREATE TABLE "session_exercises" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "exerciseId" TEXT NOT NULL,
  "orderIndex" REAL NOT NULL,
  "supersetGroup" REAL,
  "restSec" REAL,
  "note" TEXT,
  "routineExerciseId" TEXT,
  "plannedRepsMin" REAL,
  "plannedRepsMax" REAL,
  "plannedRirMin" REAL,
  "plannedRirMax" REAL,
  "plannedSets" REAL,
  "plannedLoadKg" REAL,
  "plannedFirstSetMax" BOOLEAN,
  "plannedIsDeload" BOOLEAN,
  "prescriptionRuleId" TEXT,
  "snapshotSource" TEXT,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "session_exercises_i0" ON "session_exercises" (sessionId);
CREATE INDEX "session_exercises_i1" ON "session_exercises" (exerciseId, createdAt);
CREATE INDEX "session_exercises_dirty" ON "session_exercises"(_dirty) WHERE _dirty=1;

CREATE TABLE "set_logs" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT NOT NULL,
  "sessionExerciseId" TEXT NOT NULL,
  "setNo" REAL NOT NULL,
  "setType" TEXT NOT NULL,
  "weightKg" REAL,
  "reps" REAL,
  "durationSec" REAL,
  "distanceM" REAL,
  "rir" REAL,
  "rirMin" REAL,
  "rirMax" REAL,
  "rpe" REAL,
  "note" TEXT,
  "restSec" REAL,
  "metricValues" TEXT_JSON,
  "completed" BOOLEAN NOT NULL,
  "side" TEXT,
  "plannedRirMin" REAL,
  "plannedRirMax" REAL,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "set_logs_i0" ON "set_logs" (sessionExerciseId, setNo);
CREATE INDEX "set_logs_i1" ON "set_logs" (createdAt);
CREATE INDEX "set_logs_dirty" ON "set_logs"(_dirty) WHERE _dirty=1;

CREATE TABLE "measurements" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT NOT NULL,
  "measuredOn" TEXT NOT NULL,
  "bodyweightKg" REAL,
  "bodyfatPct" REAL,
  "neckCm" REAL,
  "shouldersCm" REAL,
  "chestCm" REAL,
  "waistCm" REAL,
  "abdomenCm" REAL,
  "hipsCm" REAL,
  "bicepLCm" REAL,
  "bicepRCm" REAL,
  "forearmLCm" REAL,
  "forearmRCm" REAL,
  "thighLCm" REAL,
  "thighRCm" REAL,
  "calfLCm" REAL,
  "calfRCm" REAL,
  "photoPath" TEXT,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "measurements_i0" ON "measurements" (measuredOn);
CREATE INDEX "measurements_dirty" ON "measurements"(_dirty) WHERE _dirty=1;

CREATE TABLE "exercise_prefs" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT NOT NULL,
  "exerciseId" TEXT NOT NULL,
  "weightUnit" TEXT,
  "generatorExcluded" BOOLEAN NOT NULL,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "exercise_prefs_i0" ON "exercise_prefs" (exerciseId);
CREATE INDEX "exercise_prefs_dirty" ON "exercise_prefs"(_dirty) WHERE _dirty=1;

CREATE TABLE "user_prefs" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT NOT NULL,
  "includeWarmupsInStats" BOOLEAN NOT NULL,
  "defaultRestSec" REAL,
  "previousValuesScope" TEXT NOT NULL,
  "bodyDiagram" TEXT NOT NULL,
  "plateConfig" TEXT_JSON,
  "displayName" TEXT,
  "bio" TEXT,
  "goal" TEXT,
  "trainingStatus" TEXT,
  "exerciseGrouping" TEXT,
  "coachEnabled" BOOLEAN,
  "coachRulesOff" TEXT_JSON,
  "showEvidenceLabels" BOOLEAN,
  "hardSetRirMax" REAL,
  "weightUnit" TEXT,
  "distanceUnit" TEXT,
  "measurementUnit" TEXT,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "user_prefs_dirty" ON "user_prefs"(_dirty) WHERE _dirty=1;

CREATE TABLE "coach_events" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT NOT NULL,
  "suggestionId" TEXT NOT NULL,
  "ruleId" TEXT NOT NULL,
  "exerciseId" TEXT,
  "sessionId" TEXT,
  "state" TEXT NOT NULL,
  "scope" TEXT,
  "payload" TEXT_JSON,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "coach_events_i0" ON "coach_events" (ruleId, createdAt);
CREATE INDEX "coach_events_dirty" ON "coach_events"(_dirty) WHERE _dirty=1;

CREATE TABLE "session_media" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "createdAt" REAL NOT NULL,
  "updatedAt" REAL NOT NULL,
  "deletedAt" REAL,
  "ownerId" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "path" TEXT NOT NULL,
  "position" REAL NOT NULL,
  "mediaType" TEXT NOT NULL,
  _dirty INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "session_media_i0" ON "session_media" (sessionId);
CREATE INDEX "session_media_dirty" ON "session_media"(_dirty) WHERE _dirty=1;

CREATE TABLE sync_meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE outbox (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  opId TEXT NOT NULL UNIQUE,
  userId TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('put','patch','delete')),
  tbl TEXT NOT NULL,
  rowId TEXT NOT NULL,
  body TEXT,
  ts REAL NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  lastError TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','inflight','dead'))
);
CREATE INDEX outbox_row ON outbox(tbl, rowId, seq);
