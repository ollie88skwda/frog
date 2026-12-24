import { expect, type Page, test } from "@playwright/test";
import { EMAIL, PASSWORD, signIn } from "./helpers";

// Import entry (boss 2026-11-26): once an account has a workout, the
// "Coming from another app?" empty-state link used to vanish, so there was no
// way back to /import. Today and History must always offer it.
// IMPORT_ENTRY_SHOTS=dir also writes 390px day/night review screenshots.

const SHOTS = process.env.IMPORT_ENTRY_SHOTS;

test.beforeEach(async ({ page }) => {
  test.skip(!EMAIL || !PASSWORD, "run via `bun run e2e` (seeds the user)");
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
});

/** One finished workout today, written straight through the E2E bridge. */
async function seedWorkoutToday(page: Page) {
  await page.evaluate(async () => {
    const now = Date.now();
    const { error } = await window.__frog.db.from("sessions").insert({
      id: crypto.randomUUID(),
      created_at: now,
      updated_at: now,
      started_at: now - 3_600_000,
      ended_at: now,
      title: "Imported Push",
    });
    if (error) throw new Error(error.message);
    // A routine too: with one, Today swaps its empty-state card (the only
    // place the import link lived) for the "Today's session" hero.
    const r = await window.__frog.db.from("routines").insert({
      id: crypto.randomUUID(),
      created_at: now,
      updated_at: now,
      name: "Imported Push",
      folder_id: null,
      position: 0,
      description: null,
    });
    if (r.error) throw new Error(r.error.message);
  });
}

test("with an existing workout, Today and History still offer import", async ({
  page,
}) => {
  await seedWorkoutToday(page);
  await page.goto("/");
  await expect(page.getByTestId("today-last-session")).toBeVisible();
  await expect(page.getByTestId("home-start-btn")).toBeVisible();

  const entry = page.getByTestId("import-workouts-link");
  await expect(entry).toBeVisible();
  const box = await entry.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);

  if (SHOTS) {
    for (const mode of ["day", "night"] as const) {
      await page.evaluate((m) => localStorage.setItem("mode", m), mode);
      await page.goto("/");
      await expect(entry).toBeVisible();
      await entry.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${SHOTS}/today-${mode}.png` });
      await page.goto("/history");
      await expect(page.getByTestId("import-workouts-link")).toBeVisible();
      await page.screenshot({ path: `${SHOTS}/history-${mode}.png` });
    }
    await page.evaluate(() => localStorage.removeItem("mode"));
  }

  await page.goto("/history");
  await expect(page.getByText("Imported Push").first()).toBeVisible();
  await page.getByTestId("import-workouts-link").click();
  await expect(page).toHaveURL(/\/import$/);
  await expect(page.getByTestId("import-dropzone")).toBeVisible();

  await page.goto("/");
  await page.getByTestId("import-workouts-link").click();
  await expect(page).toHaveURL(/\/import$/);
  await expect(page.getByTestId("import-dropzone")).toBeVisible();
});
