import { test } from "@playwright/test";
import { EMAIL, PASSWORD, signIn } from "./helpers";

// Evidence only (docs/ux-audit/2026-12-06-better): one phone-width screenshot
// per main screen plus horizontal-overflow and small-tap-target counts.
// BETTER_SCREENS=before|after names the folder.

const tag = process.env.BETTER_SCREENS;
test.skip(!tag, "evidence capture only (BETTER_SCREENS=before|after)");
test.use({ viewport: { width: 390, height: 844 } });
test.setTimeout(180_000);

const ROUTES: [string, string][] = [
  ["today", "/"],
  ["plan", "/plan"],
  ["plan-library", "/plan?s=library"],
  ["progress", "/progress"],
  ["progress-volume", "/progress?s=volume"],
  ["history", "/history"],
  ["you", "/you"],
  ["you-rules", "/you/rules"],
  ["import", "/import"],
];

test("screens", async ({ page }) => {
  test.skip(!EMAIL || !PASSWORD, "run via `bun run e2e`");
  const dir = `docs/ux-audit/2026-12-06-better/web/screens-${tag}`;
  const facts: Record<string, unknown> = {};
  await page.goto("/auth");
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${dir}/auth.png` });
  await signIn(page);
  for (const [name, path] of ROUTES) {
    await page.goto(path);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
    facts[name] = await page.evaluate(() => {
      const w = document.documentElement.clientWidth;
      const small: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>(
        "button, a[href], [role=button], input, select",
      )) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (r.height < 40 || r.width < 40)
          small.push(
            `${Math.round(r.width)}x${Math.round(r.height)} ${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30)}`,
          );
      }
      return {
        overflowX: document.documentElement.scrollWidth > w,
        smallTargets: small,
      };
    });
  }
  const { writeFileSync } = await import("node:fs");
  writeFileSync(`${dir}/facts.json`, `${JSON.stringify(facts, null, 2)}\n`);
});
