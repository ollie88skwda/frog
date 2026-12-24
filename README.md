# Frog

A training lab notebook for iPhone. Log your work and the conditions around it, then see what your own data says.

**iPhone app only.** The website was retired on 2026-12-23; its code is in `archive/web` and is not to be touched unless the owner asks for the website by name. `frog.olivernguyen.com` serves only the privacy and support pages (`legal-site/`).

## Layout

- `apps/mobile`: the app (Expo / React Native)
- `crates/`: the on-device engine (Rust)
- `packages/core`: shared domain logic; `packages/mcp`: MCP server for your data
- `convex/`: backend (sync, token API)

## Develop

```sh
bun install && bun run test && bun run typecheck
cd apps/mobile && bun install && bunx tsc --noEmit && bun test src modules
```

Native build notes, backend setup and rules: `AGENTS.md`.
