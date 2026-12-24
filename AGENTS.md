# AGENTS.md — Frog

## iPhone app only. The website is retired.

- **Frog is an iPhone app**: `apps/mobile` (Expo / React Native) plus its Rust engine in `crates/`.
- **The website was retired on 2026-12-23.** Its code is in `archive/web`. **Never touch `archive/web`** (read-for-reference-to-copy, edit, build, run, deploy) unless Oliver explicitly asks for the website by name. CI fails a change that touches it (`scripts/check-archive.sh`).
- **"The site", "the app", "the entire site", "the UI" and "the design" all mean the iPhone app.** If a request still seems to mean a website, ask before doing anything.
- `frog.olivernguyen.com` serves only the privacy, support and "retired" pages (`legal-site/`) that the app and App Store need. Its `clerk.` / `accounts.` / mail DNS records are the app's sign-in: never change them.

Read this before writing any code in this repo. **Decisions: `docs/DECISIONS.md`** is the running log of product/design/architecture calls: read it before changing direction; append to it (same commit) when you make a new call. Older entries describe the retired website; they are history, not instructions.

## What Frog is

Frog is a **training lab notebook**, not a workout tracker. Every session is treated as a controlled experiment: you log the work (exercises, sets, reps × weight, RIR) *and* the conditions around it (sleep hours, bodyweight, pre-workout carbs, caffeine, stress, meal timing), and the app surfaces correlations between inputs and outputs — **"Findings"**. Findings are transparent statistics with honest guardrails: minimum sample sizes, visible confidence, and an explicit "correlation, not causation" caveat. No AI/ML black boxes. The second moat is **open, code-accessible data**: JSON/CSV export, a personal-access-token read API (`docs/api.md`, `docs/llms.txt`) and an MCP server.

Target user: intermediate/advanced lifters who autoregulate and control variables. A minimalist logging only reps × weight still gets a clean, fast tracker.

## The name

The app is **Frog**: `APP_NAME` in `packages/core/src/config.ts`, the `name` in `apps/mobile/app.json`, and the text in `legal-site/worker.js`. Technical identifiers: package scope `@frog/*`, `FROG_*` env vars, the `frog_` PAT prefix.

## Architecture

| Path | What | Stack |
|---|---|---|
| `apps/mobile` | **The product.** Screens and UI rules: `apps/mobile/AGENTS.md` | Expo, expo-router, React Native, lock-screen widget / Live Activity (`targets/`) |
| `crates/frog-domain`, `crates/frog-core` | The on-device engine: domain logic, offline SQLite store, sync, views | Rust, uniffi |
| `packages/core` | Domain logic, findings, program templates, evidence copy, Drizzle types, `Repo` interface | Pure TS, zero UI imports |
| `packages/mcp` | MCP server (stdio) over the PAT API | @modelcontextprotocol/sdk |
| `convex/` | Backend: schema, owner-scoped functions, sync, file storage, token API, Clerk auth config | Convex |
| `legal-site/` | Privacy, support and retired pages at `frog.olivernguyen.com` | one Cloudflare Worker |
| `supabase/migrations/` | **Frozen schema history**; still the input to global-seed generation (a seed-only SQL file may be added). No new schema migrations. | SQL |
| `archive/web` | **Retired website. Do not touch.** | |

**Write new backends, engine logic and tooling in Rust**; screens stay in React Native.

**The phone saves locally first and syncs.** Reads and writes go to the Rust engine's SQLite store; an outbox drains to Convex (`convex/sync.ts`). Every server write to a synced table must be followed by a sync `touch` or the phone never sees it (`bun scripts/check-sync-touch.ts`). **Identity is Clerk**: every Convex call carries a token from the `convex` JWT template, validated by `convex/auth.config.ts`; every public function authorizes with `requireUser` (`convex/lib.ts`) and keys ownership off the token `subject`. An account is required.

**Installed apps update slowly.** A shipped build keeps calling the Convex functions and legal URLs it was built with, so keep them backward compatible. Deploying Convex to production, TestFlight and App Store releases each need Oliver's yes.

**The engine has the logic twice, on purpose:** `packages/core` (TS) and `crates/frog-domain` (Rust) must agree; `packages/core` is the oracle for the parity fixtures (`crates/frog-domain/parity/run.ts`). Change both. The fixtures in `crates/frog-core/src/views/parity/fixtures/` are frozen (the views ones came from retired website code): when behavior changes on purpose, update them with the Rust change. e1RM is Brzycki with RIR (sets of 10 or fewer total reps); a 10% noise band and 7 comparable sessions for the firm status call (`domain/confidence.ts`); **warm-ups are excluded from volume and stats by default**. Copy anti-claims (no per-session volume cap, no "MEV/MRV/optimal volume", no growth promises from deloads or sleep): `packages/core/src/copy-claims.test.ts` greps shipped source; reword rather than allowlist.

