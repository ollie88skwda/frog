# WP13 independent test harness

Owner: WP13 (non-builder). Paths: `apps/mobile/e2e/**`, `crates/frog-core/tests/sim/**`, `tools/perf/**`. Builder ids contract: `/Users/Ollie/joe-frog/data/frog-rebuild/test-ids.md`.

## Run
```
tools/perf/run-all.sh [--udid <iPhone 13-class sim UDID>]   # backend up -> audit self-test -> sim -> e2e -> perf
bun crates/frog-core/tests/sim/run.ts [--json f]             # sim only (needs backend.sh up; CONVEX_URL/ADMIN_KEY via `eval $(backend.sh env)`)
bun apps/mobile/e2e/run.ts --udid U [--only C-P2]            # maestro flows + audits
bun tools/perf/run.ts [--udid U] [--out f]                   # perf JSON
crates/frog-core/tests/sim/backend.sh up|down|env            # local Convex :3910 running this checkout's convex/ + TEST_JWKS, state /tmp/frog-sim-be
```
Exit code 1 = at least one FAIL. PENDING (needed screen/engine/testID not built) is reported, never faked, never a failure. Reports: `/tmp/wp13-report/{sim,e2e,perf}.json`.
Safety: sim refuses non-127.0.0.1 targets; identities are `e2e-*` and purged after the run (admin:purgeTestUser). Never touches prod or cloud.

## Checks (one behavior each)
Sim (`tests/sim/run.ts`; run today against a reference device that follows the contract, so server rules and the harness are proven; the Rust adapter must pass the same file): C-S1 convergence (2 phones + web + offline, random seed, `--seed N` to replay), S-OFF, S-REPLAY, S-TOKEN (401 -> one refresh + one retry), C-S3 account switch, C-S2, C-S5, S-CASCADE, S-ISOLATE, S-BADOP, S-CLOCK, S-WEB, S-SNAPSHOT, S-PAGE, S-OWNPUB, S-ERASE, S-DELIDEMP. Pending (Rust halves): S-RUST-OFF, S-RUST-TOKEN, C-S3-RUST, S-RUST-WIPE, S-RUST-ORDER, C-S4, C-M2, C-M1.
E2E (`apps/mobile/e2e/flows/*.yaml`, header `# check:` / `# requires:` ids): B-SESSION-FIT (weight/reps/RIR/Log visible, pad up, 390x844, no scroll), B-LOG-ONE-TAP, B-LOG-VALUES, C-P2, B-SAVE-ERROR, B-DRAFT, B-PR, C-A1, M6, B1-SIGNOUT, C-S4-UI, B-READABLE (44pt targets + no horizontal overflow on every tab, via `axe describe-ui`), B-TYPE-STATIC (fontSize >=13 in source). XCUITest-only, pending: C-W1, C-W2, B-WIDGET-ONE-TAP (`e2e/xcuitest/README.md`).
Perf (`tools/perf/run.ts`): P-LOG-RUST p95<4ms, P-READ-RUST p95<4ms on a 21k-set DB (measured now), C-P3 session() p95<10ms (pending WP4), C-P1 cold start <1s (device, Release), C-P2-PERF, B-TODAY-SESSION <300ms, B-LOG-VISIBLE <100ms (pending ids).

## Notes
- A flow becomes live the moment its `requires` ids appear in `apps/mobile/src` (string match on testID literals). Simulator numbers are indicative; C-P1 budget applies on a device Release build.
- App launch switches the flows assume (WP5 owns): `FROG_E2E`, `FROG_OFFLINE`, `FROG_FIXTURE` (active-session|pr-next-set|unsynced-3|routine|full), `FROG_FAIL_NEXT_WRITE`, `FROG_CONTENT_SIZE`. Listed in test-ids.md.
- Static font audit currently FAILS on spike code (`src/components/themed-text.tsx:55` fontSize 12): real finding for WP5/theme.
- Sim does not cover C-P1 on device, C-M1 (needs build 7), widget XCUITest: need device/builders.
