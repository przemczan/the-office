import { describe, expect, it } from "vitest";
import type { RoadmapItem } from "./roadmap.js";
import { roadmapView } from "./roadmap-view.js";
import { idea, initiative, wait } from "./waits-for.fixtures.js";
import type { RecordWait, WaitRecord } from "./waits-for.js";
import { ANN_LEE } from "./work.fixtures.js";

function itemOf(record: WaitRecord, minute: number): RoadmapItem {
  return {
    roadmapId: "r1",
    record: { kind: record.kind, id: record.id },
    addedAt: new Date(Date.UTC(2026, 11, 1, 9, minute)),
    addedBy: ANN_LEE,
  };
}

function viewOf(
  items: readonly [WaitRecord, number][],
  waits: readonly RecordWait[],
  outside: readonly WaitRecord[] = [],
) {
  const records = new Map(
    [...items.map(([record]) => record), ...outside].map((record) => [record.id, record]),
  );
  return roadmapView(
    items.map(([record, minute]) => itemOf(record, minute)),
    waits,
    records,
  );
}

describe("roadmapView", () => {
  it("gives each item the first state that holds", () => {
    const done = initiative("done", "Done", { state: "done" });
    const dropped = idea("dropped", "Dropped", { state: "dropped" });
    const fresh = idea("fresh", "Fresh");
    const shaping = initiative("shaping", "Shaping", { state: "shaping" });
    const active = initiative("active", "Active");
    const waitingShaping = initiative("ws", "Waiting while shaping", { state: "shaping" });
    const waitingIdea = idea("wi", "Waiting Idea");
    const doneWaiting = initiative("dw", "Done though it waited", { state: "done" });

    const view = viewOf(
      [
        [done, 1],
        [dropped, 2],
        [fresh, 3],
        [shaping, 4],
        [active, 5],
        [waitingShaping, 6],
        [waitingIdea, 7],
        [doneWaiting, 8],
      ],
      [wait(waitingShaping, active), wait(waitingIdea, fresh), wait(doneWaiting, fresh)],
    );
    const states = Object.fromEntries(
      view.items.map(({ record, state, waitingWhile }) => [record.id, [state, waitingWhile]]),
    );

    expect(states).toEqual({
      done: ["done", undefined],
      dropped: ["dropped", undefined],
      fresh: ["ready-to-shape", undefined],
      shaping: ["shaping", undefined],
      active: ["active", undefined],
      ws: ["waiting", "shaping"],
      wi: ["waiting", undefined],
      dw: ["done", undefined],
    });
    expect(view.readyToShape).toBe(1);
    expect(view.waiting).toBe(2);
  });

  it("orders each item after those it waits for, through a record outside the Roadmap, ties by when added", () => {
    const first = initiative("first", "First");
    const second = initiative("second", "Second");
    const third = initiative("third", "Third");
    const outside = initiative("outside", "Outside");

    // first waits for outside, which waits for third: first comes after third, though added first.
    const view = viewOf(
      [
        [first, 1],
        [second, 2],
        [third, 3],
      ],
      [wait(first, outside), wait(outside, third)],
      [outside],
    );

    expect(view.items.map(({ record }) => record.id)).toEqual(["second", "third", "first"]);
    expect(view.items.find(({ record }) => record.id === "first")?.waitsFor).toEqual([
      { record: outside, standing: "holding", inThisRoadmap: false },
    ]);
  });

  it("keeps a Dropped item in its place, holding nothing back, and leaves it out of progress", () => {
    const gone = initiative("gone", "Gone", { state: "dropped" });
    const after = initiative("after", "After");
    const done = initiative("done", "Done", { state: "done" });

    const view = viewOf(
      [
        [after, 1],
        [gone, 2],
        [done, 3],
      ],
      [wait(after, gone)],
    );

    expect(view.items.map(({ record, state }) => [record.id, state])).toEqual([
      ["gone", "dropped"],
      ["after", "active"],
      ["done", "done"],
    ]);
    expect(view.items[1]?.waitsFor[0]).toMatchObject({ standing: "dropped", inThisRoadmap: true });
    expect(view.progress).toEqual({ done: 1, counted: 2 });
  });

  it("leaves out an item whose record isn't read", () => {
    const view = roadmapView([itemOf(idea("ghost", "Ghost"), 1)], [], new Map());

    expect(view.items).toEqual([]);
    expect(view.progress).toEqual({ done: 0, counted: 0 });
  });
});
