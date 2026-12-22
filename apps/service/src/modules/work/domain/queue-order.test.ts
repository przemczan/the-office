import { describe, expect, it } from "vitest";
import {
  blockersFirst,
  moveInOrder,
  moveToTopOfOrder,
  moveUpInOrder,
  type QueuedBlockers,
  type QueueOrder,
  type QueueMove,
} from "./queue-order.js";
import { TaskRefused } from "./task-refused.js";

/** Each letter a queued Task: "abc" is a, then b, then c. */
const order = (letters: string): QueueOrder => [...letters];
const words = ({ order: moved }: QueueMove): string => moved.join("");

/** `{ t: "b" }`: t waits for b. */
function waits(blockers: Record<string, string>): QueuedBlockers {
  return new Map(Object.entries(blockers).map(([taskId, its]) => [taskId, [...its]]));
}

describe("blockersFirst", () => {
  it("leaves a valid order, and a blocker that isn't queued, as they are", () => {
    expect(blockersFirst(order("abc"), waits({ c: "a", b: "z" })).join("")).toBe("abc");
  });

  it("puts a chain of blockers just above the Task waiting for them", () => {
    expect(blockersFirst(order("xtyba"), waits({ t: "b", b: "a" })).join("")).toBe("xabty");
  });

  it("ends on a cycle, keeping every Task once", () => {
    expect(
      blockersFirst(order("abc"), waits({ a: "b", b: "a" }))
        .toSorted()
        .join(""),
    ).toBe("abc");
  });
});

const moving = (taskIds: readonly string[], before: string) => () =>
  moveInOrder(order("abc"), waits({}), taskIds, { before });

describe("moveInOrder", () => {
  it("moves a Task up and down, before and after another", () => {
    const none = waits({});
    expect(words(moveInOrder(order("abcd"), none, ["d"], { before: "b" }))).toBe("adbc");
    expect(words(moveInOrder(order("abcd"), none, ["a"], { after: "c" }))).toBe("bcad");
    expect(moveInOrder(order("abcd"), none, ["d"], { before: "b" }).movedAlong).toEqual([]);
  });

  it("brings the blockers it would leave below, through a chain, on the way up", () => {
    const move = moveInOrder(order("xabyt"), waits({ t: "b", b: "a" }), ["t"], { before: "x" });

    expect(words(move)).toBe("abtxy");
    expect(move.movedAlong).toEqual([
      { taskId: "a", as: "blocker" },
      { taskId: "b", as: "blocker" },
    ]);
  });

  it("leaves a blocker that is above the target already", () => {
    const move = moveInOrder(order("bxyt"), waits({ t: "b" }), ["t"], { before: "x" });

    expect(words(move)).toBe("btxy");
    expect(move.movedAlong).toEqual([]);
  });

  it("brings the waiting Tasks it would leave above, through a chain, on the way down", () => {
    const move = moveInOrder(order("abtxy"), waits({ t: "b", b: "a" }), ["a"], { after: "x" });

    expect(words(move)).toBe("xabty");
    expect(move.movedAlong).toEqual([
      { taskId: "b", as: "waiting" },
      { taskId: "t", as: "waiting" },
    ]);
  });

  it("moves a block with another Task between its cards, leaving that one", () => {
    const move = moveInOrder(order("xahby"), waits({}), ["b", "a"], { before: "x" });

    expect(words(move)).toBe("abxhy");
  });

  it("moves a block's Task between two that depend on each other with it", () => {
    const move = moveInOrder(order("xahby"), waits({ h: "a", b: "h" }), ["a", "b"], {
      before: "x",
    });

    expect(words(move)).toBe("ahbxy");
    expect(move.movedAlong).toEqual([{ taskId: "h", as: "blocker" }]);
  });

  it("changes nothing for a drop just above its own blocker, or just below its waiting Task", () => {
    const blockers = waits({ t: "b" });
    const up = moveInOrder(order("abt"), blockers, ["t"], { before: "b" });
    const down = moveInOrder(order("abt"), blockers, ["b"], { after: "t" });

    expect([words(up), words(down)]).toEqual(["abt", "abt"]);
    expect([up.movedAlong, up.stayedWith]).toEqual([[], [{ taskId: "b", as: "blocker" }]]);
    expect([down.movedAlong, down.stayedWith]).toEqual([[], [{ taskId: "t", as: "waiting" }]]);
  });

  it("stops below a blocker that keeps its place, saying it stayed", () => {
    const move = moveInOrder(order("abxt"), waits({ t: "b" }), ["t"], { before: "b" });

    expect(words(move)).toBe("abtx");
    expect([move.movedAlong, move.stayedWith]).toEqual([[], [{ taskId: "b", as: "blocker" }]]);
  });

  it("puts blockers first before it moves, in an order saved before the rule", () => {
    expect(words(moveInOrder(order("tbxy"), waits({ t: "b" }), ["y"], { before: "x" }))).toBe(
      "btyx",
    );
  });

  it("refuses a Task or a target that isn't queued, and a target among those moved", () => {
    expect(moving(["a", "z"], "b")).toThrow(new TaskRefused(["The Task isn't in the queue."]));
    expect(moving(["a"], "z")).toThrow(
      new TaskRefused(["The Task to move next to isn't in the queue."]),
    );
    expect(moving(["a", "b"], "b")).toThrow(new TaskRefused(["A Task can't move next to itself."]));
  });
});

describe("moveUpInOrder", () => {
  it("goes past the Task ahead", () => {
    expect(words(moveUpInOrder(order("abc"), waits({}), "c"))).toBe("acb");
  });

  it("goes past the nearest Task ahead that isn't its blocker, which comes along", () => {
    const move = moveUpInOrder(order("xybt"), waits({ t: "b" }), "t");

    expect(words(move)).toBe("xbty");
    expect(move.movedAlong).toEqual([{ taskId: "b", as: "blocker" }]);
  });

  it("refuses the first, one with only its blockers ahead, and one not queued", () => {
    const blockers = waits({ t: "b", b: "a" });
    expect(() => moveUpInOrder(order("abt"), blockers, "a")).toThrow(
      new TaskRefused(["The Task is already first in the queue."]),
    );
    expect(() => moveUpInOrder(order("abt"), blockers, "t")).toThrow(
      new TaskRefused(["Only its blockers are ahead of it in the queue."]),
    );
    expect(() => moveUpInOrder(order("abt"), blockers, "z")).toThrow(
      new TaskRefused(["The Task isn't in the queue."]),
    );
  });
});

describe("moveToTopOfOrder", () => {
  it("goes to the top, below only its own blockers there", () => {
    expect(words(moveToTopOfOrder(order("abc"), waits({}), "c"))).toBe("cab");
    expect(words(moveToTopOfOrder(order("bxyt"), waits({ t: "b" }), "t"))).toBe("btxy");
  });

  it("brings a blocker from lower down with it", () => {
    const move = moveToTopOfOrder(order("xybt"), waits({ t: "b" }), "t");

    expect(words(move)).toBe("btxy");
    expect(move.movedAlong).toEqual([{ taskId: "b", as: "blocker" }]);
  });

  it("refuses when only its blockers are ahead", () => {
    expect(() => moveToTopOfOrder(order("abt"), waits({ t: "ab" }), "t")).toThrow(
      new TaskRefused(["Only its blockers are ahead of it in the queue."]),
    );
  });
});
