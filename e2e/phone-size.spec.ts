// Phone-size gate for the Capacitor app (html.native) and phone-width web:
// at 375 and 440 pt wide, every routed screen and the main sheets must have no
// horizontal overflow, no element past the right/left edge, no text under
// MIN_FONT, and no tappable under 44x44. Repeatable:
//   bun scripts/run-e2e.ts e2e/phone-size.spec.ts
// (needs a LOCAL Convex backend; seeds a demo history for the throwaway
// identity through scripts/seed-dev-account.ts.) PHONE_SIZE_REPORT=<path prefix> also writes
// every violation to <prefix>-<width>.txt; PHONE_SIZE_SHOTS=<dir> saves a
// screenshot per screen.
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { loadOrCreateTestAuth } from "../scripts/convex-test-auth";
import { EMAIL, PASSWORD, signInAs } from "./helpers";

test.skip(!EMAIL || !PASSWORD, "run via `bun scripts/run-e2e.ts`");
test.setTimeout(600_000);

const MIN_FONT = 13; // Apple HIG caption floor; nothing below 12 ever.
const MIN_TAP = 44;

type Hit = { kind: string; sel: string; detail: string };

async function audit(page: Page): Promise<Hit[]> {
  return page.evaluate(
    ({ minFont, minTap }) => {
      const vw = document.documentElement.clientWidth;
      const hits: { kind: string; sel: string; detail: string }[] = [];
      // Dev/E2E builds stamp data-frog-src (file:line) on JSX; fall back to
      // tag + testid + class so repeated rows collapse to one violation.
      const name = (el: Element) =>
        el.getAttribute("data-frog-src") ??
        `${el.tagName.toLowerCase()}${
          el.getAttribute("data-testid")
            ? `[${el.getAttribute("data-testid")?.replace(/[0-9a-f-]{8,}|\d+/g, "#")}]`
            : ""
        }.${String(el.getAttribute("class") ?? "").slice(0, 40)}`;
      const de = document.documentElement;
      if (de.scrollWidth > de.clientWidth + 0.5)
        hits.push({
          kind: "scroll-x",
          sel: "html",
          detail: `${de.scrollWidth}>${de.clientWidth}`,
        });
      const inHScroller = (el: Element) => {
        for (let p = el.parentElement; p; p = p.parentElement) {
          const o = getComputedStyle(p).overflowX;
          if ((o === "auto" || o === "scroll") && p.scrollWidth > p.clientWidth)
            return true;
        }
        return false;
      };
      const visible = (el: Element) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        const cs = getComputedStyle(el);
        return (
          cs.visibility !== "hidden" &&
          cs.display !== "none" &&
          Number(cs.opacity) > 0
        );
      };
      const seen = new Set<string>();
      const add = (kind: string, el: Element, detail: string) => {
        const k = `${kind}|${name(el)}`;
        if (seen.has(k)) return;
        seen.add(k);
        hits.push({
          kind,
          sel: `${name(el)} "${(el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 24)}"`,
          detail,
        });
      };
      for (const el of Array.from(document.body.querySelectorAll("*"))) {
        if (el.closest("svg") || el.closest('[data-testid^="annotate-"]'))
          continue;
        if (!visible(el)) continue;
        const r = el.getBoundingClientRect();
        if (!inHScroller(el) && (r.right > vw + 1 || r.left < -1))
          add(
            "off-screen",
            el,
            `${Math.round(r.left)}..${Math.round(r.right)} of ${vw}`,
          );
        // Text: any element that directly owns non-empty text.
        const own = Array.from(el.childNodes).some(
          (n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== "",
        );
        if (own) {
          const fs = Number.parseFloat(getComputedStyle(el).fontSize);
          if (fs < minFont) add("font", el, `${fs}px`);
          if (
            el instanceof HTMLElement &&
            getComputedStyle(el).textOverflow === "ellipsis" &&
            el.scrollWidth > el.clientWidth + 1 &&
            !el.hasAttribute("title")
          )
            add("clipped-text", el, `${el.scrollWidth}>${el.clientWidth}`);
        }
        if (
          el instanceof HTMLInputElement ||
          el instanceof HTMLTextAreaElement ||
          el instanceof HTMLSelectElement
        ) {
          const fs = Number.parseFloat(getComputedStyle(el).fontSize);
          if (
            fs < 16 &&
            !(
              el instanceof HTMLInputElement &&
              ["hidden", "file"].includes(el.type)
            )
          )
            add("input-font", el, `${fs}px`);
        }
        const tappable =
          el.matches(
            'button, a[href], [role="button"], [role="tab"], [role="menuitem"], [role="switch"], [role="checkbox"], [role="combobox"], [role="option"], select, input:not([type=hidden]):not([type=file]), textarea, summary',
          ) && !el.hasAttribute("disabled");
        if (tappable) {
          // Visually hidden controls (skip link, sr-only inputs) are 1x1.
          // The hit area is the larger of the box and its ::after extender
          // (theme.css grows every touch tappable to 44pt that way).
          const after = getComputedStyle(el, "::after");
          const aw =
            after.content !== "none" ? Number.parseFloat(after.width) || 0 : 0;
          const ah =
            after.content !== "none" ? Number.parseFloat(after.height) || 0 : 0;
          const w = Math.max(r.width, aw);
          const h = Math.max(r.height, ah);
          const hidden1px = r.width <= 1 && r.height <= 1;
          if (!hidden1px && (w < minTap - 0.5 || h < minTap - 0.5)) {
            // Inline text links inside a paragraph are exempt (HIG: body links).
            const inline =
              el.tagName === "A" &&
              getComputedStyle(el).display === "inline" &&
              !!el.closest("p, li");
            if (!inline) add("tap", el, `${Math.round(w)}x${Math.round(h)}`);
          }
        }
      }
      return hits;
    },
    { minFont: MIN_FONT, minTap: MIN_TAP },
  );
}

