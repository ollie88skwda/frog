# Frog: App Store listing pack

Bundle `com.olivernguyen.frog`, team `NJWLCA252M`, iPhone (portrait). Status 2026-12-02: branch work only, nothing uploaded.

## Listing
- **Name:** Frog: Training Lab Notebook (30 max; fallback `Frog`)
- **Subtitle:** Log lifts, find what works (30 max)
- **Category:** Primary Health & Fitness, secondary Productivity
- **Keywords (100 max):** `workout,gym,lifting,strength,log,tracker,sets,reps,RIR,progress,sleep,bodyweight,notebook,hypertrophy`
- **Support URL:** https://frog.olivernguyen.com/support
- **Privacy policy URL:** https://frog.olivernguyen.com/privacy (routed signed-out; deploys with the web app, so these URLs are live only after the next production deploy. Oliver's call.)
- **Marketing URL:** https://frog.olivernguyen.com
- **Support email:** niobium.co+frog@gmail.com
- **Copyright:** 2026 Oliver Nguyen

### Description
Frog is a training lab notebook, not a workout tracker. Log your sets (weight, reps, effort) and the conditions around them (sleep, bodyweight, caffeine, stress, meal timing), and Frog shows what your own data says.

- Fast logging: big number pad, last-time values as ghosts, rest stopwatch, optional rest reminder.
- Findings: honest statistics on your data with sample-size guardrails and a "correlation, not causation" note. No black-box AI.
- Plan: routines and programs, a library of 800+ exercises, machines.
- Progress: strength, volume, effort and body trends, records, monthly and year recaps.
- Your data is yours: export JSON or CSV any time through the iOS share sheet, delete your account in the app.

### Promotional text (170)
Every session is an experiment. Log the work and the conditions, and let your own numbers show what moves your lifts.

### What's new (1.0)
First release.

## Age rating answers
All "None": cartoon/fantasy violence, realistic violence, sexual content, nudity, profanity, horror, alcohol/tobacco/drugs, gambling, contests, medical/treatment info (training logs only, no medical advice), unrestricted web access = No, user-generated content shared with others = No (no social features). Resulting rating: **4+**.

## Privacy nutrition label
Tracking: **No** (no ads, no cross-app tracking, no analytics SDKs). Data **linked to the user, not used for tracking**, purposes "App Functionality" only:
- Contact info: Email address, Name (Clerk sign-in)
- Health & Fitness: Fitness (workouts, sets), Health (sleep hours, bodyweight, body measurements)
- User content: Photos (optional workout/progress photos), Other user content (notes)
- Identifiers: User ID (Clerk id)
Not collected: location, contacts, browsing history, purchases, diagnostics, usage data.

## Compliance map
| Guideline | Where |
|---|---|
| 5.1.1(v) account deletion | Settings > Delete account (type DELETE). `convex/account.ts` erases data, then deletes the Clerk user via `CLERK_SECRET_KEY`. |
| 4.8 Sign in with Apple | **Pending: submission on hold.** Prod Clerk has no Apple connection, so the native Apple button is hidden on prod (shown only when the Clerk instance enables Apple; `nativeSocialProviders` in `lib/native-oauth.ts`). Before App Store submission, add the prod Clerk Apple connection or the native Apple sheet (`VITE_APPLE_CLIENT_ID`). Google + email remain the sign-in options. |
| 5.1.1 privacy policy | `/privacy`, `/support` in app and at the public URLs; linked from Settings and the sign-in screen. |
| 4.2 minimum functionality | Native haptics, local rest reminder, iOS share sheet for exports, system-browser sign-in. |

## Review notes (paste into App Review Information)
> Frog is a training log. Sign in with the demo account below (email + code, no password), or with Google. After sign-in: Today tab > Start workout, log a set with the number pad (haptic tap), Progress and Plan tabs show history and routines. Settings (You > Settings) has Export (share sheet), Privacy and support, and Delete account (type DELETE). Deleting an account erases all data and the sign-in record. Rest reminder (Settings > Workouts) asks for notification permission only when turned on.

**Demo account plan (Oliver to create on PRODUCTION Clerk at submission):**
1. Create user `frog-review@<a domain Oliver controls>` in the production Clerk dashboard (or sign up in the app).
2. Clerk email-code accounts have no static code, so either (a) enable a password for this user in the dashboard and give Apple email + password, or (b) forward that mailbox so Oliver can read the code during review. Recommended: (a) with the sign-in form's password step enabled.
3. Seed sample data: `bun scripts/seed-dev-account.ts` pointed at the production Convex with the demo user's id (Oliver-approved prod write only).
4. Put credentials in App Store Connect > App Review Information > Sign-in required. Never commit them.
(On DEV, `*+clerk_test@example.com` accepts code `424242`.)

## Screenshots (6.9" 1320x2868 and 6.5"; capture in simulator iPhone 17 Pro Max)
1. Today (hero + next workout)
2. Live workout with number pad open
3. Finish summary with a PR
4. Progress > Strength trend
5. Findings / Coach insight card
6. Plan > routine builder
7. Settings > Export + Privacy and support (optional)
Capture: `xcrun simctl io <udid> screenshot`. Seed a realistic account first.

## Human-only steps left for submission
1. Apple Developer: create App ID `com.olivernguyen.frog` with **Sign in with Apple** capability; add an entitlements file (`com.apple.developer.applesignin = Default`) to the Xcode target.
2. Clerk Apple connection: create a **Services ID** (e.g. `com.olivernguyen.frog.web`), a Sign in with Apple **Key** (.p8, key id) and enter Team ID `NJWLCA252M`, Services ID, key id and .p8 in Clerk (dev shared credentials work only for testing). To enable the native Apple sheet, set `VITE_APPLE_CLIENT_ID=com.olivernguyen.frog` and use the Apple connection's native bundle id in Clerk.
3. Production Clerk: add redirect URL `com.olivernguyen.frog://oauth-callback`, enable Google and Apple; set `CLERK_SECRET_KEY` on the production Convex deployment; run the Convex push. Point `apps/web/.env.ios` at production Convex + Clerk for the release build.
4. Deploy the web app (privacy/support URLs must be public before submitting) and verify https://frog.olivernguyen.com/privacy.
5. Production backend: the iOS build must not use the tailnet dev URL.
6. Create the App Store Connect record, fill this listing, privacy label, age rating, review notes and demo account; upload screenshots.
7. Archive in Xcode (team NJWLCA252M), upload to TestFlight, then submit.
