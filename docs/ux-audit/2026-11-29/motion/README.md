# Session motion pass (2026-11-29)

Branch `fm/frog-session-motion`, base 0a2a4e7. Recorded on the iOS Simulator, iPhone 17 `AD8A9EEB`, Mobile Safari, using `simctl io recordVideo` while `sim-flow.yaml` (Maestro) ran: tap the active weight box (pad opens), tap above the panel (pad closes), then swipe to the next exercise. Both builds ran against the same local backend and the same seeded session. Each strip shows **every frame the simulator captured**, left to right, cropped to the entry panel. The simulator only records a frame when the screen changes, so a strip with 1 or 2 frames means the change happened in a single step.

| item | before | after |
|---|---|---|
| Pad open | ![](pad-open-before.png) The pad appears fully formed in one frame, the panel jumps up 172 px and the set list snaps. | ![](pad-open-after.png) The panel and pad rise over 280 ms on the shared ease-out, coming up from behind Log. Log stays where it is, and the set list above moves up with the panel's top edge. |
| Pad close | ![](pad-close-before.png) Gone in one frame. | ![](pad-close-after.png) Slides back down behind Log over 200 ms on the ease-in, then unmounts. |
| Exercise swipe | ![](swipe-before.png) A 200 ms slide, but the ruler played its own 180 ms nudge inside it, so two motions overlapped. | ![](swipe-after.png) One 200 ms slide. The ruler's nudge now plays only when the selected value changes inside a panel. |

Frame-sampled in headless WebKit (390x844): the pad's top goes 585, 581, 561, 530, 503 … 413 px over 280 ms, while Log's top stays at 595 px in every frame. The regression check is `e2e/session-drum-tape.spec.ts` "pad motion". It fails on 0a2a4e7 (1 distinct pad position) and passes on this branch.

## What changed

- **Number pad** (`components/session/pad-sheet.ts`): the layout changes at once and the panel, the Log dock and the set list are animated back from where they were using `translateY` only (FLIP). Nothing animates height. While the slide runs, the set list keeps its larger size, so nothing above clips. A toggle mid-flight starts from the on-screen position, so there's no jump. The active value is brought into view with a smooth scroll during a pad toggle. Log's "armed" pulse now waits until the pad has finished closing, so the two motions never overlap.
- **Tokens** (`lib/motion.tsx`, `styles/theme.css`): new `--dur-sheet-in` 280 ms / `--dur-sheet-out` 200 ms (`SHEET_IN` / `SHEET_OUT`), still on the one `--ease` curve, with the ease-in for exits. Mobile dialog sheets (setup, set details, switcher, finish, plates) use the same pair, replacing 200 ms in / a 150 ms fade-out. Also added a `cssEase()` helper.
- **Set list**: a new or removed set row used to animate `height`, which re-laid-out the bottom-anchored column on every frame. It now rises in with opacity + 6 px `y` and fades out.
- **Ruler**: its mount nudge no longer plays inside the exercise slide or when a new set appears, and it now uses the shared 150 ms timing.
- **Exercise dots**: `transition-all` became `transition-colors`, so the width change no longer animates layout.
- **Set menu (⋯)**: it now uses the shared `float-in` entrance that the other popovers use.
- Unchanged and already fine: the PR banner (`float-in`), the rest timer (only a pulse dot, numerals never move), the tape glide (rAF on canvas).
- Reduced motion: the pad hook skips animation entirely. Motion's `reducedMotion="user"` and the global CSS rule cover the rest.