const SHOTS = process.env.PHONE_SIZE_SHOTS;
const report: string[] = [];

async function check(page: Page, label: string, vp: number) {
  await page.waitForTimeout(700);
  const hits = await audit(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${vp}-${label}.png` });
  for (const h of hits)
    report.push(`${vp} ${label} ${h.kind} ${h.sel} ${h.detail}`);
  return hits;
}

// Routes needing seeded ids are filled in below.
const STATIC_ROUTES: [string, string][] = [
  ["today", "/"],
  ["plan-program", "/plan?s=program"],
  ["plan-routines", "/plan?s=routines"],
  ["plan-library", "/plan?s=library"],
  ["plan-build", "/plan/build"],
  ["progress-overview", "/progress"],
  ["progress-volume", "/progress?s=volume"],
  ["progress-strength", "/progress?s=strength"],
  ["progress-effort", "/progress?s=effort"],
  ["progress-body", "/progress?s=body"],
  ["progress-lab", "/progress?s=lab"],
  ["history", "/history"],
  ["you-profile", "/you"],
  ["you-settings", "/you?s=settings"],
  ["settings-training", "/you?s=settings&g=training"],
  ["settings-coach", "/you?s=settings&g=coach"],
  ["settings-look", "/you?s=settings&g=look"],
  ["settings-notifications", "/you?s=settings&g=notifications"],
  ["settings-data", "/you?s=settings&g=data"],
  ["settings-account", "/you?s=settings&g=account"],
  ["you-rules", "/you/rules"],
  ["changelog", "/changelog"],
  ["privacy", "/privacy"],
  ["support", "/support"],
  ["routine-new", "/routines/new"],
  ["trainer", "/trainer"],
  ["calendar", "/calendar"],
  ["measures", "/measures"],
  ["import", "/import"],
];

for (const vp of [375, 440]) {
  test(`phone size ${vp}`, async ({ browser }) => {
    const ctx = await browser.newContext({
      viewport: { width: vp, height: vp === 375 ? 667 : 956 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      document.documentElement.classList.add("native");
      localStorage.setItem("mode", "night");
    });
    // Own identity, so the 12 weeks of demo history below never land on the
    // shared suite user (specs that run after this one assert on its data).
    // The `e2e-` sub is swept by scripts/e2e-cleanup.ts.
    const keyPath = process.env.E2E_TEST_KEY;
    if (!keyPath) throw new Error("E2E_TEST_KEY unset — run via `bun run e2e`");
    const owner = `e2e-p${vp}${Date.now().toString(36)}`;
    const token = await (await loadOrCreateTestAuth(keyPath)).mint(owner);
    await signInAs(page, token, `${owner}@frog.test`);
    await page.goto("/");
    {
      // Demo history for the throwaway identity (admin script, local only).
      const r = spawnSync(
        "bun",
        ["scripts/seed-dev-account.ts", "--owner", owner, "--weeks", "12"],
        { encoding: "utf8", env: process.env },
      );
      if (r.status !== 0)
        throw new Error(`seed failed: ${r.stderr || r.stdout}`);
    }
    await page.goto("/");
    await page.waitForTimeout(1500);
    const ids = await page.evaluate(async () => {
      const db = window.__frog.db;
      const s = await db
        .from("sessions")
        .select("id")
        .not("ended_at", "is", null)
        .limit(1);
      const e = await db.from("exercises").select("id").limit(1);
      const r = await db.from("routines").select("id").limit(1);
      return {
        history: s.data?.[0]?.id as string | undefined,
        exercise: e.data?.[0]?.id as string | undefined,
        routine: r.data?.[0]?.id as string | undefined,
      };
    });
    const routes = [...STATIC_ROUTES];
    if (ids.history) routes.push(["history-detail", `/history/${ids.history}`]);
    if (ids.exercise) routes.push(["lift", `/exercises/${ids.exercise}`]);
    if (ids.routine)
      routes.push(["routine-edit", `/routines/${ids.routine}/edit`]);
    for (const [label, path] of routes) {
      await page.goto(path);
      await check(page, label, vp);
    }

    // Live session: number pad, set menu, finish sheet.
    const endLive = () =>
      page.evaluate(async () => {
        const now = Date.now();
        await window.__frog.db
          .from("sessions")
          .update({ ended_at: now, updated_at: now })
          .is("ended_at", null);
      });
    await endLive();
    await page.goto("/");
    await page.getByTestId("start-session-btn").first().click();
    await page.waitForURL(/\/session\//);
    await check(page, "session-empty", vp);
    const pick = page.locator('[data-testid^="pick-exercise-"]').first();
    await pick.click();
    await page.getByTestId("weight-field").waitFor();
    await check(page, "session-live", vp);
    // The weight cell is the active column; the pad is open by default.
    await page
      .getByTestId("number-pad")
      .waitFor({ timeout: 5000 })
      .catch(() => {});
    await check(page, "session-pad", vp);
    await page.keyboard.press("Escape");
    await page
      .getByTestId("session-menu")
      .tap({ timeout: 5000 })
      .catch(() => {});
    await check(page, "session-menu", vp);
    await page.keyboard.press("Escape");
    await page
      .getByTestId("session-finish")
      .tap({ timeout: 5000 })
      .catch(() => {});
    await check(page, "session-finish", vp);
    await page.keyboard.press("Escape");
    await endLive();

    // Signed out: sign in / sign up.
    await page.evaluate(() => window.__frog.signOut());
    await page.goto("/auth");
    await check(page, "auth-sign-in", vp);
    await page
      .getByText(/sign up|create account|new here/i)
      .first()
      .tap({ timeout: 5000 })
      .catch(() => {});
    await check(page, "auth-sign-up", vp);
    await ctx.close();

    if (process.env.PHONE_SIZE_REPORT)
      writeFileSync(
        `${process.env.PHONE_SIZE_REPORT}-${vp}.txt`,
        report.filter((l) => l.startsWith(String(vp))).join("\n"),
      );
    expect(
      report.filter((l) => l.startsWith(String(vp))),
      "phone-size violations",
    ).toEqual([]);
  });
}
