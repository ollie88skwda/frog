# iOS app UI audit, 2026-12-06

Branch `fm/frog-ios-ui-audit` off `ios/capacitor-20261130`. Measured in the real Capacitor shell (WKWebView, `capacitor://localhost`), not Mobile Safari: iPhone 17 Pro (402×874 pt) and iPhone 17e (390×844 pt) simulators, iOS 26.5. The app was a `VITE_E2E=1 --mode ios` build pointed at a throwaway local Convex backend with 12 weeks of seeded history, so no real account or production data was touched. The WebView was driven through the Web Inspector (`ios_webkit_debug_proxy`). Each animation was measured two ways: a per-frame `requestAnimationFrame` probe of element positions, and `simctl recordVideo`, whose variable-frame-rate timestamps show the actual paint cadence.

## Findings and fixes

| Item | Before | After |
|---|---|---|
| **Session screen cut off at the bottom** (the boss's report) | The session column was sized `visualViewport height − header`, but in the app `#root` also has a 62 px status-bar/Dynamic Island inset on top. The column overran the screen by exactly that inset: the Log button sat at y 842–902 on an 874 pt screen, so it was half off-screen, with the home indicator over it. When the pad opened, the bottom key row went too. `before/session-17pro.jpg`, `before/session-pad-17pro.jpg` | New `--app-top` token (`env(safe-area-inset-top)` in the app, `0` on the web), and the column subtracts it. Log sits at y 780–840 with 34 pt of home-indicator clearance on the 17 Pro, and at y 751–810 on the 17e. The pad, ruler, Log and set list all fit, with the pad open or closed. `after/session-17pro.jpg`, `after/session-pad-17pro.jpg`, `after/session-17e.jpg`, `after/session-pad-17e.jpg` |
| **Sheets started half-way up** (Finish, Plates, Setup, Switcher, every mobile `DialogContent`) | Mounting the sheet's content takes one frame of 40–150 ms in WKWebView. WebKit starts the animation clock *before* that frame, so the first visible frame of the 280 ms slide was already 25–55% of the way up (probe: first frame at y 480–547 of a path from 874 to 168). On a phone this reads as the sheet "popping" and then easing. | `usePainted()` (`lib/motion.tsx`) holds the sheet and scrim at their start pose until the first frame has painted, then starts the slide. This is the same double-rAF trick the number pad already used. The first visible frame is now at y 874, then 850, 724, 569…, so the whole path plays. `motion/after-sheet.mp4`, `motion/strip-after-sheet.jpg` |
| **Exercise switch slide skipped its first half** | Same cause. The new exercise's first visible frame was at x 25 px and 73% opacity (of 56 px / 40%), so the slide looked like a jump plus a short settle. | `ExerciseSlide` wrapper (session.tsx) gates the slide on `usePainted()`. It is its own component so the hold-then-go re-render touches only the wrapper, never the spotlight. Frames now run 56 → 50 → 34 → 22 → 15 … 0 px with opacity 0.40 → 1, all at ~16.7 ms. `motion/before-swipe.mp4` vs `motion/after-swipe.mp4`, `motion/strip-*-swipe.jpg` |
| Text selection and the copy callout on long press | `body` was `user-select: text` and `-webkit-touch-callout: default`, so a long press on a set row, an exercise name or a stat selected the text and raised the iOS copy/look-up menu. That gives the web away instantly. | In the native shell only, chrome is `user-select: none` with the callout off. Inputs, textareas, contenteditable and anything marked `.select-text` stay selectable. The web build is unchanged. |
| Page rubber-band behind the fixed tab bar | `overscroll-behavior: auto` on `<html>`. Capacitor already sets `bounces=false` on the outer scroll view, so this is belt-and-braces. | `html.native { overscroll-behavior: none }` and `#main { overscroll-behavior-y: contain }`. Inner lists still bounce, which is the native iOS feel. The page frame itself never drags. |
| Status-bar text ignores the in-app theme | `UIViewControllerBasedStatusBarAppearance` follows the OS. With Night picked in Settings on a phone in light mode, the clock and battery would draw dark-on-dark. | `syncStatusBar()` (`lib/native.ts`, `@capacitor/status-bar`, already a dependency) runs on boot and on every mode change. `after/session-night-17pro.jpg` |
| Tap highlight | Already transparent app-wide (`-webkit-tap-highlight-color` in the base layer). | Kept, and also set on `html.native body`. |
| Number pad open/close | Already transforms-only (FLIP, `pad-sheet.ts`), with an even ~16.7 ms cadence in WKWebView: 280 ms open, 200 ms close, Log never moves. The only problem was that the bottom of it was clipped (row 1). | Unchanged motion. Now fully on screen. `motion/before-pad-open.mp4` vs `motion/after-pad-open.mp4` |
| Log a set → set row, rest stopwatch, PR banner | One 63 ms commit frame, then the PR banner fades in over 150 ms and the new set row morphs in place. No layout animation, no double animation. | Unchanged. `after/session-logged-pr-17pro.jpg` |
| Set ⋯ menu, session ⋯ menu | Shared `float-in` (opacity + 4 px, 150 ms), fully on screen. | Unchanged. `after/session-set-menu-17pro.jpg`, `after/session-menu-17pro.jpg` |
| Page push (Today → workout) and tab cross-fades | View Transitions are supported in this WKWebView (iOS 26 WebKit), so the slides run as compositor snapshots: 270 ms push at an even 15–17 ms cadence. | Unchanged. `motion/after-push.mp4` |
| Other screens: Today, Plan (program, routines, library), Progress (all segments), History, You, Settings, Rules, Import, Measures, Calendar, Trainer | No horizontal page overflow on either phone. Every scrolling page ends with its last item above the tab bar and the Resume pill. The only elements wider than the screen are the intended horizontal chip scrollers (library filters, the Progress range chips, Measures tabs). | No change needed. `before/screens-17pro-sheet{1,2}.jpg`, `after/screens-17pro-sheet.jpg`, `after/screens-17e-sheet.jpg` |
| Lint on the base branch | `biome check` failed on the iOS branch: formatting in `capacitor.config.ts`, `main.tsx` and the asset catalogs' `Contents.json`, unsorted imports in two files, an optional-chain fix and one unused suppression. | Safe autofixes applied, and `bun run lint` passes. |

Frame cadence from the recordings (ms between painted frames, animation run only):

| Clip | Frames | Span | Worst gap |
|---|---|---|---|
| pad open, before / after | 21 / 19 | 342 / 300 ms | 32 / 22 ms |
| pad close, before / after | 14 / 13 | 232 / 223 ms | 37 / 33 ms (the commit frame) |
| exercise swipe, before / after | 13 / 14 | 193 / 250 ms | 18 / 52 ms (the deliberate held first frame, then 13–20 ms) |
| Finish sheet, after | 20 | 318 ms | 20 ms |
| page push, after | 18 | 270 ms | 22 ms |

## Verdict

**Capacitor is OK. I don't recommend an Expo rebuild.**

After these fixes, the session screen feels native-smooth in the Capacitor app on both phone sizes. Every session animation is transform/opacity only on one motion scale (150/200 ms, and 280/200 ms for sheets, on one curve). Each one now plays its full path at a steady ~60 fps in WKWebView, and nothing on the screen is clipped. The "animations just aren't good" report came from two web-view-specific bugs, not from a ceiling in the platform. The first was the clipped bottom edge, which made the pad look like it slid under the screen. The second was WebKit starting animation clocks before the heavy mount frame, so sheets and the exercise slide visibly jumped and then eased. Both are fixed at the root (`--app-top`, `usePainted`).

What a web view still can't fully match (honest list, none of them blockers for a training log):

1. **Interruptible, finger-tracking gestures.** The exercise swipe fires on touch-end. It does not follow the finger and spring back the way a UIKit page view does, and the sheets can't be dragged down to dismiss. Both could be built in JS (pointer-tracked transforms), but they would never get UIKit's velocity hand-off for free. This is the most "web" thing left.
2. **The system keyboard.** For text fields like notes and the finish title, iOS overlays the keyboard instead of resizing the web view. The app already compensates with `visualViewport` (session column, sheet `translate`), but the shift lands one frame after the keyboard starts moving rather than in lockstep. The number pad is in-app, so the logging path never touches this.
3. **ProMotion 120 Hz.** WKWebView's `requestAnimationFrame` and WAAPI run at 60 Hz by default. The simulator shows the same, and real 120 Hz in a web view depends on iOS settings Apple controls. On a 17 Pro a native app's scroll and sheet motion can look slightly crisper.
4. **First-mount cost.** Opening a sheet still pays one 40–150 ms render frame (React mounting the content). `usePainted` hides this as a short pause before the slide instead of a skipped slide, but a native sheet would start instantly.

None of these justify rewriting a 7,000-line session screen, the findings engine UI and the import pipeline. An Expo rebuild would trade them for months of parity work, plus a second implementation of everything the AGENTS.md "one matcher / one rule" notes warn against. If (1) turns out to matter after the boss tries the new build, the cheaper next step is a pointer-driven swipe and drag-to-dismiss inside the current app.

## Checks

- `bun run --cwd apps/web build`: passes. `scripts/check-bundle.ts`: initial JS 176.9 kB gz (budget 220), no dev markers.
- `bun run typecheck`, `bun run lint`: pass.
- Session e2e (`e2e/session-*`, `e2e/spotlight-*`, `e2e/finish-flow`): 60 passed, 9 skipped, 2 failed. Both failures (`session-ux2.spec.ts:106` per-side pad open, `spotlight-input.spec.ts:39` ghost tap) fail the same way on the untouched base branch `origin/ios/capacitor-20261130`, so they come from it and this change does not cause them.
- Not verified here: a physical iPhone (120 Hz, real touch latency). The simulator shows the layout and frame pacing, but a real device is the final check.
