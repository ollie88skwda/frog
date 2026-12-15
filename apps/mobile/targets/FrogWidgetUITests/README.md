# FrogWidget UI test (C-W1) and manual check
Run (simulator, app installed, signed in, plan seeded):
1. `G=$(xcrun simctl get_app_container $SIM com.olivernguyen.frog groups | awk '{print $2}'); cp seed-plan.json "$G/widget-plan.json"` (the app must have been launched once so the group exists)
2. `xcrun simctl terminate $SIM com.olivernguyen.frog`
3. `bash make-project.sh && xcodebuild test -project /tmp/FrogWidgetUITests/UITests.xcodeproj -scheme FrogWidgetUITests -destination id=$SIM`
Expected: widget shows "Bench Press / 175 lb × 8"; tap Log (`widget-log`); `<AppGroup>/widget-plan.json` has cursor 1 and either the engine has the set or `frog.widget.pending` holds one entry `{id, sessionId, seId, setNo:2, weight:175, reps:8, unit:"lb", setType:"normal", loggedAt}` (import_pending shape).
Manual fallback: add the Frog widget to the Home Screen, tap Log with the app force-quit, reopen, see exactly one new set.
