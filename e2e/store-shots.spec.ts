// Screens as the iOS store build renders them (html.native, 390pt) plus the
// guard that the "Import workouts from another app" link stays visible and
// tappable on Today, History and Plan > Routines, with data and without.
//   VITE_APP_VARIANT=store bun scripts/run-e2e.ts e2e/store-shots.spec.ts
// STORE_SHOTS=<dir> writes a screenshot per screen; STORE_SHOT_NATIVE=0 drops
// the html.native class (website look); STORE_SHOT_W sets the width (390).
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { loadOrCreateTestAuth } from "../scripts/convex-test-auth";
import { EMAIL, PASSWORD, signInAs } from "./helpers";

test.skip(!EMAIL || !PASSWORD, "run via `bun scripts/run-e2e.ts`");
test.setTimeout(300_000);

const SHOTS = process.env.STORE_SHOTS;
const NATIVE = process.env.STORE_SHOT_NATIVE !== "0";
const W = Number(process.env.STORE_SHOT_W ?? 390);
const H = W > 500 ? 900 : 844;

const SCREENS = [
  ["today", "/"],
  ["history", "/history"],
  ["routines", "/plan?s=routines"],
] as const;

/** On the FIRST screen (no scroll) the link must be on screen AND the topmost element at its centre: a fixed
 *  tab bar or sticky header painted over it counts as hidden. */
async function expectImportLinkUsable(page: Page, label: string) {
  const link = page.getByTestId("import-workouts-link");
  await expect(link, `${label}: link rendered`).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0)); // first screen, no scrolling
  const hit = await link.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(
      r.left + r.width / 2,
      r.top + r.height / 2,
    );
    return {
      covered: !(top && (top === el || el.contains(top))),
      by: top?.tagName + "." + String(top?.className).slice(0, 40),
      inView: r.top >= 0 && r.bottom <= innerHeight && r.height >= 44,
    };
  });
  expect.soft(hit.covered, `${label}: covered by ${hit.by}`).toBe(false);
  expect
    .soft(hit.inView, `${label}: fully inside the viewport, >=44pt tall`)
    .toBe(true);
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

test("import link is visible on Today, History and Routines (empty + with data)", async ({
  browser,
}) => {
  const ctx = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: 2,
    hasTouch: W < 500,
    isMobile: W < 500,
  });
  const page = await ctx.newPage();
  await page.addInitScript(
    ({ native }) => {
      localStorage.setItem("mode", "night");
      // <html> does not exist yet when init scripts run; wait for it.
      const addNative = () => document.documentElement?.classList.add("native");
      if (native) {
        addNative();
        document.addEventListener("readystatechange", addNative);
        document.addEventListener("DOMContentLoaded", addNative);
      }
    },
    { native: NATIVE },
  );
  const keyPath = process.env.E2E_TEST_KEY;
  if (!keyPath) throw new Error("E2E_TEST_KEY unset: run via `bun run e2e`");
  const owner = `e2e-s${Date.now().toString(36)}`;
  const token = await (await loadOrCreateTestAuth(keyPath)).mint(owner);
  await signInAs(page, token, `${owner}@frog.test`);

  // Empty account first (the first-run state).
  for (const [name, path] of SCREENS) {
    await page.goto(path);
    await expectImportLinkUsable(page, `${name} (empty)`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, `${name}-empty`);
  }

  const r = spawnSync(
    "bun",
    ["scripts/seed-dev-account.ts", "--owner", owner, "--weeks", "12"],
    { encoding: "utf8", env: process.env },
  );
  if (r.status !== 0) throw new Error(`seed failed: ${r.stderr || r.stdout}`);

  for (const [name, path] of SCREENS) {
    await page.goto(path);
    await page.waitForTimeout(1500);
    await shot(page, `${name}-data-top`);
    await expectImportLinkUsable(page, `${name} (with data)`);
  }

  if (SHOTS) {
    const ids = await page.evaluate(async () => {
      const db = window.__frog.db;
      const s = await db
        .from("sessions")
        .select("id")
        .not("ended_at", "is", null)
        .limit(1);
      return s.data?.[0]?.id as string | undefined;
    });
    for (const [name, path] of [
      ["plan", "/plan"],
      ["progress", "/progress"],
      ["you", "/you"],
      ...(ids ? ([["history-detail", `/history/${ids}`]] as const) : []),
    ] as const) {
      await page.goto(path);
      await page.waitForTimeout(1200);
      await shot(page, name);
    }
    await page.goto("/");
    await page.getByTestId("start-session-btn").first().click();
    await page.waitForURL(/\/session\//);
    const pick = page.locator('[data-testid^="pick-exercise-"]').first();
    await pick.click();
    await page.getByTestId("weight-field").waitFor();
    await shot(page, "session");
    await page.evaluate(async () => {
      const now = Date.now();
      await window.__frog.db
        .from("sessions")
        .update({ ended_at: now, updated_at: now })
        .is("ended_at", null);
    });
    await page.evaluate(() => window.__frog.signOut());
    await page.goto("/auth");
    await page.waitForTimeout(1500);
    await shot(page, "auth");
  }
  await ctx.close();
});
