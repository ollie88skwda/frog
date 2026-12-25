# Frog mobile: required testIDs (WP13 contract)

Author: WP13 (independent test harness). Flows in `apps/mobile/e2e/flows/*.yaml` and the audit in `apps/mobile/e2e/lib/ui-audit.ts` target ONLY these ids (RN `testID` becomes the iOS accessibilityIdentifier). Builders add them; do not rename without telling WP13. Missing id = check reports `pending`, never fake-pass.

Rules for every screen
- Root view: `screen-<name>` (below). Scroll container, if any: `screen-<name>-scroll`.
- Every Pressable/Button/Switch/TextInput that is a named behavior gets an id; lists use `<prefix>-<id>` (row id is the entity uuid, or index `-0` for first row in fixtures).
- Touch targets >= 44x44 pt (hit area counts, via hitSlop is NOT counted by the audit: use real frame or `minHeight/minWidth`). Body text >= 17 pt, nothing < 13 pt, no horizontal overflow (content frame within 390 pt width).
- Text that carries a number the test reads (weight/reps/RIR/timer) must expose it as accessibilityLabel/value AND visible text.
- Test mode: `FROG_E2E=1` launch arg -> boot seeds fixture DB (21k sets) and a fake user; `-FROG_OFFLINE 1` forces transport offline; `-FROG_SYNC_URL <url>` + `-FROG_TEST_JWT <jwt>` point sync at the local test backend. WP5 owns these switches.

## Shell / boot (WP5)
| id | what |
|---|---|
| `boot-ready` | invisible marker view, rendered on the first frame that shows tabs (perf: cold start end) |
| `tab-today` `tab-plan` `tab-progress` `tab-you` | tab bar buttons |
| `sync-pill` | small status text ("N to sync" / "offline" / ""); value in accessibilityValue |
| `error-banner` | any blocking error banner |

## Today (WP7)
`screen-today`, `today-resume` (Resume active session card), `today-start-routine-<i>` (suggested/next routine start), `today-start-empty` (empty workout), `today-readiness` (opens the check-in sheet, `readiness-done`), `today-all-muscles`, `today-last-session`, `today-history`.

## Session (WP6): design C Dock, 390x844, pad up by default
| id | what |
|---|---|
| `screen-session`, `session-timer`, `session-progress` ("2 of 5") | top bar |
| `session-exercise-title` | current exercise name |
| `session-set-no` | "Set 3" label |
| `session-tab-weight` `session-tab-reps` `session-tab-rir` | value tabs; accessibilityValue = current value |
| `session-pad` | the number pad container (visible = pad up) |
| `pad-key-0` .. `pad-key-9`, `pad-key-dot`, `pad-key-back`, `pad-key-next` | pad keys |
| `session-log` | the Log key (works from any field; one tap logs) |
| `session-log-label` | text of the Log button: "Log 100 kg × 5 · 3 RIR", "Log warm-up …", "Save changes" |
| `session-logged-<n>` | logged row n (1-based); accessibilityLabel "175 lb x 8 RIR 2" |
| `session-last-time` | previous values card |
| `session-rest` | rest bar/tile count-up; accessibilityValue seconds |
| `session-pr-banner` | PR banner |
| `session-save-error` | "Set n not saved. Retry" banner; `session-retry` retry button |
| `session-undo` | undo toast action |
| `session-prev-exercise` `session-next-exercise` | (swipe also) |
| `session-menu` | Exercise options: `session-menu-swap|warmup|plates|history|setup|machine|rest|more|later|remove`; More settings holds `session-menu-sides|firstSide|unit|superset`; `session-finish` is in the top bar |
| `session-edit-delete`, `session-edit-cancel` | trash and X at the top of a logged set being fixed (one tap, then Undo) |
| `session-remove-queued`, `warmup-remove` | remove a waiting warm-up or added set |
| `session-add-exercise-inline` | add exercise, after the last lift |
| `session-add-exercise` | add exercise; picker: `picker-search`, `picker-row-<id>` |
| `finish-confirm`, `finish-title`, `finish-notes`, `finish-update-routine` and `finish-update-structure` (switches), `finish-duration` (past day), `finish-add-photo`, `finish-summary` | finish flow |
| `session-discard` | last item of the All exercises sheet (`session-progress`), then the system confirm "Discard workout" |
| `session-draft-indicator` | present while unlogged draft exists |

## History / calendar (WP7)
`screen-history`, `history-row-<id>` (accessibilityLabel includes title/date; an open workout opens the live one), `history-log-past` (+ `log-past-start`), `history-calendar`, `screen-history-detail`, `history-edit`, `history-edit-done`, `history-menu-btn`, `history-delete` (in the menu), `set-edit-<id>`, `set-edit-save`, `set-edit-delete`, `session-date-input`, `date-save`, `screen-calendar` (opens `?month=YYYY-MM`), `cal-view-<month|year>`, `calendar-day-<YYYY-MM-DD>`, `cal-log-workout`, `cal-future`.

