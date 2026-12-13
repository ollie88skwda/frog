// Self-test of the audit rules against synthetic trees (proves the checks can FAIL). bun e2e/lib/audit-test.ts
import { fit, overflow, targets, type El } from "./ui-audit";
const el = (id: string, x: number, y: number, w: number, h: number, type = "Button"): El => ({ type, AXUniqueId: id, frame: { x, y, width: w, height: h }, enabled: true });
const app: El = { type: "Application", frame: { x: 0, y: 0, width: 390, height: 844 }, children: [] };
let bad = 0; const t = (n: string, c: boolean) => { console.log(c ? "ok  " : "BAD ", n); if (!c) bad++; };
t("small target flagged", targets([app, el("tiny", 10, 10, 30, 30)]).length === 1);
t("44pt target ok", targets([app, el("ok", 10, 10, 44, 44)]).length === 0);
t("overflow flagged", overflow([app, el("wide", 0, 10, 500, 44)]).length === 1);
t("in-bounds ok", overflow([app, el("a", 16, 10, 358, 44)]).length === 0);
t("fit: log below fold flagged", fit([app, el("session-log", 200, 800, 152, 104)], ["session-log"]).length === 1);
t("fit: overlap flagged", fit([app, el("a", 0, 100, 100, 100), el("b", 50, 150, 100, 100)], ["a", "b"]).length === 1);
t("fit: ok", fit([app, el("a", 0, 100, 100, 100), el("b", 120, 100, 100, 100)], ["a", "b"]).length === 0);
process.exit(bad ? 1 : 0);
