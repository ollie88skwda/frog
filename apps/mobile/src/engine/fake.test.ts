import { expect, test } from "bun:test";
import { createFakeEngine } from "./fake";
import type { EngineError } from "./types";

const NOW = Date.UTC(2026, 11, 23, 12);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function boot() {
  const e = createFakeEngine({ now: () => NOW });
  e.boot({ dbDir: "", timeZone: "UTC", firstWeekday: 0 });
  return e;
}
const code = (f: () => unknown) => {
  try {
    f();
  } catch (x) {
    return (x as EngineError).code;
  }
  return null;
};
/** The fixture has one open workout; finish it. */
function idle() {
  const e = boot();
  const open = e.call("session.active", {})!;
  e.call("session.finish", { sessionId: open.id, input: { endedAt: NOW } });
  return e;
}

test("only one workout can be open, and a replayed start still succeeds", () => {
  const e = boot();
  const open = e.call("session.active", {})!;
  const routineId = e.call("today.get", {}).routines[0]!.id;
  for (const f of [
    () => e.call("session.start", {}),
    () => e.call("session.startFromRoutine", { routineId }),
  ]) {
    try {
      f();
      throw new Error("not refused");
    } catch (x) {
      expect((x as EngineError).code).toBe("SESSION_OPEN");
      expect((x as EngineError).detail?.openSessionId).toBe(open.id);
    }
  }
  expect(e.call("session.start", { id: open.id }).id).toBe(open.id);
});

test("moving a finished start keeps the duration and impossible times are refused", () => {
  const e = idle();
  const s = e.call("session.start", { startedAt: NOW - 2 * HOUR });
  e.call("session.finish", { sessionId: s.id, input: { endedAt: NOW - HOUR } });
  const update = (patch: { startedAt?: number; endedAt?: number }) =>
    e.call("session.update", { sessionId: s.id, patch });
  update({ startedAt: NOW - DAY });
  const after = e.call("session.get", { sessionId: s.id })!.session;
  expect(after.endedAt).toBe(NOW - DAY + HOUR);
  expect(code(() => update({ startedAt: NOW + HOUR }))).toBe("INVALID_ARGS");
  expect(code(() => update({ endedAt: NOW - 2 * DAY }))).toBe("INVALID_ARGS");
  expect(code(() => e.call("session.start", { startedAt: NOW + HOUR }))).toBe(
    "INVALID_ARGS",
  );
});

test("a workout logged for an earlier day needs an end", () => {
  const e = idle();
  const s = e.call("session.start", { startedAt: NOW - DAY });
  expect(e.call("session.get", { sessionId: s.id })!.finishNeedsEndedAt).toBe(
    true,
  );
  expect(code(() => e.call("session.finish", { sessionId: s.id }))).toBe(
    "END_REQUIRED",
  );
  e.call("session.finish", {
    sessionId: s.id,
    input: { endedAt: NOW - DAY + HOUR },
  });
});

test("share cards carry values", () => {
  const e = boot();
  expect(e.call("share.card", { kind: "measures" }).lines[0]).toMatch(
    /^Body weight [\d.]+ (lb|kg) · /,
  );
  expect(e.call("share.card", { kind: "records" }).lines[0]).toMatch(
    / · [\d.]+ (lb|kg)$/,
  );
});
