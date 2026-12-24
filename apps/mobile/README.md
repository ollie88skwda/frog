# Frog for iPhone

The app. Rules: `AGENTS.md` here and at the repo root.

```sh
bun install
bash scripts/build-rust.sh   # engine + Swift bindings
bunx expo run:ios
bunx tsc --noEmit && bun test src modules
```
