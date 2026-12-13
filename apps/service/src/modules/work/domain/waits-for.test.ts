import { describe, expect, it } from "vitest";
import { WaitAdded, WaitRemoved } from "./wait-events.js";
import {
  addWait,
  dependencyCycleProblems,
  holds,
  NOT_A_WAIT_RECORD,
  removeWait,
  waitsOnShapingIntoInitiative,
  waitsOnShapingIntoTask,
} from "./waits-for.js";
import { AT, held, idea, initiative, refusalOf, wait } from "./waits-for.fixtures.js";
import { ANN_LEE } from "./work.fixtures.js";

const sync = initiative("sync", "Offline sync");
const auth = initiative("auth", "New auth");
const billing = initiative("billing", "Billing");

describe("addWait", () => {
  it("adds the wait, with its History line and event", () => {
    const added = addWait(held([sync, auth]), "sync", "auth", ANN_LEE, AT);

    expect(added.wait).toEqual({
      waiting: { kind: "initiative", id: "sync" },
      waitsFor: { kind: "initiative", id: "auth" },
      addedAt: AT,
      addedBy: ANN_LEE,
    });
    expect(added.change).toEqual({
      record: { kind: "initiative", id: "sync" },
      change: "added",
      name: "New auth",
      ideaTitle: undefined,
      at: AT,
      by: ANN_LEE,
    });
    expect(added.event).toBeInstanceOf(WaitAdded);
  });

  it("lets an Idea and an Initiative wait for each other's kind", () => {
    const raw = idea("raw", "Dark mode");

    expect(addWait(held([raw, sync]), "raw", "sync", ANN_LEE, AT).wait.waitsFor.kind).toBe(
      "initiative",
    );
    expect(addWait(held([raw, sync]), "sync", "raw", ANN_LEE, AT).wait.waitsFor.kind).toBe("idea");
  });

  it("refuses a cycle through several records, in the spec's words", () => {
    const state = held([sync, auth, billing], [wait(auth, billing), wait(billing, sync)]);

    expect(refusalOf(() => addWait(state, "sync", "auth", ANN_LEE, AT))).toEqual([
      "New auth already waits for Offline sync, so Offline sync can't wait for New auth.",
    ]);
  });

  it("refuses a cycle closed by a Task of one Initiative waiting for a Task of another", () => {
    const tasks = [
      { id: "a1", initiativeId: "sync", blockedBy: [], state: "ready" as const },
      { id: "b1", initiativeId: "auth", blockedBy: ["a1"], state: "backlog" as const },
    ];

    expect(
      refusalOf(() => addWait(held([sync, auth], [], tasks), "sync", "auth", ANN_LEE, AT)),
    ).toEqual([
      "New auth already waits for Offline sync, so Offline sync can't wait for New auth.",
    ]);
  });

  it("refuses a record waiting for itself", () => {
    expect(refusalOf(() => addWait(held([sync]), "sync", "sync", ANN_LEE, AT))).toEqual([
      "Offline sync can't wait for itself.",
    ]);
  });

  it("refuses an id that is neither an Idea nor an Initiative, on either side", () => {
    expect(refusalOf(() => addWait(held([sync]), "sync", "a-task", ANN_LEE, AT))).toEqual([
      NOT_A_WAIT_RECORD,
    ]);
    expect(refusalOf(() => addWait(held([sync]), "a-task", "sync", ANN_LEE, AT))).toEqual([
      NOT_A_WAIT_RECORD,
    ]);
  });

  it("refuses a Dropped record waited for", () => {
    const dropped = initiative("old", "Old sync", { state: "dropped" });

    expect(refusalOf(() => addWait(held([sync, dropped]), "sync", "old", ANN_LEE, AT))).toEqual([
      "Old sync is Dropped, so it holds nothing back.",
    ]);
  });

  it("refuses a wait already there", () => {
    const state = held([sync, auth], [wait(sync, auth)]);

    expect(refusalOf(() => addWait(state, "sync", "auth", ANN_LEE, AT))).toEqual([
      "Offline sync already waits for New auth.",
    ]);
  });

  it("records a wait naming an Idea shaped into an Initiative as one for that Initiative", () => {
    const shaped = idea("raw", "Auth idea", {
      state: "shaped",
      shapedInto: { kind: "initiative", id: "auth" },
    });

    const added = addWait(held([sync, auth, shaped]), "sync", "raw", ANN_LEE, AT);

    expect(added.wait.waitsFor).toEqual({ kind: "initiative", id: "auth" });
    expect(added.change.name).toBe("New auth");
  });
});

describe("removeWait", () => {
  it("removes the wait, with its History line and event", () => {
    const removed = removeWait(held([sync, auth], [wait(sync, auth)]), "sync", "auth", ANN_LEE, AT);

    expect(removed.wait).toEqual(wait(sync, auth));
    expect(removed.change).toMatchObject({ change: "removed", name: "New auth" });
    expect(removed.event).toBeInstanceOf(WaitRemoved);
  });

  it("refuses a wait that isn't there", () => {
    expect(refusalOf(() => removeWait(held([sync, auth]), "sync", "auth", ANN_LEE, AT))).toEqual([
      "Offline sync doesn't wait for New auth.",
    ]);
  });

  it("removes the wait for the Initiative an Idea named was shaped into", () => {
    const shaped = idea("raw", "Auth idea", {
      state: "shaped",
      shapedInto: { kind: "initiative", id: "auth" },
    });

    const removed = removeWait(
      held([sync, auth, shaped], [wait(sync, auth)]),
      "sync",
      "raw",
      ANN_LEE,
      AT,
    );

    expect(removed.wait).toEqual(wait(sync, auth));
    expect(removed.change.name).toBe("New auth");
  });
});

