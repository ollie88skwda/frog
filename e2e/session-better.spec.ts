import { expect, type Page, test } from "@playwright/test";
import { EMAIL, PASSWORD, signIn } from "./helpers";
import {
  logSet,
  makeExercise,
  selectValue,
  startSessionWith,
  tapValue,
} from "./spotlight-helpers";

// The boss's 2026-12-06 session asks (docs/ux-audit/2026-12-06-better):
// 1 the number pad slides/fades (transform + opacity only), 2 the logger
// overlays the page so the exercise title never moves, 3 written notes stay
// on screen, 4 the logger drags down by a visible handle and back up, 5 no
// jitter: nothing behind the moving sheet shifts. BETTER_SHOTS=1 also saves
// a screenshot per step.

const SHOTS = `docs/ux-audit/2026-12-06-better/web${process.env.BETTER_SHOTS === "before" ? "/before" : ""}`;

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  test.skip(!EMAIL || !PASSWORD, "run via `bun run e2e` (seeds the user)");
  await page.addInitScript(() => localStorage.setItem("unit", "kg"));
  await signIn(page);
});

async function shot(page: Page, name: string) {
  if (!process.env.BETTER_SHOTS) return;
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/** Samples, every frame for `ms`, the title's top, the sheet body's and the
 * pad's transform/opacity, and which properties are animating. */
async function sample(page: Page, act: () => Promise<void>, ms = 420) {
  await page.evaluate((ms) => {
    const w = window as unknown as { __s: unknown[] };
    w.__s = [];
    const t0 = performance.now();
    const tick = () => {
      const q = (s: string) => document.querySelector<HTMLElement>(s);
      const title = q('[data-testid="exercise-name"]');
      const body = q("[data-logger-body]");
      const pad = q('[data-testid="number-pad"]');
      const anims = document
        .getAnimations()
        .flatMap((a) =>
          ((a.effect as KeyframeEffect | null)?.getKeyframes() ?? []).flatMap(
            (k) =>
              Object.keys(k).filter(
                (p) =>
                  !["offset", "easing", "composite", "computedOffset"].includes(
                    p,
                  ),
              ),
          ),
        );
      w.__s.push({
        t: Math.round(performance.now() - t0),
        titleY: title ? Math.round(title.getBoundingClientRect().top) : null,
        body: body ? getComputedStyle(body).transform : null,
        padO: pad
          ? Number(getComputedStyle(pad.parentElement ?? pad).opacity)
          : null,
        props: [...new Set(anims)],
      });
      if (performance.now() - t0 < ms) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, ms);
  await act();
  await page.waitForTimeout(ms + 80);
  return page.evaluate(
    () =>
      (window as unknown as { __s: unknown[] }).__s as {
        t: number;
        titleY: number | null;
        body: string | null;
        padO: number | null;
        props: string[];
      }[],
  );
}

const ALLOWED = new Set(["transform", "opacity"]);

test("boss asks 1-5: pad motion, overlay, notes, drag handle, no jitter", async ({
  page,
}) => {
  const A = await makeExercise(page, "BetterA");
  const B = await makeExercise(page, "BetterB");
  await startSessionWith(page, A);

  // Ask 3: a written setup note shows on the screen without opening it.
  await page.getByTestId("setup-add").click();
  await page
    .getByTestId("setup-notes")
    .fill("Seat 4, grip wide, pause at the chest");
  await page.getByTestId("setup-save").click();
  await expect(page.getByTestId("setup-note")).toBeVisible();
  await expect(page.getByTestId("setup-note")).toBeInViewport();

  // Log two sets so there is a list behind the sheet.
  for (const [w, r] of [
    ["60", "8"],
    ["62.5", "6"],
  ]) {
    await page.getByTestId("weight-field").fill(w);
    await page.getByTestId("reps-field").fill(r);
    await logSet(page);
    if (await page.getByTestId("add-set").isVisible())
      await page.getByTestId("add-set").click();
  }
  await shot(page, "session-closed");

  const title = page.getByTestId("exercise-name");
  const titleTop = (await title.boundingBox())?.y ?? -1;
  expect(titleTop).toBeGreaterThanOrEqual(0);

  // Ask 1 + 2 + 5: open the pad. The title never moves; the sheet travels
  // through intermediate frames; only transform/opacity animate.
  await selectValue(page, "weight-field");
  const open = await sample(page, async () => {
    await tapValue(page, "weight-field");
  });
  await expect(page.getByTestId("number-pad")).toBeVisible();
  await shot(page, "session-pad-open");
  const moving = open.filter((s) => s.body && s.body !== "none");
  expect(moving.length, "the sheet rises over several frames").toBeGreaterThan(
    3,
  );
  const fading = open.filter(
    (s) => s.padO != null && s.padO > 0.02 && s.padO < 0.98,
  );
  expect(fading.length, "the pad fades in").toBeGreaterThan(1);
  for (const s of open)
    for (const p of s.props) expect(ALLOWED.has(p), p).toBe(true);
  expect(
    new Set(open.map((s) => s.titleY)).size,
    "title fixed while opening",
  ).toBe(1);
  expect((await title.boundingBox())?.y).toBe(titleTop);
  await expect(page.getByTestId("setup-note")).toBeInViewport();

  // Close it: same checks the other way.
  const close = await sample(page, async () => {
    await page.keyboard.press("Escape");
  });
  await expect(page.getByTestId("number-pad")).toBeHidden();
  for (const s of close)
    for (const p of s.props) expect(ALLOWED.has(p), p).toBe(true);
  expect(
    new Set(close.map((s) => s.titleY)).size,
    "title fixed while closing",
  ).toBe(1);
  expect(
    close.filter((s) => s.body && s.body !== "none").length,
  ).toBeGreaterThan(2);

  // Ask 4: the handle is visible; dragging it down collapses the sheet so the
  // sets show, and dragging it back up restores it.
  const handle = page.getByTestId("logger-handle");
  await expect(handle).toBeVisible();
  const hb = await handle.boundingBox();
  if (!hb) throw new Error("no handle box");
  const sheet = page.getByTestId("logger-sheet");
  const drag = async (dy: number) => {
    const x = hb.x + hb.width / 2;
    const y0 = (await handle.boundingBox())?.y ?? hb.y;
    await page.mouse.move(x, y0 + 8);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++)
      await page.mouse.move(x, y0 + 8 + (dy * i) / 10);
    await page.mouse.up();
  };
  const collapse = await sample(page, () => drag(400));
  await expect(sheet).toHaveAttribute("data-collapsed", "true");
  expect(
    new Set(collapse.map((s) => s.titleY)).size,
    "title fixed while collapsing",
  ).toBe(1);
  await expect(page.getByTestId("set-mark-0")).toBeInViewport();
  await shot(page, "session-collapsed");
  await drag(-400);
  await expect(sheet).toHaveAttribute("data-collapsed", "false");
  await expect(page.getByTestId("log-set")).toBeInViewport();
  // A tap on the handle toggles too (keyboard / VoiceOver path).
  await handle.click();
  await expect(sheet).toHaveAttribute("data-collapsed", "true");
  await handle.click();
  await expect(sheet).toHaveAttribute("data-collapsed", "false");

  // Ask 2: after moving to the next exercise the new title is on screen at
  // the same spot.
  await page.getByTestId("session-menu").click();
  await page.getByTestId("open-exercise-picker").click();
  await page.getByTestId(`pick-exercise-${B}`).click();
  await expect(title).toHaveText(B);
  await page.waitForTimeout(400);
  await expect(title).toBeInViewport();
  expect((await title.boundingBox())?.y).toBe(titleTop);
  await page.getByTestId("exercise-prev").click();
  await expect(title).toHaveText(A);
  await page.waitForTimeout(400);
  expect((await title.boundingBox())?.y).toBe(titleTop);
  await expect(page.getByTestId("setup-note")).toBeInViewport();
  await shot(page, "session-after-switch");
});
