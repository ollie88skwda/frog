import { expect, type Page, test } from "@playwright/test";
import { EMAIL, PASSWORD, signIn } from "./helpers";

// Correcting a finished workout: nothing is written until Save, an untouched
// set keeps its exact stored weight, and a bad entry blocks the save.

test.beforeEach(async ({ page }) => {
  test.skip(!EMAIL || !PASSWORD, "run via `bun run e2e` (seeds the user)");
  await signIn(page);
});

async function seedWorkout(page: Page) {
  return page.evaluate(async () => {
    const db = window.__frog.db;
    const t = Date.now() - 3 * 86_400_000;
    const stamp = { created_at: t, updated_at: t };
    const ex = await db
      .from("exercises")
      .select("id")
      .eq("name", "Barbell Bench Press - Medium Grip")
      .limit(1);
    const session = crypto.randomUUID();
    const block = crypto.randomUUID();
    const sets = [
      crypto.randomUUID(),
      crypto.randomUUID(),
      crypto.randomUUID(),
    ];
    const run = async (table: string, rows: object[]) => {
      for (const row of rows) {
        const { error } = await db.from(table).insert(row);
        if (error) throw new Error(`${table}: ${error.message}`);
      }
    };
    await run("sessions", [
      {
        id: session,
        title: "Edit me",
        started_at: t,
        ended_at: t + 3_600_000,
        ...stamp,
      },
    ]);
    await run("session_exercises", [
      {
        id: block,
        session_id: session,
        exercise_id: ex.data?.[0]?.id,
        order_index: 0,
        ...stamp,
      },
    ]);
    await run(
      "set_logs",
      sets.map((id, i) => ({
        id,
        session_exercise_id: block,
        set_no: i,
        set_type: "normal",
        weight_kg: 60.7,
        reps: 8,
        ...stamp,
      })),
    );
    return { session, sets };
  });
}

const setRow = (page: Page, id: string) =>
  page.evaluate(async (setId) => {
    const { data, error } = await window.__frog.db
      .from("set_logs")
      .select("weight_kg,reps,rir_min,deleted_at")
      .eq("id", setId)
      .limit(1);
    if (error) throw new Error(error.message);
    return data?.[0];
  }, id);

test("a finished workout's sets can be corrected and deleted", async ({
  page,
}) => {
  const { session, sets } = await seedWorkout(page);
  await page.goto(`/history/${session}`);
  await page.getByTestId("history-edit").click();

  await page.getByTestId("session-title-input").fill("Edited");
  await page.getByTestId(`edit-reps-${sets[0]}`).fill("");
  await page.getByTestId("history-edit-save").click();
  await expect(page.getByText(/Add at least 1 rep/)).toBeVisible();

  await page.getByTestId(`edit-reps-${sets[0]}`).fill("10");
  await page.getByTestId(`edit-rir-${sets[0]}`).fill("2");
  await page.getByTestId(`edit-delete-${sets[2]}`).click();
  // Still only a draft.
  expect((await setRow(page, sets[2]))?.deleted_at).toBeNull();

  await page.getByTestId("history-edit-save").click();
  await expect(page.getByRole("heading", { name: "Edited" })).toBeVisible();
  await expect(page.getByTestId("history-edit")).toBeVisible();

  expect(await setRow(page, sets[0])).toMatchObject({
    weight_kg: 60.7,
    reps: 10,
    rir_min: 2,
  });
  expect(await setRow(page, sets[1])).toMatchObject({
    weight_kg: 60.7,
    reps: 8,
  });
  expect((await setRow(page, sets[2]))?.deleted_at).not.toBeNull();
});

test("leaving with changes asks first, and discarding writes nothing", async ({
  page,
}) => {
  const { session, sets } = await seedWorkout(page);
  await page.goto(`/history/${session}`);
  await page.getByTestId("history-edit").click();
  await page.getByTestId(`edit-weight-${sets[0]}`).fill("999");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByTestId("history-edit-discard").click();
  await expect(page.getByTestId("history-edit")).toBeVisible();
  expect(await setRow(page, sets[0])).toMatchObject({ weight_kg: 60.7 });
});
