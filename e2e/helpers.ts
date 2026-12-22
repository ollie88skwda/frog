import { expect, type Page } from "@playwright/test";

// Seeded by scripts/run-e2e.ts: a throwaway test identity and a token for it
// minted with the local test signing key (scripts/convex-test-auth.ts).
// `PASSWORD` keeps its historical name — it is the credential specs sign in
// with — and `!EMAIL || !PASSWORD` is how a spec detects a seeded run.
export const EMAIL = process.env.E2E_EMAIL ?? "";
export const PASSWORD = process.env.E2E_TOKEN ?? "";

declare global {
  interface Window {
    __frog: {
      signIn: (token: string, email: string) => void;
      signOut: () => void;
      db: import("../apps/web/src/lib/e2e-bridge").E2eDb;
    };
  }
}

/** Signs the app into `token`'s identity through the E2E bridge. */
export async function signInAs(page: Page, token: string, email: string) {
  await page.goto("/auth");
  await page.waitForFunction(() => window.__frog !== undefined);
  await page.evaluate(
    ({ token, email }) => window.__frog.signIn(token, email),
    { token, email },
  );
}

export async function signIn(page: Page) {
  await signInAs(page, PASSWORD, EMAIL);
  // Today only offers "Start empty workout" when no session is live, and the
  // suite shares one seeded user — close any session an earlier spec left open.
  await page.evaluate(async () => {
    const now = Date.now();
    const { error } = await window.__frog.db
      .from("sessions")
      .update({ ended_at: now, updated_at: now })
      .is("ended_at", null);
    if (error) throw new Error(error.message);
    // Display units follow the account now (lib/settings.ts), and a device's
    // cached unit is uploaded once when the account has none. Reset both so a
    // spec that seeds `unit=kg` can't leak kg into later specs on this shared
    // user; a spec's own addInitScript/setItem re-applies on the next load.
    const reset = await window.__frog.db.from("user_prefs").update({
      weight_unit: null,
      distance_unit: null,
      measurement_unit: null,
    });
    if (reset.error) throw new Error(reset.error.message);
    for (const k of ["unit", "distanceUnit", "measurementUnit"])
      localStorage.removeItem(k);
  });
  await page.goto("/");
  await expect(page.getByTestId("start-session-btn")).toBeVisible();
}

/** Creates a custom exercise via the Library "+ Custom exercise" sheet. Assumes
 * the caller is already on /library. */
export async function createExercise(page: Page, name: string) {
  await page.getByTestId("new-exercise-btn").click();
  await page.getByTestId("exercise-name-input").fill(name);
  await page.getByTestId("add-exercise-btn").click();
}

/** Poll until an exercise with this exact name exists server-side (optimistic
 * UI can show it before the insert lands; a full-page goto would abort it). */
export async function waitForExercise(page: Page, name: string) {
  await expect
    .poll(() =>
      page.evaluate(async (n) => {
        const { count, error } = await window.__frog.db
          .from("exercises")
          .select("id", { count: "exact", head: true })
          .eq("name", n);
        if (error) throw new Error(error.message);
        return count ?? 0;
      }, name),
    )
    .toBe(1);
}

/** Poll until this exercise has `expected` set_logs rows server-side (each
 * commit fires its inserts behind the optimistic row; a full-page goto would
 * abort them). A unilateral set is two rows. */
export async function waitForSetLogs(
  page: Page,
  exerciseName: string,
  expected: number,
) {
  await expect
    .poll(() =>
      page.evaluate(async (n) => {
        const { data: ex, error: exError } = await window.__frog.db
          .from("exercises")
          .select("id")
          .eq("name", n)
          .single();
        if (exError) throw new Error(exError.message);
        const { data: ses, error: sesError } = await window.__frog.db
          .from("session_exercises")
          .select("id")
          .eq("exercise_id", ex.id);
        if (sesError) throw new Error(sesError.message);
        if (!ses.length) return 0;
        const { count, error } = await window.__frog.db
          .from("set_logs")
          .select("id", { count: "exact", head: true })
          .in(
            "session_exercise_id",
            ses.map((s) => s.id),
          );
        if (error) throw new Error(error.message);
        return count ?? 0;
      }, exerciseName),
    )
    .toBe(expected);
}

/** Poll until the session notes have landed server-side (the notes mutation is
 * debounced + optimistic; a reload before it lands would abort the PATCH). */
export async function waitForSessionNotes(page: Page, notes: string) {
  await expect
    .poll(() =>
      page.evaluate(async (n) => {
        const { count, error } = await window.__frog.db
          .from("sessions")
          .select("id", { count: "exact", head: true })
          .eq("notes", n);
        if (error) throw new Error(error.message);
        return count ?? 0;
      }, notes),
    )
    .toBe(1);
}

/** Poll until a condition is untracked server-side (the untrack mutation is
 * optimistic; a full-page goto before it lands would abort it). */
export async function waitForConditionUntracked(page: Page, metricId: string) {
  await expect
    .poll(() =>
      page.evaluate(async (id) => {
        const { count, error } = await window.__frog.db
          .from("tracked_conditions")
          .select("id", { count: "exact", head: true })
          .eq("metric_id", id)
          .eq("tracked", false);
        if (error) throw new Error(error.message);
        return count ?? 0;
      }, metricId),
    )
    .toBe(1);
}

/** Rows the app still considers live — deletes are soft (`deleted_at`), so a
 * plain `rowCount` never drops after one. */
export async function liveRowCount(page: Page, table: string): Promise<number> {
  return page.evaluate(async (t) => {
    const { count, error } = await window.__frog.db
      .from(t)
      .select("id", { count: "exact", head: true })
      .is("deleted_at", null);
    if (error) throw new Error(error.message);
    return count ?? 0;
  }, table);
}

export async function rowCount(page: Page, table: string): Promise<number> {
  return page.evaluate(async (t) => {
    const { count, error } = await window.__frog.db
      .from(t)
      .select("id", { count: "exact", head: true });
    if (error) throw new Error(error.message);
    return count ?? 0;
  }, table);
}

/** Open the shared exercise Filters panel (library, session picker, editor). */
export async function openExerciseFilters(page: Page) {
  const toggle = page.getByTestId("exercise-filters-toggle");
  if ((await toggle.getAttribute("aria-expanded")) !== "true")
    await toggle.click();
}
