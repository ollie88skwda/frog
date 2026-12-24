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

// Drum tape entry (approved 2026-11-29): a tap on the tape or its pill keeps
// the value and moves on; a tap on the active value box opens the number pad
// (r7); after the last value Log is armed and focused, never pressed. The
// default project is a touch phone, so values type on Frog's own pad.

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
  await page.getByTestId("reps-ruler").tap();
  await active(page, "rir");
  await page.getByTestId("rir-ruler").tap();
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

test("per side: one linked weight, one side at a time: Weight → Reps L → RIR L → Reps R → RIR R", async ({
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
  // Next after a side's reps goes to that side's RIR (boss 2026-12-11).
  await page.getByTestId("pad-next").click();
  await active(page, "rir-left");
  await padType(page, "2");
  await page.getByTestId("pad-next").click();
  await active(page, "reps-right");
  await padType(page, "10");
  await page.getByTestId("pad-next").click();
  await active(page, "rir-right");
  await padType(page, "2");
  await page.getByTestId("pad-done").click();
  await expect(page.getByTestId("number-pad")).toHaveCount(0);
  await expect(page.getByTestId("log-set")).toHaveAttribute(
    "data-armed",
    "true",
  );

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

test("pad motion: slides up and down on transforms, Log never moves", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await startSessionWith(page, await makeExercise(page, "DrumMotion"));
  const log = page.getByTestId("log-set");
  const logTop = async () => (await log.boundingBox())?.y ?? Number.NaN;
  const before = await logTop();
  // Frame-sample the pad's top and Log's top through the open (280 ms).
  const sample = () =>
    page.evaluate(
      () =>
        new Promise<{ pad: number[]; log: number[] }>((resolve) => {
          const pad: number[] = [];
          const log: number[] = [];
          const t0 = performance.now();
          const tick = () => {
            const p = document.querySelector('[data-testid="number-pad"]');
            const l = document.querySelector('[data-testid="log-set"]');
            if (p) pad.push(p.getBoundingClientRect().top);
            if (l) log.push(l.getBoundingClientRect().top);
            if (performance.now() - t0 < 420) requestAnimationFrame(tick);
            else resolve({ pad, log });
          };
          tick();
        }),
    );
  await page
    .locator('[data-testid^="entry-col-"][data-active="true"]')
    .first()
    .click();
  const open = await sample();
  // It travels: several distinct positions, moving up, ending at rest.
  expect(new Set(open.pad.map(Math.round)).size).toBeGreaterThan(3);
  expect(open.pad[0]).toBeGreaterThan(open.pad[open.pad.length - 1] + 40);
  for (const y of open.log) expect(Math.abs(y - before)).toBeLessThan(1);
  // Closing slides it back down behind Log, then it unmounts.
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await expect(page.getByTestId("number-pad")).toHaveCount(0);
  expect(Math.abs((await logTop()) - before)).toBeLessThan(1);
});
