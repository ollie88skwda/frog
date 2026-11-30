import { type Page, test } from "@playwright/test";
import { EMAIL, PASSWORD, signIn } from "./helpers";
import {
  makeExercise,
  openRulerSet,
  openSetTypeMenu,
  startSessionWith,
  valueBox,
} from "./spotlight-helpers";

// Evidence capture for the Drum tape ruler port
// (docs/ux-audit/2026-11-29/drum-tape). UX_SHOTS=before|after|r7 names the
// frames. Tolerant steps, no behaviour asserts (those live in
// session-drum-tape.spec.ts).

const SHOTS = "docs/ux-audit/2026-11-29/drum-tape";
const tag = process.env.UX_SHOTS;

test.skip(!tag, "evidence capture only (UX_SHOTS=before|after|r7)");

test.beforeEach(async ({ page }) => {
  test.skip(!EMAIL || !PASSWORD, "run via `bun run e2e` (seeds the user)");
  await page.addInitScript(() => localStorage.setItem("unit", "kg"));
  await signIn(page);
});

async function panelShot(page: Page, name: string) {
  await page.waitForTimeout(350);
  await page.getByTestId("entry-panel").screenshot({
    path: `${SHOTS}/${name}-${tag}.png`,
  });
}

async function setMode(page: Page, mode: "day" | "night") {
  await page.evaluate(
    (m) => document.documentElement.setAttribute("data-mode", m),
    mode,
  );
}

for (const w of [390, 360] as const)
  for (const mode of ["day", "night"] as const)
    test(`frames ${w} ${mode}`, async ({ page }) => {
      test.skip(tag !== "after" && w !== 390, "390 only");
      test.skip(tag === "r7" && mode !== "day", "r7: 390 day only");
      await page.setViewportSize({ width: w, height: 844 });
      const EX = await makeExercise(page, "DrumTape");
      await startSessionWith(page, EX);
      await openRulerSet(page, "100", "8");
      await setMode(page, mode);
      if (tag === "before") await page.getByTestId("weight-field").click();
      else {
        // The active value box opens the pad (r7).
        await valueBox(page, "weight-field").click();
        await panelShot(page, `bi-pad-${w}-${mode}`);
        await page.getByTestId("pad-key-1").click();
        await page.locator("body").click({ position: { x: 5, y: 5 } });
      }
      if (tag !== "r7") await panelShot(page, `bi-${w}-${mode}`);
      await openSetTypeMenu(page);
      await page.getByTestId("set-type-perside").click();
      if (tag === "before") await page.getByTestId("weight-field").click();
      await panelShot(page, `uni-${w}-${mode}`);
    });
