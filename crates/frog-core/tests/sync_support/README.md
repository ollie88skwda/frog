WP3 sync e2e (local Convex only; never prod/cloud, TEST_JWKS must not exist anywhere shared).
1. Local backend: scratch dir with package.json {"dependencies":{"convex":"1.49.0"}} + node_modules link,
   `CONVEX_AGENT_MODE=anonymous node node_modules/convex/bin/main.js dev --tail-logs disable`.
2. Env: CONVEX_SELF_HOSTED_URL, CONVEX_SELF_HOSTED_ADMIN_KEY (from .convex/local/default/config.json), CONVEX_URL, FROG_TEST_KEY.
3. `bun scripts/convex-test-env.ts` (sets TEST_JWKS, pushes convex/, seeds globals).
4. `cargo test -p frog-core --features ureq-transport --test sync_e2e -- --test-threads=1`
