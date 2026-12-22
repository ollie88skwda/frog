import { expect, test } from "@playwright/test";
import { EMAIL, PASSWORD, signIn } from "./helpers";

// Machine-catalog lookup UX (machine-DB plan phase 3): server-side search +
// category browse in the library picker, and the in-session attach affordance
// via the exercise-machine-chip (testid-contract.md, Spotlight redesign).

// Creates a custom exercise via the session picker's create flow and lands
// on its spotlight (used because machine attachment writes
// exercises.machine_id, and seed rows are read-only under RLS — custom rows
// are the writable ones).
async function createExerciseInSession(
  page: import("@playwright/test").Page,
  name: string,
) {
  const search = page.getByTestId("exercise-search-input");
  await search.waitFor();
  await search.fill(name);
  await page.getByTestId("picker-create-exercise-btn").click();
  await page.getByTestId("add-exercise-btn").click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByTestId("exercise-name")).toHaveText(name);
}

async function openMachinePicker(
  page: import("@playwright/test").Page,
  exercise: string,
) {
  await page.getByTestId(`block-${exercise}-menu`).click();
  await page.getByTestId(`block-${exercise}-machine`).click();
}

test.beforeEach(async ({ page }) => {
  test.skip(!EMAIL || !PASSWORD, "run via `bun run e2e` (seeds the user)");
  await signIn(page);
});

test("catalog search is server-side and browse filters by category", async ({
  page,
}) => {
  await page.goto("/plan?s=library&v=machines");

  // Search-as-you-type over brand+model, served from machine_catalog.
  await page
    .getByTestId("machine-catalog-search")
    .fill("matrix diverging seated");
  await expect(
    page.getByTestId("catalog-result-matrix-ultra-diverging-seated-row"),
  ).toBeVisible();

  // Gibberish → the no-match message (register-transformed copy), not an
  // error.
  await page.getByTestId("machine-catalog-search").fill("zzzz not a machine");
  await expect(
    page.getByText(/No (matches in the catalog|specimens match the catalog)\./),
  ).toBeVisible();

  // Clearing the query reveals browse-by-type chips; tapping one lists only
  // that category (Cybex Eagle NX is within the first chest-press page).
  await page.getByTestId("machine-catalog-search").fill("");
  await page.getByTestId("catalog-category-chest-press").click();
  await expect(
    page.getByTestId("catalog-result-cybex-eagle-nx-chest-press"),
  ).toBeVisible();
  // A row machine (Matrix seated row) is not a chest press — filtered out.
  await expect(
    page.getByTestId("catalog-result-matrix-ultra-diverging-seated-row"),
  ).toHaveCount(0);
});

test("in-session attach: catalog search attaches a machine to the block", async ({
  page,
}) => {
  const NAME = `Attach ${Date.now()}`;

  await page.goto("/");
  await page.getByTestId("start-session-btn").click();
  await expect(page).toHaveURL(/\/session\//);
  await createExerciseInSession(page, NAME);

  // No machine set → no chip; "Add machine" lives in the exercise settings
  // menu at the top and opens the picker.
  await expect(page.getByTestId("exercise-machine-chip")).toHaveCount(0);
  await openMachinePicker(page, NAME);

  // Search the catalog inside the dialog and pick a Life Fitness press (a
  // machine no other spec creates, so the shared e2e user stays clean).
  // This in-session dialog (MachineChip's cmdk command) is a different
  // component from the library's standalone MachineCatalogPicker — its
  // search input testid is `machine-search`, not `machine-catalog-search`.
  await page.getByTestId("machine-search").fill("life fitness insignia");
  await page
    .getByTestId("catalog-result-life-fitness-insignia-series-chest-press")
    .click();

  // Dialog closes; the chip now reads the attached machine.
  await expect(page.getByTestId("exercise-machine-chip")).toContainText(
    "Life Fitness · Insignia Series Chest Press",
  );

  // Server-side: the exercise really is attached (optimistic UI first). The
  // picker-created exercise is a published shared row (owner_id null,
  // RLS-immutable — community phase), so the attach forks a private copy
  // named "<name> (copy)" and repoints the block; the machine_id lands on
  // the copy, not the shared original.
  await expect
    .poll(async () =>
      page.evaluate(async (exerciseName) => {
        const { data } = await window.__frog.db
          .from("exercises")
          .select("machine_id")
          .eq("name", exerciseName)
          .maybeSingle();
        return (data?.machine_id as string) ?? null;
      }, `${NAME} (copy)`),
    )
    .not.toBeNull();
});

test("in-session attach: picks an existing machine from my gym", async ({
  page,
}) => {
  const NAME = `Attach existing ${Date.now()}`;

  // Add a machine in the library first (optimistic row; wait for the insert
  // to land before the full-page nav below).
  await page.goto("/plan?s=library&v=machines");
  await page
    .getByTestId("machine-catalog-search")
    .fill("matrix ultra converging");
  await page
    .getByTestId("catalog-result-matrix-ultra-converging-chest-press")
    .click();
  await expect(
    page.getByTestId("machine-row-Ultra Converging Chest Press"),
  ).toBeVisible();
  await expect
    .poll(async () =>
      page.evaluate(async (machineName) => {
        const { count } = await window.__frog.db
          .from("machines")
          .select("id", { count: "exact", head: true })
          .eq("name", machineName);
        return count ?? 0;
      }, "Ultra Converging Chest Press"),
    )
    .toBe(1);

  await page.goto("/");
  await page.getByTestId("start-session-btn").click();
  await expect(page).toHaveURL(/\/session\//);
  await createExerciseInSession(page, NAME);
  await openMachinePicker(page, NAME);

  // The dialog lists the user's own machines first — no duplicate created.
  await page
    .getByTestId("attach-existing-Ultra Converging Chest Press")
    .click();
  await expect(page.getByTestId("exercise-machine-chip")).toContainText(
    "Matrix · Ultra Converging Chest Press",
  );
});