describe("holds", () => {
  it("holds for an Initiative until it is Done or Dropped", () => {
    expect(holds({ kind: "initiative", state: "shaping" })).toBe(true);
    expect(holds({ kind: "initiative", state: "active" })).toBe(true);
    expect(holds({ kind: "initiative", state: "done" })).toBe(false);
    expect(holds({ kind: "initiative", state: "dropped" })).toBe(false);
  });

  it("holds for a new Idea, never for a Dropped one", () => {
    expect(holds({ kind: "idea", state: "new" })).toBe(true);
    expect(holds({ kind: "idea", state: "dropped" })).toBe(false);
  });
});

describe("waitsOnShapingIntoInitiative", () => {
  it("moves the Idea's waits and the waits on it to the Initiative, with a History line each", () => {
    const raw = idea("raw", "Sync idea");
    const into = initiative("sync", "Offline sync", { state: "shaping" });
    const waits = [wait(raw, auth), wait(billing, raw)];

    const shaping = waitsOnShapingIntoInitiative(raw, into, waits, ANN_LEE, AT);

    expect(shaping.removed).toEqual(waits);
    expect(shaping.added).toEqual([{ ...wait(into, auth) }, { ...wait(billing, into) }]);
    expect(shaping.changes).toEqual([
      {
        record: { kind: "initiative", id: "sync" },
        change: "carried-over",
        name: "Sync idea",
        ideaTitle: "Sync idea",
        at: AT,
        by: ANN_LEE,
      },
      {
        record: { kind: "initiative", id: "billing" },
        change: "replaced",
        name: "Offline sync",
        ideaTitle: "Sync idea",
        at: AT,
        by: ANN_LEE,
      },
    ]);
  });

  it("writes no line for an Idea with no waits", () => {
    const shaping = waitsOnShapingIntoInitiative(idea("raw", "Sync idea"), sync, [], ANN_LEE, AT);

    expect(shaping).toEqual({ removed: [], added: [], changes: [] });
  });
});

describe("waitsOnShapingIntoTask", () => {
  it("removes the Idea's waits and the waits on it, with a line on the Idea and on each waiting record", () => {
    const raw = idea("raw", "Small fix");
    const waits = [wait(raw, auth), wait(billing, raw)];

    const shaping = waitsOnShapingIntoTask(
      raw,
      waits,
      held([raw, auth, billing]).records,
      ANN_LEE,
      AT,
    );

    expect(shaping.removed).toEqual(waits);
    expect(shaping.added).toEqual([]);
    expect(shaping.changes).toEqual([
      {
        record: { kind: "idea", id: "raw" },
        change: "removed-on-shaping",
        name: "New auth",
        ideaTitle: "Small fix",
        at: AT,
        by: ANN_LEE,
      },
      {
        record: { kind: "initiative", id: "billing" },
        change: "removed-on-shaping",
        name: "Small fix",
        ideaTitle: "Small fix",
        at: AT,
        by: ANN_LEE,
      },
    ]);
  });
});

describe("dependencyCycleProblems", () => {
  it("finds a Task dependency across Initiatives closing a cycle with a wait", () => {
    const tasks = [
      { id: "a1", initiativeId: "sync", blockedBy: [], state: "ready" as const },
      { id: "b1", initiativeId: "auth", blockedBy: ["a1"], state: "backlog" as const },
    ];

    expect(dependencyCycleProblems(held([sync, auth], [wait(sync, auth)], tasks))).toEqual([
      "Offline sync already waits for New auth, so a Task of New auth can't wait for a Task of Offline sync.",
    ]);
  });

  it("finds none without a cycle", () => {
    const tasks = [
      { id: "a1", initiativeId: "sync", blockedBy: [], state: "ready" as const },
      { id: "b1", initiativeId: "auth", blockedBy: ["a1"], state: "backlog" as const },
    ];

    expect(dependencyCycleProblems(held([sync, auth], [wait(auth, sync)], tasks))).toEqual([]);
  });

  it("finds none for Task dependencies alone running both ways between two Initiatives", () => {
    const tasks = [
      { id: "a1", initiativeId: "sync", blockedBy: [], state: "ready" as const },
      { id: "a2", initiativeId: "sync", blockedBy: ["b2"], state: "backlog" as const },
      { id: "b1", initiativeId: "auth", blockedBy: [], state: "ready" as const },
      { id: "b2", initiativeId: "auth", blockedBy: ["a1"], state: "backlog" as const },
    ];

    expect(dependencyCycleProblems(held([sync, auth], [], tasks))).toEqual([]);
    expect(
      dependencyCycleProblems(held([sync, auth, billing], [wait(billing, sync)], tasks)),
    ).toEqual([]);
  });

  it("finds a cycle through a wait to a third Initiative", () => {
    const tasks = [
      { id: "a1", initiativeId: "sync", blockedBy: ["b1"], state: "backlog" as const },
      { id: "b1", initiativeId: "auth", blockedBy: [], state: "ready" as const },
    ];

    expect(
      dependencyCycleProblems(
        held([sync, auth, billing], [wait(auth, billing), wait(billing, sync)], tasks),
      ),
    ).toEqual([
      "New auth already waits for Offline sync, so a Task of Offline sync can't wait for a Task of New auth.",
    ]);
  });
});