## Plan (WP8)
`screen-plan`, `plan-segment-routines|library|programs`, `routine-row-<id>`, `routine-start-<id>`, `screen-routine-edit`, `routine-name`, `routine-save`, `library-search`, `exercise-row-<id>`, `exercise-create`, `exercise-name`, `exercise-save`, `screen-exercise-detail`, `program-row-<id>`.

Also on the plan side: `today-build`, `today-lifts-toggle`, `screen-trainer`, `trainer-menu`, `trainer-settings|edit|change|remove`, `trainer-start-next`, `trainer-progress`, `progress-report`, `apply-progression-<routineId>`, `apply-progression-confirm`, `routine-start`, `routine-reorder-done`, `routine-ex-<i>-set-<n>-tab-weight|reps|rir`, `...-weight|reps|reps-max|rir-min|rir-max` (ruler), `set-remove`, `set-all-apply`, `routine-picker-new`, `routine-picker-add`, `exercise-metric`, `record-<i>`, `confidence-open`, `exercise-more-fields`, `machine-more`, `machine-delete`, `metric-<id>`, `condition-menu-<id>`, `metric-delete`, `sync-fix`.

## Progress (WP9)
`screen-progress`, `progress-search`, `progress-result-<id>`, `progress-summary`, `progress-empty`, `progress-empty-start`, `progress-pin-<id>`, `progress-all-lifts` (All exercises), `progress-segment-<strength|volume|effort|coach|lab>` (open `screen-insight-<name>`; effort is on All exercises), `progress-segment-body` (opens `screen-measures`), `progress-records`, `progress-monthly` (Reports), `progress-range` + `progress-range-<r>` (menu), `lifts-<up|holding|stuck|unsure>`, `lift-<id>`, `volume-view-<list|map>`, `volume-total`, `stats-week-prev|label|next`, `stats-dist-chart`, `coach-dismiss-<id>`, `coach-dismiss-all-<rule>`, `progress-chart-<n>`, `screen-records`, `records-search`, `records-share-open`, `records-exercise-<id>`.
Reports: `screen-monthly` / `screen-year`, `reports-back`, `reports-<month|year>`, `monthly-picker-prev|label|next`, `year-picker-prev|label|next`, `monthly-summary`, `monthly-calendar` (opens `/calendar?month=`), `stats-favorites`.
Measures: `screen-measures`, `measure-date`, `measure-date-prev|next`, `measure-field-<key>`, `measure-more`, `measure-add` (Save), `measure-photo-add`, `measure-metric`, `measure-average`, `measure-row-<date>`, `measure-older`, `measures-more`, `measures-share-btn`, `measure-delete-<date>` (in the ··· sheet), `photo-remove`, `photo-compare-open`.

## You / auth / settings (WP10)
`screen-you`, `screen-auth`, `auth-email`, `auth-code`, `auth-submit`, `you-settings`, `you-history`, `you-import`, `you-calendar`, `you-body-log`, `you-machines`, `you-metrics`, `you-rules`, `you-changelog`, `you-help`, `screen-settings`, `settings-open-<units|workout|coach|export|account>`, `settings-import`, `settings-units`, `settings-sign-out`, `signout-warning` (unsynced ops warning), `signout-force`, `settings-delete-account`, `delete-confirm`, `screen-changelog`, `screen-privacy`, `profile-edit`, `screen-profile`, `profile-save`, `report-problem`, `support-link`, `privacy-link`, `review-confirm`.

## Widget / Live Activity (WP11, XCUITest, not Maestro)
Widget bundle id `com.olivernguyen.frog.FrogWidget`. Elements by accessibilityIdentifier in the widget: `widget-exercise`, `widget-weight-reps`, `widget-log` (the one big Log button). Live Activity: `la-log`, `la-rest`. App group file: `group.com.olivernguyen.frog/widget-plan.json`.

## Dev hooks (WP5, only when FROG_E2E=1)
`dev-engine-probe` screen (route `/dev/probe`) with: `probe-outbox-count` (text), `probe-set-count` (text), `probe-sync-run` (button), `probe-kill-network` (toggle), `probe-seed-21k` (button), `probe-wipe`. Perf and sim flows use these; real screens must not depend on them.

## Brand restyle (web parity)
| id | what |
|---|---|
| `session-now-menu` | "Now" strip set menu |
| `session-sets-menu` `session-sets-now` `session-sets-add` `session-sets-warmup` | that menu and its rows |
| `session-set-note` `session-set-note-input` `session-set-note-done` | per-set note (exercise note stays `session-note`) |
| `session-top-set` | TOP SET mark |
| `you-tab-profile` `you-tab-settings` | You tab chips |
| `goal-info` `progress-section-info` `measures-about` | info buttons |

Import: `today-import`, `import-workouts-link` (History, empty Plan), `screen-import`, `import-file-btn`, `import-photo-btn`, `import-text`, `import-read-text`, `import-error`, `import-review`, `review-session-include`, `review-sets`, `review-already`, `review-confirm`, `import-done`, `import-view-history`
