# iOS widget and Live Activity: log a set without opening Frog

Oliver's ask (2026-12-11): log from the home or lock screen, with "Looks good" to move to the next set and swipe or tap to change weight and reps, so it feels like the in-app logger.

## What iOS allows and what Frog does

| Wanted | Possible on iOS? | What Frog does |
|---|---|---|
| Logger on the lock screen and in the Dynamic Island while you train | Yes. A **Live Activity** (ActivityKit) shows up on the lock screen and in the Dynamic Island. | Starts when a workout is open in the app and ends when it is finished or discarded. |
| A home-screen widget with buttons | Yes. Since iOS 17, widget buttons can run an **App Intent**. | Small and medium home widgets, plus a lock-screen (rectangular) widget. With no workout open they show "Start workout". |
| Tap −/+ for weight and reps | Yes, as App Intent buttons. | Weight moves by the same jump as the logger's −/+ (2.5 kg / 5 lb, snapped to the ruler's 0.5 kg / 1 lb grid). Reps move by 1. Both are clamped to the app's limits (500 kg / 1000 lb, 100 reps). |
| "Looks good" logs the set and moves on | Yes. | Logs the shown values and moves to the next planned set, then to the next exercise, the same order the logger uses after a log. |
| Swipe or drag to change values | **No.** Widgets and Live Activities can't take gestures or text input; they only have buttons and toggles. | Not offered. The ruler drag and the number pad stay in the app. |
| Per-side (unilateral) sets, timed or distance sets | Possible, but needs too many buttons for the space. | The widget shows the set and says "Log this one in Frog". Tapping it opens the session. |
| A PWA widget | No. Web apps can't add home-screen widgets or Live Activities on iOS. | Native only. The web app is unchanged. |

Prefill matches the logger's grey placeholder: last time's set at the same position, else the routine target, else the set you just logged. The prefill rule is in `apps/web/src/lib/widget-plan.ts` (`buildWidgetPlan`) and is unit-tested.

## Logging when the app isn't running

All the buttons are `LiveActivityIntent`s (`apps/web/ios/App/Shared/WorkoutWidgetShared.swift`). For these, iOS runs `perform()` **inside the app's own process**, launching the app in the background if it isn't running. That way the widget and the Live Activity share one code path, and the extension never makes network calls.

1. The app publishes a **plan** into App Group storage (`group.com.olivernguyen.frog`, `UserDefaults`): the upcoming sets with their prefills (`FrogWidgetPlugin.setPlan`, called by `components/widget-sync.tsx`).
2. A −/+ tap edits the current slot. "Looks good" appends a **pending set** with a fresh uuid v4 and moves the plan on. Each tap updates the Live Activity and reloads widget timelines.
3. When the app's web view next runs (app opened, brought back, or awake in the background), `WidgetSync` replays each pending set through `Repo.logSet(seId, set, id, setNo)`, removes the ones that succeeded from the queue (acks them), and pushes a fresh plan. `logSet` upserts on the client id, so a replay that runs twice can't create a duplicate (the same rule as the app's optimistic logging). If the session screen is already open, it merges the replayed sets by id and jumps to the exercise the widget moved on to.
4. A set still waiting in the queue counts as done for the widget, so it never offers it again. The Live Activity header shows "· N to sync" until the queue is empty.

**Why not call Convex from the intent?** That would need a Clerk token readable by the extension. Clerk's session lives in the web view, and its JWTs last about 60 seconds, so the extension would need a long-lived refresh credential in a shared Keychain. That is a long-lived secret outside the web view's session handling, and it would break whenever Clerk rotates the session. A queue the app replays needs no secret at all, and it keeps working offline in the gym. The cost: a set logged while the phone stays locked reaches Convex the next time Frog runs, not instantly. The app writes it with the same idempotent call either way.

## Files

- `apps/web/ios/App/Shared/WorkoutWidgetShared.swift`: plan and queue model, App Group store, Live Activity attributes, and the two intents. Compiled into both targets.
- `apps/web/ios/App/FrogWidget/`: the widget extension (SwiftUI for the widget and Live Activity, Info.plist, entitlements, and `FrogWidget.xcconfig`, which sets the iOS 17 deployment target).
- `apps/web/ios/App/App/FrogWidgetPlugin.swift`: Capacitor plugin (`setPlan`, `getState`, `ackPending`, `clear`, and a `changed` event), registered by `FrogBridgeViewController` (`SceneDelegate` uses it).
- `apps/web/src/lib/native-widget.ts`, `lib/widget-plan.ts`, `components/widget-sync.tsx` (lazy, native only), plus a Settings > Workouts toggle "Log from lock screen" (native only, on by default).

## Gotchas

- The extension's `IPHONEOS_DEPLOYMENT_TARGET` (17.0) lives in `FrogWidget.xcconfig`, never in `project.pbxproj`. `cap sync` reads the **first** deployment target in the pbxproj to write `CapApp-SPM/Package.swift`, so a 17.0 there raises the whole app's minimum to iOS 17.
- Signing needs the App Group capability on both App IDs (`com.olivernguyen.frog` and `com.olivernguyen.frog.FrogWidget`). Automatic signing creates them with `-allowProvisioningUpdates`.
- The dev Clerk instance needs `capacitor://localhost` in `allowed_origins` for the native app to sign in. It was added on 2026-12-11, alongside the Workshop and localhost origins. Prod already had it.
- Live Activities ask "Allow Live Activities from Frog?" the first time one appears on the lock screen.
