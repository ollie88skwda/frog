This is **the Frog product**: an iPhone app (Expo/React Native). There is no website; "the site" means this app. Read the root `AGENTS.md` first and never touch `archive/web`. Its behavior is defined here and in `packages/core` / `crates/`, not by anything archived.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Which component for which job

All from `src/ui`. Do not build a local copy; if one is missing something, extend it there. `/dev/kit` (dev builds) shows them.

| Job | Use |
|---|---|
| Pushed screen | `Page` (Back, title, up to two actions). The main button goes in `footer`. Tab roots keep `Header`. |
| Bottom sheet | `Sheet`, always with a `title`. It has the one X: no extra Close, Done or Cancel. `footer` only for a button that commits; `scroll` for long content. Close one sheet before opening the next. |
| Main action | `Button kind="fern" full`, one per view. `size="large"` only for Log and a wizard's Next. |
| Other actions | `Button kind="ghost"`; `kind="danger"` only when it destroys data |
| Destroys something for good | `confirmDestructive({ title, message, action, onConfirm })`; `action` repeats the thing: "Delete routine". No tap-twice, no `Dialog danger` in new code. |
| Can be undone | Do it at once, then `toast(message, undo)`; `UndoBar` inside the workout. Close an open sheet first, or the toast is hidden behind it. |
| Editor with unsaved changes | `const guard = useUnsavedGuard(dirty)`. Call `guard.allow()` before leaving after a save; use `guard.ask(close)` for a sheet's X. |
| Start a workout | `useStartWorkout` in `features/session/start.ts`, never `session.start` on its own. If one is already open the engine refuses (`SESSION_OPEN`) and it offers to continue that one. Catch other errors yourself. Today and Plan buttons use `useStartFromPlan` in `features/plan/start.ts`, which wraps it, sends the check-in and shows the error. |
| Row that goes somewhere | `NavItem` in a `NavGroup` |
| Row that does something | `MenuRow` in a `NavGroup`; destructive last |
| On or off | `Switch2` (never React Native's `Switch`) |
| Small count or nudge | `Stepper` |
| Weight, reps, RIR | the ruler in `features/logger` |
| Pick one of a few | `Chip`s, or `Segmented` for views of one thing |
| Search | `SearchField` |
| Text | `TextField` |
| Nothing to show | `EmptyState` with its `action` |

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