**Freeform-text → structured-data matching — one matcher, `packages/core/src/domain/match-exercise.ts`.** Voice logging and workout-paste import (`generator/parse-routine.ts`) both score against it; it's barrel-exported (`matchExerciseName`, `sameExerciseName`, `normalizeExerciseName`, `isConfidentMatch`, `MatchCandidate`, `ExerciseMatch`). `MatchCandidate.aliases` lets a custom exercise's alternate names ("OHP") resolve the same way as its primary name. Each caller sets its own confidence bar via `isConfidentMatch`'s threshold param (voice logging's default, 0.6, stays strict since a misheard word can't be double-checked). This used to be two independently-built matchers with the same exported names and different shapes (`generator/match-exercise.ts` + this file) — before adding a *second* matcher for some new freeform-text feature, remember that's exactly how that happened the first time.

## Constraints (product requirements)

- **Built for one hand on an iPhone.** Tap targets at least 44 pt; every control visibly reads as pressable at rest (never bare text); popups and sheets open fully visible.
- **Fast logging.** Logging a set never waits on the network; visual feedback within ~100 ms. **Writes are retried, so every write on the logging path is idempotent on a client-generated id** (upsert on it; a server-minted id duplicates the row when a response is lost).
- **A failed load never renders as an empty one.** Say what failed, in plain words, with a retry.
- **Lightweight.** Audit every dependency before adding it.

## Data conventions

