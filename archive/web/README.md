# RETIRED, DO NOT TOUCH UNLESS OLIVER EXPLICITLY ASKS FOR THE WEBSITE BY NAME.

Retired 2026-12-23. Frog is an iPhone app only (`apps/mobile`). Oliver asked for the website to be
taken out of production and archived, because agents kept working on it.

"The site", "the entire app", "the UI" and "fix the design" all mean the iPhone app. Do not edit,
fix, update dependencies in, run, build or deploy anything under `archive/web`. Do not copy from it
as the reference for how the phone app should look or behave.

## What is here

The web app (`src`, `public`, configs), its Capacitor iPhone shell (`ios/`, superseded by the Expo
app, same bundle id `com.olivernguyen.frog`), Playwright tests (`e2e/`), website-only scripts
(`scripts/`), the old Worker (`worker/`, `wrangler.jsonc.retired`), the Rust parity fixture
generators that imported web code (`parity/`), and web-only docs (`docs/`).

It does not build from here: relative paths were not rewritten. See "Bringing it back".

## What stayed live

- `https://frog.olivernguyen.com`, served by the `frog` Worker from `legal-site/`: `/privacy` and
  `/support` (the iPhone app and App Store Connect link them), `/` (marketing URL, "retired"
  notice), `/sw.js` (removes the old service worker). Everything else is 410.
- The Convex backend, Clerk sign-in and their DNS records: the iPhone app's. Unchanged.

## Rollback (only if Oliver asks)

Put the old website back online, in seconds, without building:

    npx wrangler rollback 740f17df-77ed-409d-b2f3-8d94258ed985 --name frog

Retire it again:

    npx wrangler deploy -c legal-site/wrangler.jsonc

## Bringing it back as source

`git revert` the retirement commit(s), or check out the last commit before them (`fb30faa4`).
Both need `ARCHIVE_WEB_OK=1` for the archive guard (below).

## The guard

CI fails when a change touches `archive/web` (`scripts/check-archive.sh`). Override only on
Oliver's explicit request: add the label `archive-web-ok` to the PR, or run with
`ARCHIVE_WEB_OK=1` locally.
