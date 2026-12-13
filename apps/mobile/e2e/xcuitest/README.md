# XCUITest (WP11 owns the target; WP13 owns the scenarios)
Maestro cannot drive widgets or Live Activities. Scenarios, run on a device/sim with the FrogWidget extension:
- C-W1 / B-WIDGET-ONE-TAP: seed `widget-plan.json` (App Group `group.com.olivernguyen.frog`) with next set 100 kg x 5; kill the app; tap `widget-log`; relaunch; the session has exactly one new set 100x5.
- C-W2: fire the Log intent and the in-app `session-log` within 50 ms of each other; assert 1 or 2 sets (never a duplicate id, never a hang > 2 s).
Target not present yet: `apps/mobile/targets/FrogWidget` has the widget only. The test target is added by WP11.