- **IDs:** uuid v4, generated client-side.
- **Timestamps:** `created_at` / `updated_at` / `deleted_at` are bigint millisecond epochs, app-managed.
- **Soft delete only:** set `deleted_at`; never hard-delete; IDs are never reused.
- **Weight:** stored canonically in **kg** (`weight_kg`); kg/lb is a display setting (`domain/units.ts`) stored on the account (`user_prefs.weightUnit`; any device copy is only a cache).
- **Ownership:** every row has `ownerId` (`owner_id` in the Postgres-shaped types/export) = the token `subject` (a Clerk user id; `e2e-…` for minted test identities); global seed rows have `ownerId null`. There is no RLS: **the Convex functions are the boundary**, and they match the old RLS semantics exactly (`convex/lib.ts`, `convex/tables.ts`): an update/delete matching nothing the caller owns is a **silent no-op** (resolves, zero rows changed — so `mutate()`'s fire-and-forget callers see nothing wrong), an insert referencing a parent the caller can't see throws, a client `ownerId` is overwritten with the caller, and an insert reusing someone else's id throws. Global rows are written only by `internal` functions in `convex/admin.ts` (seed/import, admin key) and by `exercises:publish`. **Community-shared exercise rows** (`docs/DECISIONS.md` 2026-08-08) are `ownerId null` + `isCustom true` + `createdBy` = the publisher — created **only** by `exercises:publish` (the port of the `publish_exercise` RPC: validation, case-insensitive name backstop and rate limit in one place; the RPC's `revoke execute` off-switch did not port, so stopping publishing server-side now takes a code deploy); never let a generic write path admit `ownerId null`. `COMMUNITY_SHARING` (`packages/core/src/config.ts`) is the app-side switch; shared rows are immutable afterward, so editing them forks a private copy (`share: false`). Any new write to a possibly-shared/seed row must go through the fork gate (`isCustom && ownerId !== null` → patch in place, else fork) — see `docs/DECISIONS.md` 2026-08-12 (the phone's writes go through `crates/frog-core`, which applies the same gate). **Private files:** bytes leave only through the Clerk-authenticated HTTP action `GET <site>/files/<storageId>` (`convex/http.ts`), fetched with a Clerk token; never hand out `ctx.storage.getUrl` links, which carry no auth and never expire. `files:claim` enforces the 50 MB limit. No admin/deploy keys in app code. The test JWT issuer in `convex/auth.config.ts` exists only when the deployment env `TEST_JWKS` is set — **never set it on dev-cloud or prod**.
- **Schema changes:** `convex/schema.ts` is the live schema; `packages/core/src/db/schema.ts` (Drizzle types, no longer emits DDL) stays the source of the app's row types and the snake_case column names used by the export, the token API and the importer (`db/columns.ts`). Add a field to both. `supabase/migrations/` is frozen. Global seed rows come from `scripts/convex/global-seed.json` (generated by `bun run convex:seed:generate`; upserted by `bun run convex:seed`).
- Tables: `exercises`, `metrics`, `sessions`, `session_exercises`, `set_logs` (+ `api_tokens`). Custom metric/condition values live in jsonb (`condition_values`, `metric_values`).
- **`machine_catalog` vs `machines`**: `machine_catalog` (added 2026-08-07, `docs/DECISIONS.md`) is a global, seedable-owner reference catalog of real gym-machine models (brand/model/specs) — the DB analogue of the static `packages/core/src/data/machine-catalog.ts` array, seeded from it (Tier 1 brands). `machines` is unrelated in shape: a user's *owned equipment*, owner-required, no seed rows (`docs/schema.md`). The app reads `machine_catalog` only through `Repo.searchMachineCatalog` / `Repo.listMachineCategories` (Convex queries `exercises:searchCatalog`/`exercises:catalogCategories`, ports of the old `search_machine_catalog` SQL RPCs — server-side case-insensitive substring match over brand/model/category/aliases, no fuzzy matcher, at 867 rows) and never imports the static TS array; a machine picked from the catalog stores the catalog row's **uuid** in `machines.catalog_key` (text — the planned real FK swap is still outstanding). **Acquiring new rows**: the phase-2 pipeline (`scripts/machine-catalog/`, `docs/machine-catalog-pipeline.md`) crawls brand storefronts → mock/live extraction → QA. Two rules for whoever adds the next brand: only `life-fitness` and `hammer-strength` are `verified: true` (`brands.ts` — flip it only after checking that domain's robots.txt/ToS yourself), and a new batch must dedupe against the phase-1 seed before migrating — `qa.ts` writes `staging/qa/<brand>-review.json` (batch minus seed overlaps via `findSeedOverlaps` — same machine under the seed's "Plate Loaded"-prefix/word-order naming counts as a dupe) and `generate-migration.ts` prefers that file. Its seed SQL goes into `supabase/migrations/` and then through `bun run convex:seed:generate` + `bun run convex:seed` to reach Convex.
- **A unilateral set is TWO `set_logs` rows sharing one `set_no`**, distinguished by `side` (`'left' | 'right' | null`; null = the whole set — bilateral, alternating, every pre-existing row). Never count physical sets by counting rows — use `countSets()` (`domain/volume.ts`), which every set-count surface (workout header, finish, stats, share cards) is built on. The same applies to *projecting* sets outward (routine write-back, save-as-routine, copy-workout seeds, committed-row rendering): group with `groupSetsBySetNo()` and emit one output per group with the left row as the template — one output per row shifts or doubles every set after a pair. And **every surface that renders a *prior* set** (previous-set hints, library "Last:" line, any history preview) must format it through `formatPrevious()` (`domain/previous.ts`), which owns the uneven-pair convention (`40 kg × 8 / 35 kg × 8`) — reading a `GhostSet`'s own `weightKg`/`reps` inline silently drops the ᴿ side. See `docs/DECISIONS.md` 2026-08-01.
- **Muscle targets carry an explicit role.** `exercises.muscle_targets` is `{muscle, tier, role?}[]`; `role` is `"primary" | "secondary"` and an exercise can declare two primaries (e.g. Romanian deadlift: hamstrings + glutes). Absent `role` is a back-compat case, not an error — it means index 0 is primary and everything after is secondary. Always resolve it through `roleAt()`/`primaryMuscles()`/`secondaryMuscles()` (`domain/anatomy.ts`); don't re-derive the rule inline. Library grouping and generator matching still key off the first target regardless of `role` (`primaryMuscleKey`) — role changes muscle-credit and display, not which shelf an exercise lives on.
- **"What's next" is one rule.** Whatever routine the app offers next — Today's main card, the Trainer's next workout — comes from `suggestRoutineId` in `packages/core/src/domain/plan.ts` (longest since *completed*, scoped to the active program's folder). Call it; never add a second, subtly different definition. Two screens disagreeing about what today is is a bug, and this repo has already paid for parallel implementations once (see the matcher note above).
- **Every import path produces an import draft and goes through the one review screen** (`apps/mobile/src/features/import`, core logic in `packages/core/src/import`): no second review/match/dedupe flow, and never send import data off-device. Fixtures are synthetic.
- **Numeric fields never select on focus.** Last time's values are grey hints a tap takes; an untouched hint is never logged.
- **Convex caps the documents one function reads**, so whole-table reads (exercise library, history graph for findings/records, export) are cursor-paged by `data:page` (`convex/data.ts`) and stitched in `ConvexRepo.pageAll` — never `.collect()` an unbounded user table in one function. Order deterministically (a natural column with an `id` tiebreak — ids are random uuid v4). The token API (`convex/tokenApi.ts`) pages the same way server-side; keep the two in step.
- **Week start is hardcoded Sunday** — `FIRST_WEEKDAY` in `packages/core/src/config.ts` (barrel-exported), not a user preference; there is no settings picker (see `docs/DECISIONS.md` 2026-07-30). `weekStart`/`computeStreak` and the stats/report `firstWeekday` options still take it as a parameter (they're generic pure functions), every call site just passes the constant.
- **`docs/DECISIONS.md` is a merge magnet**: keep **both** entries as top-level bullets (the changelog parser drops anything else), newest first. `apps/mobile/scripts/gen-changelog.mjs` turns it into the in-app changelog.
- **`biome.json`'s `files.includes` is an allowlist**: add a new top-level source directory there or it is silently unlinted.

## Design language

**Frog** runs the Because green (Fern) system: `docs/brand/README.md`. The phone's token source is `apps/mobile/src/theme/`. Day and Night; Phosphor icons only; corners on 4/8/12/16/24; no borders or lines except the text-field line. **The closer to the data the more serious:** logging, charts and findings are never goofy; the frog voice lives only at the edges (empty states, toasts, errors, PR moments, settings corners) through the registers in `apps/mobile/src/features/settings/voice.ts`. Numbers use tabular numerals and are never inside a joke.

## Commands

```sh
bun install                                      # root workspace (packages/*)
bun run test && bun run typecheck && bun run lint
cd apps/mobile && bun install && bunx tsc --noEmit && bun test src modules   # the app (its own lockfile)
bash apps/mobile/scripts/build-rust.sh           # engine + Swift bindings before a native build
cargo test --workspace                           # engine
bun run test:integration                         # Convex functions against a local backend
bun run test:import                              # Supabase→Convex import round-trip
bun run convex:seed                              # upsert global seed rows into the target deployment
```

A local backend is the default for dev and tests: run `CONVEX_AGENT_MODE=anonymous bunx convex dev` in its own terminal, then once per new backend `bunx convex env set CLERK_JWT_ISSUER_DOMAIN https://top-parakeet-48.clerk.accounts.dev`; HTTP actions are on `:3211`. Admin scripts read `CONVEX_SELF_HOSTED_URL` + `CONVEX_SELF_HOSTED_ADMIN_KEY` (or `CONVEX_URL` + an admin/deploy key) from env, never committed. E2E test identities are `e2e-*` (`scripts/e2e-cleanup.ts` sweeps them); `TEST_JWKS` is never set on dev-cloud or prod.

`app.json` configures native code; `ios/` is generated, never hand-edited.

## Data-acquisition pipelines (`scripts/<name>/`)

A bulk external-data pipeline (crawl → cheap-model extraction → normalize → QA → migration generator) is its own top-level `scripts/<name>/` module, gitignored `staging/` output, own `paths.ts` (root overridable via an env var so a committed reference example can be reproduced without touching the real staging dir), and CLI scripts that run their `main()` unconditionally at module bottom (matching `import-free-exercise-db.ts`) — pure logic that a later stage or a test needs to import lives in a sibling `*-lib.ts`, never in the CLI file itself, so importing it doesn't re-run that stage's CLI. See `scripts/machine-catalog/` (`docs/machine-catalog-pipeline.md`) for the reference shape: brand/domain ToS checklist, env-configurable cheap-model extraction (never a frontier model for bulk structured extraction — bounded JSON-schema extraction is exactly what a fast/cheap model tier is for) with a deterministic dry-run/mock mode when no API key is configured, and a migration generator matching the `owner_id null` / deterministic-uuid / `on conflict do nothing` seed-migration pattern (`supabase/migrations/20260715055811_seed_free_exercise_db.sql`) without ever writing into `supabase/migrations/` itself.

## Maintaining this file

Keep this file for knowledge useful to almost every future agent session in this project.
Do not repeat what the codebase already shows; point to the authoritative file or command instead.
Prefer rewriting or pruning existing entries over appending new ones.
When updating this file, preserve this bar for all agents and keep entries concise.
