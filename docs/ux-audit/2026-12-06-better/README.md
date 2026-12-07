# Phone polish with the better-* skills, 2026-12-06

Branch `fm/frog-ios-polish2` off `ios/capacitor-20261130`. The session screen came first (the boss's five asks), then the rest of the app was checked at phone width against better-interface (accessibility, layout, writing, typography, color, UI) and better-motion.

Measured in two places. The first is the real Capacitor shell (WKWebView, `capacitor://localhost`) on the iPhone 17e (390×844) and on a fresh iPhone 17 Pro (402×874) simulator, iOS 26.5. That build is `VITE_E2E=1 --mode ios`, pointed at a throwaway local Convex backend with a minted test identity. Real taps and drags came from Maestro, and per-frame samples came from an in-page `requestAnimationFrame` probe read over the Web Inspector (`ios_webkit_debug_proxy`). The second is Chrome at 390×844 (Playwright, `e2e/session-better.spec.ts`). The 17 Pro that was already booted was running another lane's Maestro flow, so it was left alone and a separate 17 Pro was created for this check.

## The boss's session asks

| # | Ask | Chrome 390 | iPhone 17e app | iPhone 17 Pro app | Evidence |
|---|---|---|---|---|---|
| 1 | Number pad open/close slides and fades (transform + opacity only) | PASS | PASS: open is 317 ms over 21 frames, the sheet goes 180→0 px while the pad fades 0→1, worst gap 23 ms. Close is 208 ms over 16 frames, 0→171 px and 1→0. Only `transform` and `opacity` animate. | PASS: open is 332 ms, 190→0 px and 0→1. Close is 206 ms. The single 42 ms gap is the React commit *before* the first moved frame (the sheet is held at its start pose), so no skipped motion. | `ios/*-session-pad.jpg`, `web/session-pad-open.jpg` |
| 2 | Logger overlays the page, title stays visible, including after moving to the next exercise | PASS | PASS: the title's top stays at 113 px through pad open, pad close, collapse, expand, the prev button and a swipe | PASS: the title stays at 128 px through the same steps | `web/before/session-pad-open.jpg` (title and note pushed off screen) vs `web/session-pad-open.jpg`, `ios/17e-session-pad.jpg` |
| 3 | Exercise notes always visible once written | PASS | PASS: "Setup & form" and the note show inline above the sets, and they stay visible with the pad open | PASS | `ios/17e-session.jpg` |
| 4 | Logger drags down to show the sets and back up, with a visible grab handle | PASS (mouse drag, tap, keyboard) | PASS: a real finger drag tracks the finger (sheet 0→277 px), it snaps collapsed and set 1 shows above the peek. Dragging up restores it. A tap on the handle toggles it. | PASS: same, 0→280 px | `ios/*-session-collapsed.jpg`, `web/session-collapsed.jpg` |
| 5 | No jitter, double animation or jumps | PASS | PASS: only one element animates per gesture, the title never moves, and there are no layout-property animations. The exercise switch is one 183 ms slide. | PASS | frame data above |

## Item | before | after

| Item | Before | After |
|---|---|---|
| Logger panel layout | It sat in normal page flow under the set list. Opening the pad grew it, which pushed the list, the note and the exercise title up and off screen (`web/before/session-pad-open.jpg`). | `LoggerSheet` (`components/session/logger-sheet.tsx`) is an overlay pinned to the bottom. The list keeps a bottom inset equal to the sheet's resting height, so the last set sits right on the sheet. The open pad grows the sheet over the list, and nothing above it moves. |
| Number pad motion | One FLIP of the panel *and* a counter-move of the dock, inside a layout that also shifted the page. It read as a snap. | `pad-sheet.ts` moves one layer (`[data-logger-body]`) 180–190 px→0 on the sheet curve and fades the pad 0→1, in 280/200 ms (in/out). Reduced motion becomes a cross-fade with no travel. |
| Collapse to see sets | Not possible | Grab handle (36×4 bar, 44 px hit area) drags the sheet down to a peek of the Now row and back up. It snaps to the nearer end or follows a flick. A tap, Enter or Space toggles it (`aria-expanded`, labelled). Touching the peeking sheet brings it back up. The collapse moves the outer layer and the pad moves the inner one, so the two transforms never fight. |
| Exercise notes | The setup note was clamped to two lines inside the scrolling area, so it scrolled away under the set list and the pad. The routine's note for the exercise wasn't shown during the workout. | Both show inline under the title, each with a small label ("Setup & form", "Routine note"). Long notes scroll inside a capped box (18/14 dvh), so the list never disappears. A tap on the setup note still opens its editor. |
| Hover on touch | `hover:` fills stuck after a tap on the phone (a tapped row kept its hover color) | `@custom-variant hover` → `@media (hover: hover)` in `theme.css`. The WIP version of this line used the short form, which Tailwind v4 compiled to *nothing* and silently dropped every `hover:` utility (46 CSS warnings). Rewritten with `@slot`: hover now only applies where a pointer can hover, and the build is clean. |
| Headings and paragraphs wrap | Lopsided two-line headings and single-word last lines | `text-wrap: balance` on h1–h4 and `pretty` on p/li (base layer) |
| Settings segmented controls | Toggle buttons with no group name or pressed state for VoiceOver | `role="group"` named by the row's label, and `aria-pressed` on each option |
| Switch and checkbox off state | `bg-hover` with no visible edge. On a white card the off switch was nearly invisible (fails non-text contrast). | The off track uses the field-line role `--color-border-field` and the on state uses `--color-accent-mark` |
| Nav landmarks | Two unnamed `<nav>`s (sidebar and phone tab bar), plus a redundant `title` tooltip on visibly labelled tabs | `aria-label="Main"` on both, and the duplicate `title` is gone |
| Readiness strip and conditions | Sleep chip was announced as a bare number, and the yes/no condition switches had no accessible name | Sleep chip: `role="status"`, read as "Sleep 7 hours" or "Sleep not set". Each switch is named by its condition. |
| Import buttons on Today and History | "Coming from another app?" (a question as a button label) | "Import from another app" (verb first, per better-writing) |
| Profile stat tiles | The Workouts tile was vertically centered while the Consistency tile beside it was top-aligned, so the two labels sat at different heights | Both are top-aligned, so the labels share an edge |
| Other screens (Today, Plan, Progress, History, You, Settings, Rules, Import, Auth) | No horizontal overflow at 390 px (`web/screens-before/facts.json`). Small icon controls (ⓘ, tier badges) already reach 44 px through `::after` hit areas. Colors pass contrast: secondary text `#5d4f4a` on surface `#fffefb` is about 8:1. | No change needed beyond the rows above. `web/screens-after/*`, `ios/17e-*.jpg`, `ios/17pro-*.jpg` |

## Checks

- `bun run typecheck`, `bun run lint` (biome): pass.
- `bun run --cwd apps/web build`: pass, with zero CSS warnings (46 before the hover fix). `scripts/check-bundle.ts`: initial JS 176.9 kB gz (budget 220).
- Session e2e (`e2e/session-*`, `e2e/spotlight-*`, `e2e/finish-flow`, plus the new `e2e/session-better`): 62 passed, 9 skipped, 1 failed. The failure is `session-ux2.spec.ts:106` (per-side pad open), which also fails on the untouched base branch (see `docs/ux-audit/2026-12-06-ios/README.md`), so it is not from this change.
- `e2e/better-screens.spec.ts` is evidence-only (`BETTER_SCREENS=before|after`) and skipped otherwise.
- Not verified: a physical iPhone (120 Hz, real touch latency).
