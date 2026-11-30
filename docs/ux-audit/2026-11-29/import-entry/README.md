# Import entry always reachable (2026-11-29)

Boss, 2026-11-26: "I'm not seeing a button to import like all of my workouts after I've already imported a workout."

Cause: the only `/import` links were empty-state copy: Today's "Coming from another app?" lived in the no-routines card, History's in the no-sessions state. One imported workout (plus its routine) hid both.

Fix: one shared `ImportWorkoutsLink` (`apps/web/src/components/import-workouts-link.tsx`, 48px, `bg-secondary`/`text-on-secondary`, Phosphor upload icon) rendered unconditionally on Today (under the hero), History (under the title) and Plan › Routines (under the toolbar). It opens the existing `/import` flow; no import logic changed.

Repro account (390px, e2e harness): one finished workout today + one routine. Shots: `before-*.png` (workshop `0a2a4e7`), `after-*.png` (via `IMPORT_ENTRY_SHOTS=<dir> bun scripts/run-e2e.ts e2e/import-entry.spec.ts`).

| item | before | after | pass/fail |
|---|---|---|---|
| Today, day: import entry with a workout today | none (`before-today-day.png`) | "Import workouts from another app" under Start empty workout (`after-today-day.png`) | pass |
| Today, night | none (`before-today-night.png`) | same, night tokens (`after-today-night.png`) | pass |
| History, day: import entry with sessions listed | none (`before-history-day.png`) | entry above the list (`after-history-day.png`) | pass |
| History, night | none (`before-history-night.png`) | same, night tokens (`after-history-night.png`) | pass |
| Plan › Routines | none | entry under the New routine toolbar | pass (code; not screenshotted) |
| Tap target ≥ 48px | 44px, empty state only | 48px (`h-12`), asserted in spec | pass |
| Opens existing import flow | n/a | `/import` drop zone visible from Today and History (`e2e/import-entry.spec.ts`) | pass |
