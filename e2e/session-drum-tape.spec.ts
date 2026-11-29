import { expect, type Page, test } from "@playwright/test";
import { EMAIL, PASSWORD, signIn } from "./helpers";
import {
  makeExercise,
  openRulerSet,
  openSetTypeMenu,
  padType,
  startSessionWith,
  tapValue,
} from "./spotlight-helpers";

// Drum tape entry (approved 2026-11-29): a tap on the active value keeps it
// and moves on; after the last value Log is armed and focused, never pressed.
// The default project is a touch phone, so values type on Frog's own pad.

test.beforeEach(async ({ page }) => {
  test.skip(!EMAIL || !PASSWORD, "run via `bun run e2e` (seeds the user)");
  await page.addInitScript(() => localStorage.setItem("unit", "kg"));
  await signIn(page);
});

const active = (page: Page, col: string) =>
  expect(page.getByTestId(`entry-col-${col}`)).toHaveAttribute(
    "data-active",
    "true",
  );

test("tap advances Weight → Reps → RIR, then arms Log without logging", async ({
  page,
}) => {
  await startSessionWith(page, await makeExercise(page, "DrumBi"));
  await openRulerSet(page, "60", "8");
  await active(page, "weight");
  // The tape itself advances too (a tap, not a drag).
  await page.getByTestId("weight-ruler").tap();
  await active(page, "reps");
  await tapValue(page, "reps-field");
  await active(page, "rir");
  await tapValue(page, "rir-column");
  const log = page.getByTestId("log-set");
  await expect(log).toHaveAttribute("data-armed", "true");
  await expect(log).toBeFocused();
  // Never auto-logs: set 2 is still open, only set 1 is done.
  await expect(page.getByTestId("set-mark-1-state")).not.toHaveAttribute(
    "data-state",
    "done",
  );
  // Weight and reps took set 1's grey values on the way through.
  await expect(page.getByTestId("weight-field")).toHaveValue("60");
  await expect(page.getByTestId("reps-field")).toHaveValue("8");
  // Tapping another box selects it rather than advancing.
  await tapValue(page, "weight-field");
  await active(page, "weight");
  await expect(log).not.toHaveAttribute("data-armed", "true");
});

test("per side: one linked weight, order Weight → Reps L → Reps R → RIR L → RIR R, Same both sides", async ({
  page,
}) => {
  await startSessionWith(page, await makeExercise(page, "DrumUni"));
  await openSetTypeMenu(page);
  await page.getByTestId("set-type-perside").click();
  await expect(page.getByTestId("perside-row")).toBeVisible();
  // One shared weight, no unlink control.
  await expect(page.getByTestId("weight-field-right")).toHaveCount(0);
  await expect(page.getByTestId("weight-split-toggle")).toHaveCount(0);

  await padType(page, "32.5");
  await page.getByTestId("pad-next").click();
  await active(page, "reps-left");
  await padType(page, "10");
  await page.getByTestId("pad-next").click();
  await active(page, "reps-right");
  await page.getByTestId("pad-next").click();
  await active(page, "rir-left");
  await padType(page, "2");
  await page.getByTestId("pad-next").click();
  await active(page, "rir-right");
  await page.getByTestId("pad-done").click();
  await expect(page.getByTestId("number-pad")).toHaveCount(0);
  await expect(page.getByTestId("log-set")).toHaveAttribute(
    "data-armed",
    "true",
  );

  await page.getByTestId("same-both-sides").click();
  await expect(page.getByTestId("reps-field-right")).toHaveValue("10");
  await expect(page.getByTestId("rir-column-right")).toHaveValue("2");
  await page.getByTestId("log-set").click();
  // An even pair logs as one L+R set at the shared weight.
  await expect(page.getByTestId("set-mark-0-side-tag")).toBeVisible();
  await expect(page.getByTestId("set-mark-0")).toContainText("32.5");
  await expect(page.getByTestId("set-mark-0")).toContainText("10");
});

test("keypad: first key replaces, backspace edits, decimal on weight only, no input focus", async ({
  page,
}) => {
  await startSessionWith(page, await makeExercise(page, "DrumPad"));
  await padType(page, "100");
  const weight = page.getByTestId("weight-field");
  await expect(weight).toHaveValue("100");
  await padType(page, "<.5");
  await expect(weight).toHaveValue("10.5");
  await page.getByTestId("pad-next").click();
  // Reps: no decimal key, and the first key replaces.
  await expect(page.getByTestId("pad-key-dot")).toHaveCount(0);
  await padType(page, "8");
  await expect(page.getByTestId("reps-field")).toHaveValue("8");
  // Back on weight, a fresh first key replaces the whole value.
  await tapValue(page, "weight-field");
  await padType(page, "7");
  await expect(weight).toHaveValue("7");
  expect(
    await page.evaluate(
      () => document.activeElement instanceof HTMLInputElement,
    ),
  ).toBe(false);
});
