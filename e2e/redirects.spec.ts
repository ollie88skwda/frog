import { expect, test } from "@playwright/test";
import { EMAIL, PASSWORD, signIn } from "./helpers";

// Redesign §7: old deep links keep working. Redirects and kept-routed screens
// as J6 shipped them (apps/web/src/app.tsx). /measures, /calendar, /trainer and
// the monthly/year recaps were deliberately kept on their old screens.

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  test.skip(!EMAIL || !PASSWORD, "run via `bun run e2e` (seeds the user)");
  await signIn(page);
});

const REDIRECTS: [string, RegExp][] = [
  ["/train", /\/$/],
  ["/routines", /\/plan\?s=routines$/],
  ["/programs", /\/plan\?s=program$/],
  ["/library", /\/plan\?s=library$/],
  ["/stats", /\/progress$/],
  ["/findings", /\/progress\?s=lab$/],
  ["/profile", /\/you$/],
  ["/settings", /\/you\?s=settings$/],
  ["/tips", /\/you\/rules$/],
];

for (const [from, to] of REDIRECTS)
  test(`${from} redirects`, async ({ page }) => {
    await page.goto(from);
    await expect(page).toHaveURL(to);
  });

test("a redirect keeps the query string", async ({ page }) => {
  await page.goto("/library?new=1");
  await expect(page).toHaveURL(/\/plan\?.*s=library/);
  await expect(page).toHaveURL(/new=1/);
});

// Kept routed to their old screens (J6 decisions): they must still load.
const KEPT: [string, RegExp][] = [
  ["/measures", /\/measures$/],
  ["/calendar", /\/calendar$/],
  ["/trainer", /\/trainer$/],
  ["/stats/monthly", /\/stats\/monthly$/],
  ["/stats/year", /\/stats\/year$/],
  ["/history", /\/history$/],
  ["/changelog", /\/changelog$/],
];

for (const [path, url] of KEPT)
  test(`${path} still loads its own screen`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(url);
    await expect(
      page.locator("main, [role=main], #root").first(),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /not found|404/i }),
    ).toHaveCount(0);
  });

test("the five tabs are always labelled and navigate", async ({ page }) => {
  // Dev-server runs mount the annotate button over the bar; it never ships.
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "[data-frog-annotate-ui]{display:none!important}";
      document.head.append(s);
    });
  });
  await page.goto("/");
  for (const [label, url] of [
    ["Plan", /\/plan/],
    ["History", /\/history/],
    ["Progress", /\/progress/],
    ["You", /\/you/],
    ["Today", /\/$/],
  ] as const) {
    await page
      .locator('[data-vt="tab-bar"]')
      .getByRole("link", { name: label, exact: true })
      .click();
    await expect(page).toHaveURL(url);
  }
});

test("unknown routes show the 404, not a blank screen", async ({ page }) => {
  await page.goto("/nope-404");
  await expect(page.locator("body")).toContainText(
    /not found|404|not in the literature/i,
  );
});

test("Plan and You segments and You links work", async ({ page }) => {
  // Programs keeps its own segment whether or not a program is running.
  await page.goto("/plan");
  await page.getByRole("radio", { name: "Programs" }).click();
  await expect(page.getByTestId("template-list")).toBeVisible();
  await page.goto("/you");
  await page.getByRole("link", { name: "How Frog decides" }).click();
  await expect(page).toHaveURL(/\/you\/rules$/);
  await page.goto("/you");
  await page.getByRole("link", { name: "Changelog" }).click();
  await expect(page).toHaveURL(/\/changelog$/);

  // Settings: every group opens from the list, and Back climbs one step.
  await page.goto("/settings");
  for (const g of [
    "training",
    "coach",
    "look",
    "notifications",
    "data",
    "account",
  ]) {
    await page.getByTestId(`settings-${g}`).click();
    await expect(page).toHaveURL(new RegExp(`g=${g}$`));
    await page.getByTestId("settings-back").click();
    await expect(page).toHaveURL(/\/you\?s=settings$/);
  }
  await page.getByTestId("settings-back").click();
  await expect(page).toHaveURL(/\/you$/);
});
