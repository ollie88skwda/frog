import { expect, type Page, test } from "@playwright/test";
import { EMAIL, PASSWORD, signIn } from "./helpers";
import {
  addSet,
  fillSet,
  logSet,
  makeExercise,
  openSetTypeMenu,
  padType,
  selectValue,
  startSessionWith,
  tapValue,
  valueBox,
} from "./spotlight-helpers";

// Boss session UX round 2 (2026-11-25 r2, docs/ux-audit/2026-11-25-r2/session).
// One behavioural check per note; frames come from ux2-session-evidence.spec.ts.

test.beforeEach(async ({ page }) => {
  test.skip(!EMAIL || !PASSWORD, "run via `bun run e2e` (seeds the user)");
  await page.addInitScript(() => localStorage.setItem("unit", "kg"));
  await signIn(page);
});

/** Whether the element's centre is the topmost hit and inside the viewport. */
function onScreen(page: Page, testId: string) {
  return page.getByTestId(testId).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    return (
      r.top >= 0 &&
      r.bottom <= window.innerHeight &&
      !!hit &&
      (hit === el || el.contains(hit))
    );
  });
}

test("item 6: from set 2 the ruler and Log stay on screen in a short, keyboard-sized viewport", async ({
  page,
}) => {
  await startSessionWith(page, await makeExercise(page, "Ruler"));
  // No ruler before the first logged set of the exercise.
  await expect(page.getByTestId("entry-col-weight")).toHaveAttribute(
    "data-active",
    "true",
  );
  await expect(page.getByTestId("weight-ruler")).toHaveCount(0);
  await fillSet(page, "50", "10");
  await logSet(page);
  await addSet(page);
  await openSetTypeMenu(page);
  await page.getByTestId("set-type-perside").click();
  // 390x397 is what a 390x844 phone has left with the keyboard up.
  for (const [w, h] of [
    [390, 844],
    [390, 397],
    [360, 640],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    await selectValue(page, "weight-field");
    await expect.poll(() => onScreen(page, "weight-ruler")).toBe(true);
    await expect.poll(() => onScreen(page, "log-set")).toBe(true);
  }
});

test("Add a set opens a set after a reload with more sets logged than planned", async ({
  page,
}) => {
  // Found on the iOS simulator: `addedSets` is device-local and reset by a
  // reload, so 3 logged sets on a 1-set plan needed 3 presses.
  await startSessionWith(page, await makeExercise(page, "Reload"));
  for (let i = 0; i < 3; i++) {
    await fillSet(page, "50", "10");
    await logSet(page);
    await expect(page.getByTestId("add-set-panel")).toBeVisible();
  }
  await page.reload();
  await page.getByTestId("add-set-panel").click();
  await expect(page.getByTestId("log-set")).toBeVisible();
});

test("iOS keyboard: on touch a value box tap selects it and never focuses an input", async ({
  page,
}) => {
  // Drum tape (2026-11-29): touch values are typed on Frog's own pad, so no
  // input ever takes focus and iOS never raises its keyboard (it used to,
  // and a tap whose pointerdown changed the DOM left digits in the previous
  // field: Weight 105 -> tap Reps -> 5 gave 1055).
  await startSessionWith(page, await makeExercise(page, "Focus"));
  await tapValue(page, "reps-field");
  await expect(page.getByTestId("entry-col-reps")).toHaveAttribute(
    "data-active",
    "true",
  );
  await padType(page, "5");
  await expect(page.getByTestId("reps-field")).toHaveValue("5");
  await expect(page.getByTestId("weight-field")).toHaveValue("");
  const focusedInput = await page.evaluate(
    () => document.activeElement instanceof HTMLInputElement,
  );
  expect(focusedInput).toBe(false);
});

test("per side with the pad open: the pinned ruler/pad/Log never covers the active weight", async ({
  page,
}) => {
  // Seen on the iPhone 17 simulator (docs/ux-audit/2026-11-25-r2/session/
  // 10-after-rebased.png): the sticky footer overlapped the weight box's
  // bottom edge at a 404px visible height. The pad now takes the keyboard's
  // place in that footer.
  await startSessionWith(page, await makeExercise(page, "Stack"));
  await fillSet(page, "50", "10");
  await logSet(page);
  await addSet(page);
  await openSetTypeMenu(page);
  await page.getByTestId("set-type-perside").click();
  // No last time yet: set 2 shows set 1's 50 as a grey placeholder (and the
  // ruler reads it), never a bare 0, and an untouched placeholder isn't a value.
  await expect(page.getByTestId("weight-field")).toHaveValue("");
  await expect(page.getByTestId("weight-field")).toHaveAttribute(
    "data-ghost",
    "50",
  );
  await expect(page.getByTestId("weight-ruler-wrap")).toHaveAttribute(
    "data-ghost",
    "50",
  );
  // r7 (0a2a4e7): the dock's keypad button is gone; a tap on the active
  // value box opens the pad.
  await page
    .locator('[data-testid^="entry-col-"][data-active="true"]')
    .first()
    .click();
  await expect(page.getByTestId("number-pad")).toBeVisible();
  for (const [w, h] of [
    [390, 844],
    [360, 640],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    // Re-select so the reveal runs at this size (the pad stays open). The
    // exercise title no longer scrolls away (boss 2026-12-06), so on a
    // 360x640 screen the band between the Now row and the pad holds one value
    // row: bring each box into that band first, the way a thumb scrolls the
    // panel, then tap it.
    for (const field of ["reps-field-left", "weight-field"]) {
      await valueBox(page, field).evaluate((el) => {
        const panel = el.closest<HTMLElement>('[data-testid="entry-panel"]');
        const now = panel?.querySelector('[data-testid="now-tab"]');
        if (!panel || !now) return;
        panel.scrollTop +=
          el.getBoundingClientRect().top -
          now.getBoundingClientRect().bottom -
          4;
      });
      await tapValue(page, field);
    }
    await expect
      .poll(() =>
        page.evaluate(() => {
          const rect = (q: string) =>
            document.querySelector(q)?.getBoundingClientRect() as DOMRect;
          const now = rect('[data-testid="now-tab"]');
          const cell = rect('[data-testid="entry-col-weight"]');
          const footer = rect("[data-entry-footer]");
          return cell.top >= now.bottom - 1 && cell.bottom <= footer.top + 1;
        }),
      )
      .toBe(true);
    await expect.poll(() => onScreen(page, "log-set")).toBe(true);
  }
});
