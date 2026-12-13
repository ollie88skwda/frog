import sys
B="id:t! createdAt:r! updatedAt:r! deletedAt:r"
T={
"machines":"ownerId:t! name:t! brand:t catalogKey:t settings:j notes:t photoPath:t",
"machine_catalog":"ownerId:t brand:t! model:t! aliases:j category:t! mechanism:t muscleTargets:j weightStackKg:r plateCapacityKg:r dimensions:j productUrl:t introducedYear:r discontinuedYear:r sourceUrl:t sourceNote:t createdBy:t",
"exercises":"ownerId:t createdBy:t name:t! tags:j isCustom:b! machineId:t jointActions:j muscleTargets:j imageUrl:t imageAttribution:t exerciseType:t! equipment:t instructions:j imageUrls:j mechanic:t movementPattern:t laterality:t defaultRepsMin:r defaultRepsMax:r defaultRestSec:r notes:t aliases:j mediaPath:t mediaType:t stability:t",
"metrics":"ownerId:t name:t! type:t! scope:t! unit:t exerciseIds:j",
"tracked_conditions":"ownerId:t! metricId:t! tracked:b! position:r",
"exercise_favorites":"ownerId:t! exerciseId:t! favorite:b!",
"routine_folders":"ownerId:t! name:t! position:r!",
"routines":"ownerId:t! name:t! folderId:t position:r! description:t",
"routine_exercises":"ownerId:t! routineId:t! exerciseId:t! orderIndex:r! supersetGroup:r restSec:r note:t repClass:t",
"routine_sets":"ownerId:t! routineExerciseId:t! setNo:r! setType:t! targetWeightKg:r targetReps:r targetRepsMax:r targetDurationSec:r targetDistanceM:r targetRirMin:r targetRirMax:r laterality:t",
"programs":"ownerId:t! source:t! libraryKey:t config:j folderId:t! active:b!",
"sessions":"ownerId:t! title:t startedAt:r! endedAt:r conditionValues:j notes:t routineId:t pausedMs:r! shareSlug:t",
"session_exercises":"ownerId:t! sessionId:t! exerciseId:t! orderIndex:r! supersetGroup:r restSec:r note:t routineExerciseId:t plannedRepsMin:r plannedRepsMax:r plannedRirMin:r plannedRirMax:r plannedSets:r plannedLoadKg:r plannedFirstSetMax:b plannedIsDeload:b prescriptionRuleId:t snapshotSource:t",
"set_logs":"ownerId:t! sessionExerciseId:t! setNo:r! setType:t! weightKg:r reps:r durationSec:r distanceM:r rir:r rirMin:r rirMax:r rpe:r note:t restSec:r metricValues:j completed:b! side:t plannedRirMin:r plannedRirMax:r",
"measurements":"ownerId:t! measuredOn:t! bodyweightKg:r bodyfatPct:r neckCm:r shouldersCm:r chestCm:r waistCm:r abdomenCm:r hipsCm:r bicepLCm:r bicepRCm:r forearmLCm:r forearmRCm:r thighLCm:r thighRCm:r calfLCm:r calfRCm:r photoPath:t",
"exercise_prefs":"ownerId:t! exerciseId:t! weightUnit:t generatorExcluded:b!",
"user_prefs":"ownerId:t! includeWarmupsInStats:b! defaultRestSec:r previousValuesScope:t! bodyDiagram:t! plateConfig:j displayName:t bio:t goal:t trainingStatus:t exerciseGrouping:t coachEnabled:b coachRulesOff:j showEvidenceLabels:b hardSetRirMax:r weightUnit:t distanceUnit:t measurementUnit:t",
"coach_events":"ownerId:t! suggestionId:t! ruleId:t! exerciseId:t sessionId:t state:t! scope:t payload:j",
"session_media":"ownerId:t! sessionId:t! path:t! position:r! mediaType:t!",
}
IDX={
"exercises":["(ownerId)","(createdBy)","(machineId)"],
"machine_catalog":["(category)"],
"tracked_conditions":["(metricId)"],"exercise_favorites":["(exerciseId)"],"exercise_prefs":["(exerciseId)"],
"routines":["(folderId)"],"routine_exercises":["(routineId)"],"routine_sets":["(routineExerciseId)"],
"sessions":["(startedAt)","(endedAt, startedAt)","(routineId)"],
"user_prefs":[],
"session_exercises":["(sessionId)","(exerciseId, createdAt)"],
"set_logs":["(sessionExerciseId, setNo)","(createdAt)"],
"measurements":["(measuredOn)"],"coach_events":["(ruleId, createdAt)"],"session_media":["(sessionId)"],
}
ty={"t":"TEXT","r":"REAL","b":"BOOLEAN","j":"TEXT_JSON"}
out=["-- frog local store v1: server rows verbatim (camelCase columns) + _dirty. Generated from convex/schema.ts; see store/schema.rs for how declared types map.",""]
for t,spec in T.items():
    cols=[]
    for c in (B+" "+spec).split():
        n,k=c.split(":"); req=k.endswith("!"); k=k.rstrip("!")
        cols.append(f'  "{n}" {ty[k]}'+(" NOT NULL" if req else ""))
        if n=="id": cols[-1]+=" PRIMARY KEY"
    cols.append("  _dirty INTEGER NOT NULL DEFAULT 0")
    out.append(f'CREATE TABLE "{t}" (\n'+",\n".join(cols)+"\n);")
    for i,ix in enumerate(IDX.get(t,[])):
        out.append(f'CREATE INDEX "{t}_i{i}" ON "{t}" {ix};')
    out.append(f'CREATE INDEX "{t}_dirty" ON "{t}"(_dirty) WHERE _dirty=1;')
    out.append("")
out.append('''CREATE TABLE sync_meta (key TEXT PRIMARY KEY, value TEXT);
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
''')
sys.stdout.write("\n".join(out))
