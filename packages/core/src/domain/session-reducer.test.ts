import { describe, expect, it } from "vitest";
import {
  type DraftState,
  ghostFor,
  ghostForSet,
  reducer,
} from "./session-reducer";

describe("session reducer", () => {
  it("adds and edits sets", () => {
    let s = reducer({ sets: [] }, { type: "addSet" });
    s = reducer(s, {
      type: "editSet",
      index: 0,
      patch: { weightKg: 100, reps: 8 },
    });
    expect(s.sets[0]).toEqual({ weightKg: 100, reps: 8 });
  });
  it("removes a set", () => {
    let s: DraftState = {
      sets: [
        { weightKg: 100, reps: 8 },
        { weightKg: 100, reps: 7 },
      ],
    };
    s = reducer(s, { type: "removeSet", index: 0 });
    expect(s.sets).toEqual([{ weightKg: 100, reps: 7 }]);
  });
  it("ghostFor returns the prior session's value at that index", () => {
    const prev = [
      { weightKg: 85, reps: 9 },
      { weightKg: 85, reps: 8 },
    ];
    expect(ghostFor(prev, 1)).toEqual({ weightKg: 85, reps: 8 });
    expect(ghostFor(prev, 5)).toEqual({ weightKg: 85, reps: 8 }); // clamps to last
    expect(ghostFor([], 0)).toEqual({ weightKg: null, reps: null });
  });
});

describe("ghostForSet", () => {
  const w = (weightKg: number, setType = "normal") => ({
    weightKg,
    reps: 5,
    setType,
  });
  const prev = [w(65, "warmup"), w(122), w(120)];

  it("matches the first working set to last time's first working set", () => {
    expect(ghostForSet(prev, [], "normal")).toEqual(w(122));
  });
  it("skips today's own warm-ups when counting", () => {
    expect(ghostForSet(prev, ["warmup", "normal"], "normal")).toEqual(w(120));
    expect(ghostForSet(prev, [], "warmup")).toEqual(w(65, "warmup"));
  });
  it("keeps the last of its kind past the end, and is empty with none", () => {
    expect(ghostForSet(prev, ["normal", "normal", "normal"], "normal")).toEqual(
      w(120),
    );
    expect(ghostForSet([w(100)], [], "warmup")).toEqual({
      weightKg: null,
      reps: null,
    });
  });
  it("treats rows with no type (older servers) as working sets", () => {
    expect(ghostForSet([{ setType: undefined }], [], "normal")).toEqual({
      setType: undefined,
    });
  });
});
