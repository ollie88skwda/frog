# WP11 native intents (Swift)
The App Intents and the plan/queue model live in `targets/FrogWidget/_shared/FrogWidgetShared.swift`
because `@bacons/apple-targets` links `_shared/*` into both the app and the widget target
(required: `LiveActivityIntent` must exist in the app target so iOS runs it in the app process).
- Plan: `widget-plan.json` in App Group `group.com.olivernguyen.frog` (JS builds it via `src/native/intents/plan.ts`, writes it with `FrogCore.writeWidgetPlan`).
- Log intent -> `FrogEngineHost.shared` (`session.get` for next setNo, `set.log` with a fresh id) else queue `frog.widget.pending` (shape = `crates/frog-core/src/sync/widget.rs` `Pending`).
