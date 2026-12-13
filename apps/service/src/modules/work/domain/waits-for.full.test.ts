import { describe, expect, it } from "vitest";
import { addWait, removeWait } from "./waits-for.js";
import { AT, held, idea, initiative, refusalOf, wait } from "./waits-for.fixtures.js";
import { ANN_LEE } from "./work.fixtures.js";

const sync = initiative("sync", "Offline sync");
const auth = initiative("auth", "New auth");

describe("addWait, its other refusals", () => {
  it("refuses an archived record waited for", () => {
    const archived = initiative("old", "Old sync", { state: "done", archived: true });

    expect(refusalOf(() => addWait(held([sync, archived]), "sync", "old", ANN_LEE, AT))).toEqual([
      "Old sync is archived, so nothing waits for it.",
    ]);
  });

  it("refuses an Idea shaped into a Task", () => {
    const shaped = idea("raw", "Small fix", {
      state: "shaped",
      shapedInto: { kind: "task", id: "t1" },
    });

    expect(refusalOf(() => addWait(held([sync, shaped]), "sync", "raw", ANN_LEE, AT))).toEqual([
      "Small fix was shaped into a Task, so nothing waits for it.",
    ]);
  });

  it.each([
    [
      idea("w", "Shaped idea", { state: "shaped" }),
      "Shaped idea is shaped, so its waits can't change.",
    ],
    [
      idea("w", "Dropped idea", { state: "dropped" }),
      "Dropped idea is Dropped, so its waits can't change.",
    ],
    [
      initiative("w", "Done one", { state: "done" }),
      "Done one is Done, so its waits can't change.",
    ],
    [
      initiative("w", "Dropped one", { state: "dropped" }),
      "Dropped one is Dropped, so its waits can't change.",
    ],
    [
      initiative("w", "Archived one", { state: "done", archived: true }),
      "Archived one is archived, so its waits can't change.",
    ],
  ])("refuses a waiting record that takes no wait: %o", (waiting, reason) => {
    expect(refusalOf(() => addWait(held([waiting, auth]), "w", "auth", ANN_LEE, AT))).toEqual([
      reason,
    ]);
    expect(
      refusalOf(() =>
        removeWait(held([waiting, auth], [wait(waiting, auth)]), "w", "auth", ANN_LEE, AT),
      ),
    ).toEqual([reason]);
  });

  it("lets a record wait for a Done Initiative or a shaping one", () => {
    const done = initiative("done", "Shipped", { state: "done" });
    const shaping = initiative("shaping", "Drafted", { state: "shaping" });

    expect(addWait(held([sync, done]), "sync", "done", ANN_LEE, AT).wait.waitsFor.id).toBe("done");
    expect(addWait(held([sync, shaping]), "sync", "shaping", ANN_LEE, AT).wait.waitsFor.id).toBe(
      "shaping",
    );
  });

  it("keeps a wait already held through another record, as written", () => {
    const billing = initiative("billing", "Billing");
    const state = held([sync, auth, billing], [wait(sync, auth), wait(auth, billing)]);

    expect(addWait(state, "sync", "billing", ANN_LEE, AT).wait.waitsFor.id).toBe("billing");
  });

  it("counts no cycle through a Task dependency on a Done Task", () => {
    const tasks = [
      { id: "a1", initiativeId: "sync", blockedBy: [], state: "done" as const },
      { id: "b1", initiativeId: "auth", blockedBy: ["a1"], state: "backlog" as const },
    ];

    expect(
      addWait(held([sync, auth], [], tasks), "sync", "auth", ANN_LEE, AT).wait.waitsFor.id,
    ).toBe("auth");
  });

  it("counts a cycle through a Dropped Task's dependency, as Reopen brings it back", () => {
    const tasks = [
      { id: "a1", initiativeId: "sync", blockedBy: [], state: "dropped" as const },
      { id: "b1", initiativeId: "auth", blockedBy: ["a1"], state: "backlog" as const },
    ];

    expect(
      refusalOf(() => addWait(held([sync, auth], [], tasks), "sync", "auth", ANN_LEE, AT)),
    ).toEqual([
      "New auth already waits for Offline sync, so Offline sync can't wait for New auth.",
    ]);
  });

  it("counts no cycle through a dependency inside one Initiative", () => {
    const tasks = [
      { id: "a1", initiativeId: "auth", blockedBy: [], state: "ready" as const },
      { id: "a2", initiativeId: "auth", blockedBy: ["a1"], state: "backlog" as const },
    ];

    expect(
      addWait(held([sync, auth], [], tasks), "sync", "auth", ANN_LEE, AT).wait.waitsFor.id,
    ).toBe("auth");
  });
});
