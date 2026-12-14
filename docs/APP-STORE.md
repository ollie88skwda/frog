# Frog: App Store listing pack

Bundle `com.olivernguyen.frog`, team `NJWLCA252M`, iPhone (portrait). Status 2026-12-10: ASC record exists (app id 6845401473); build 3 (store variant) uploaded from branch `fm/frog-appstore-1210`.

## Listing
- **Name:** Frog: Training Lab Notebook (30 max; fallback `Frog`)
- **Subtitle:** Log lifts, find what works (30 max)
- **Category:** Primary Health & Fitness, secondary Productivity
- **Keywords (100 max):** `workout,gym,lifting,strength,tracker,sets,reps,RIR,progress,sleep,bodyweight,notebook,hypertrophy`
- **Support URL:** https://frog.olivernguyen.com/support
- **Privacy policy URL:** https://frog.olivernguyen.com/privacy (routed signed-out; live since the 2026-12-09 deploy)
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
All "None": cartoon/fantasy violence, realistic violence, sexual content, nudity, profanity, horror, alcohol/tobacco/drugs, gambling, contests, medical/treatment info (training logs only, no medical advice), unrestricted web access = No, user-generated content shared with others = No (the store build hides other users' shared exercises; see Compliance map). Health or Wellness Topics = **Yes** (workout, sleep and bodyweight logging). Resulting rating: **9+** (matches App Store Connect).

Demo account for App Review: `frog.review@olivernguyen.com` exists in prod Clerk; credentials are in `~/.frog/appreview.txt` (never commit or print them).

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
| 4.8 Sign in with Apple | **Open, blocks submission (2026-12-13).** The store build shows "Continue with Google" again (Oliver: Google must work in his TestFlight app; App Store submission is on hold). Offering Google means Sign in with Apple (or an equivalent privacy-preserving option) is required before submitting: prod Clerk needs an Apple connection or the native Apple sheet (`VITE_APPLE_CLIENT_ID`) wired against prod. The Apple button shows automatically once either exists; until then it is hidden. Email sign-in stays. Web keeps Google (+ Apple where enabled). |
| 1.2 UGC | Store build hides other users' shared exercises (`useExercises` filters rows with `ownerId null` and a `createdBy` that is not the signed-in user). No report/block tooling needed because nothing from other users is shown. Web unchanged. |
| Privacy manifest | `apps/web/ios/App/App/PrivacyInfo.xcprivacy`: no tracking, collected types match the label above, required-reason APIs UserDefaults CA92.1 + file timestamp C617.1 (Capacitor Filesystem). |
| 5.1.1 privacy policy | `/privacy`, `/support` in app and at the public URLs; linked from Settings and the sign-in screen. |
| 4.2 minimum functionality | Native haptics, local rest reminder, iOS share sheet for exports, system-browser sign-in. |

## Review notes (paste into App Review Information)
> Frog is a training log. Sign in with the demo account below (email + password, no social login). After sign-in: Today tab > Start workout, log a set with the number pad (haptic tap), Progress and Plan tabs show history and routines. Settings (You > Settings) has Export (share sheet), Privacy and support, and Delete account (type DELETE). Deleting an account erases all data and the sign-in record. Rest reminder (Settings > Workouts) asks for notification permission only when turned on.

**Demo account plan (Oliver to create on PRODUCTION Clerk at submission):**
1. Create user `frog-review@<a domain Oliver controls>` in the production Clerk dashboard (or sign up in the app).
2. Enable a password for this user (prod Clerk already shows a password field) and give Apple email + password.
3. Seed sample data: `bun scripts/seed-dev-account.ts` pointed at the production Convex with the demo user's id (Oliver-approved prod write only).
4. Put credentials in App Store Connect > App Review Information > Sign-in required. Never commit them.
(On DEV, `*+clerk_test@example.com` accepts code `424242`.)

## Screenshots (6.9" 1320x2868 and 6.5"; capture in simulator iPhone 17 Pro Max)
Captured 2026-12-10 from the store build against a seeded DEV backend: `/Users/Ollie/joe-frog/data/frog-appstore/screenshots/` (1284x2778 copies in `6.5in/`). Files: 1-today, 2-workout (number pad), 3-volume (replaces finish/PR: logging a set did not persist in the test build), 4-progress-strength, 5-findings (Progress > Lab), 6-plan-routines, 7-you.

1. Today (hero + next workout)
2. Live workout with number pad open
3. Finish summary with a PR
4. Progress > Strength trend
5. Findings / Coach insight card
6. Plan > routine builder
7. Settings > Export + Privacy and support (optional)
Capture: `xcrun simctl io <udid> screenshot`. Seed a realistic account first.

## Human-only steps left for submission
1. Set `CLERK_SECRET_KEY` on the production Convex deployment (in-app delete account needs it).
2. Create the demo user + password in prod Clerk and seed it (see Demo account plan); paste credentials into ASC > App Review Information.
3. In ASC: fill listing, privacy label, age rating, review notes; upload the screenshots; select build 3; submit.
(Apple sign-in setup is only needed if social login ever returns to the store build.)
