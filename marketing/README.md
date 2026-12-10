# Frog marketing kit (2026-12-10)

Scaled-down copy of Cracktrack's content machine for Frog's launch: lab-notebook posts rendered from Frog's brand tokens. **Nothing posts from here**: no publisher exists, `PUBLISH_PAUSED` is present, no accounts. Plan page: `docs/marketing/launch-plan.html`.

```sh
bun marketing/cli.ts lint [slug]      # voice + claim rules (VOICE.md); exit 1 on error
bun marketing/cli.ts render [slug]    # out-ig/ 1080x1350 + out-tiktok/ 1080x1920 PNGs (lint-gated)
bun marketing/cli.ts status
bun marketing/cli.ts export <dir>     # copy PNGs + caption.txt per post
bun test marketing
python3 marketing/posts/build.py      # regenerates the 10 launch specs/captions from one table
```
Needs repo `node_modules` (uses `@playwright/test` Chromium). `out-*` folders are gitignored; rendered copies live in `/Users/Ollie/joe-frog/data/frog-marketing/`.

- `brand/` tokens (theme.css green day/night), Geologica, frog mark. Corners 4/8/12/16/24, no lines.
- `generator/` schema, templates (hook, statement, stat, compare, formula, myth, cta), render.
- `data/constants.json`: `const:` = true product facts cited to source code; `sample:` = illustrative numbers that must carry the "sample data" badge. Every digit in a post must match one of these.
- `lint.ts`: no medical/supplement claims, no causal wording about conditions, no growth promises/#1/MEV, no fake users/ratings/testimonials, no offline or AI claims, sourced numbers only, sample badge required, caption must say "correlation, not causation" when conditions are discussed, word limits, CTA last.
- `VOICE.md`, `prompts/` (series briefs, writer prompt), `posts/<slug>/` spec, caption, status.

Not ported from Cracktrack (add only when accounts exist and Oliver approves): Claude drafting agent, studio UI, reels/video, publishers, media worker, daily job.
Unverified: how the slides look on a real phone feed, platform handling of captions, Reddit sub rules (check each sidebar).
