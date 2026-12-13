import { describe, expect, it } from "vitest";
import type { RoadmapItemWait } from "@the-office/contracts";
import { anIdea, anInitiative, anItem, aRoadmapSummary, rid } from "./roadmap.fixtures.ts";
import {
  addButtonWords,
  addedAllToast,
  draftProblem,
  notAddedTitle,
  nothingToAddWords,
  firstProjectsFor,
  itemStateWords,
  itemTasksWords,
  projectsChosenFirst,
  roadmapCandidates,
  roadmapCountsWords,
  roadmapProgressWords,
  roadmapsToAddTo,
  roadmapWaitGraph,
  waitMarkWords,
} from "./roadmap-words.ts";

describe("a Roadmap's progress", () => {
  it("reads <done> of <counted> done, All done once nothing is left, No item yet with none", () => {
    expect(roadmapProgressWords({ done: 4, counted: 12 }, 13)).toBe("4 of 12 done");
    expect(roadmapProgressWords({ done: 3, counted: 3 }, 4)).toBe("All done");
    // Every item Dropped: nothing counted, all done.
    expect(roadmapProgressWords({ done: 0, counted: 0 }, 2)).toBe("All done");
    expect(roadmapProgressWords({ done: 0, counted: 0 }, 0)).toBe("No item yet");
  });

  it("counts ready to shape and waiting, each only while above 0", () => {
    expect(roadmapCountsWords({ readyToShape: 2, waiting: 3 })).toBe(
      "2 ready to shape · 3 waiting",
    );
    expect(roadmapCountsWords({ readyToShape: 0, waiting: 1 })).toBe("1 waiting");
    expect(roadmapCountsWords({ readyToShape: 1, waiting: 0 })).toBe("1 ready to shape");
    expect(roadmapCountsWords({ readyToShape: 0, waiting: 0 })).toBeUndefined();
  });
});

describe("an item's row", () => {
  it("names a Waiting Initiative's own state after Waiting", () => {
    expect(itemStateWords({ state: "waiting", waitingWhile: "shaping" })).toBe("Waiting · Shaping");
    expect(itemStateWords({ state: "waiting", waitingWhile: "active" })).toBe("Waiting · Active");
    expect(itemStateWords({ state: "waiting", waitingWhile: null })).toBe("Waiting");
    expect(itemStateWords({ state: "ready-to-shape", waitingWhile: null })).toBe("Ready to shape");
  });

  it("counts an active Initiative's Tasks done", () => {
    const tasks = { done: 2, counted: 5 };
    expect(itemTasksWords({ state: "active", waitingWhile: null, tasks })).toBe(
      "2 of 5 Tasks done",
    );
    expect(itemTasksWords({ state: "waiting", waitingWhile: "active", tasks })).toBe(
      "2 of 5 Tasks done",
    );
    expect(itemTasksWords({ state: "shaping", waitingWhile: null, tasks })).toBeUndefined();
    expect(itemTasksWords({ state: "active", waitingWhile: null, tasks: null })).toBeUndefined();
  });

  it("marks a wait done, dropped or outside this Roadmap", () => {
    expect(waitMarkWords({ standing: "holding", inThisRoadmap: true })).toBe("");
    expect(waitMarkWords({ standing: "done", inThisRoadmap: true })).toBe("(done)");
    expect(waitMarkWords({ standing: "dropped", inThisRoadmap: true })).toBe("(dropped)");
    expect(waitMarkWords({ standing: "holding", inThisRoadmap: false })).toBe(
      "(outside this Roadmap)",
    );
  });
});

describe("a Roadmap's draft", () => {
  const ready = { name: "NotHomeAlone v1", goal: "A family can use it daily", projectIds: ["b"] };

  it("needs a name, a one-line goal and a Project, within the limits", () => {
    expect(draftProblem(ready)).toBeUndefined();
    expect(draftProblem({ ...ready, name: "  " })).toBe("Give the Roadmap a name.");
    expect(draftProblem({ ...ready, name: "n".repeat(81) })).toContain("at most 80");
    expect(draftProblem({ ...ready, goal: "" })).toBe("Give the Roadmap a goal.");
    expect(draftProblem({ ...ready, goal: "g".repeat(161) })).toContain("at most 160");
    expect(draftProblem({ ...ready, goal: "one\ntwo" })).toBe("A goal is one line.");
    expect(draftProblem({ ...ready, projectIds: [] })).toBe("Choose a Project.");
  });

  it("starts with the Projects the filter shows, or the only Project", () => {
    expect(firstProjectsFor(["b", "gone"], ["a", "b", "c"])).toEqual(["b"]);
    expect(firstProjectsFor("all", ["a", "b"])).toEqual([]);
    expect(firstProjectsFor("all", ["a"])).toEqual(["a"]);
  });

  it("offers the Projects chosen first", () => {
    const projects = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(projectsChosenFirst(projects, ["c"]).map(({ id }) => id)).toEqual(["c", "a", "b"]);
  });
});

describe("what can join a Roadmap", () => {
  it("offers new Ideas and Initiatives not Dropped in no Roadmap, Initiatives first", () => {
    const candidates = roadmapCandidates(
      [
        anIdea(1, { title: "Zebra" }),
        anIdea(2, { title: "Shaped", state: "shaped" }),
        anIdea(3, { title: "Held" }),
        anIdea(4, { title: "Apple", projectId: "billing" }),
      ],
      [
        anInitiative(5, { name: "Done", state: "done" }),
        anInitiative(6, { name: "Dropped", state: "dropped" }),
      ],
      [aRoadmapSummary(9, { items: [{ kind: "idea", id: rid(3) }] })],
      ["billing"],
    );

    expect(candidates.map(({ name }) => name)).toEqual(["Done", "Apple", "Zebra"]);
    expect(candidates[1]?.projectIds).toEqual(["billing"]);
  });

  it("offers only Office-wide records and those in at least one of the Roadmap's Projects", () => {
    const candidates = roadmapCandidates(
      [
        anIdea(1, { title: "Office-wide" }),
        anIdea(2, { title: "Billing idea", projectId: "billing" }),
        anIdea(3, { title: "Website idea", projectId: "website" }),
      ],
      [
        anInitiative(4, { name: "Spanning", projectIds: ["website", "mobile"] }),
        anInitiative(5, { name: "Elsewhere", projectIds: ["website"] }),
      ],
      [],
      ["billing", "mobile"],
    );

    expect(candidates.map(({ name }) => name)).toEqual(["Spanning", "Billing idea", "Office-wide"]);
  });
});

describe("Add an item's words", () => {
  it("toasts one item by name and several by count", () => {
    expect(addedAllToast(["Offline mode"], "v1")).toBe("Offline mode is in the Roadmap v1.");
    expect(addedAllToast(["A", "B", "C"], "v1")).toBe("3 items are in the Roadmap v1.");
  });

  it("names the button and the refusal by how many", () => {
    expect(addButtonWords(0)).toBe("Add");
    expect(addButtonWords(1)).toBe("Add");
    expect(addButtonWords(2)).toBe("Add 2");
    expect(notAddedTitle(1)).toBe("The item can't be added");
    expect(notAddedTitle(2)).toBe("2 items can't be added");
  });

  it("says nothing is left to add from the Roadmap's Projects", () => {
    expect(nothingToAddWords("v1")).toBe(
      "Nothing to add: every new Idea and Initiative of v1's Projects is in a Roadmap. Capture an Idea first.",
    );
  });
});

describe("adding from a record's own page", () => {
  it("adds from an Idea or an Initiative only to a Roadmap not archived", () => {
    const open = aRoadmapSummary(1);
    expect(
      roadmapsToAddTo([open, aRoadmapSummary(2, { archivedAt: "2026-11-12T09:00:00.000Z" })]),
    ).toEqual([open]);
  });
});

const on = (
  n: number,
  standing: RoadmapItemWait["standing"] = "holding",
  inThisRoadmap = true,
): RoadmapItemWait => ({
  kind: "initiative",
  id: rid(n),
  name: `Item ${n}`,
  standing,
  inThisRoadmap,
});
const columnsOf = (graph: ReturnType<typeof roadmapWaitGraph>): string[][] =>
  graph.columns.map((column) => column.map(({ id }) => id));

describe("the Roadmap's Diagram", () => {
  it("lays a chain out a column per wait depth, an arrow from each item to the one waiting for it", () => {
    const graph = roadmapWaitGraph({
      items: [
        anItem(1, { state: "active" }),
        anItem(2, { state: "waiting", waitsFor: [on(1)] }),
        anItem(3, { state: "waiting", waitsFor: [on(2)] }),
      ],
    });

    expect(columnsOf(graph)).toEqual([[rid(1)], [rid(2)], [rid(3)]]);
    expect(graph.waits).toEqual([
      { from: rid(1), to: rid(2), done: false },
      { from: rid(2), to: rid(3), done: false },
    ]);
  });

  it("puts a diamond's two middle items in one column, in the Roadmap's order", () => {
    const graph = roadmapWaitGraph({
      items: [
        anItem(1, { state: "active" }),
        anItem(3, { state: "waiting", waitsFor: [on(1)] }),
        anItem(2, { state: "waiting", waitsFor: [on(1)] }),
        anItem(4, { state: "waiting", waitsFor: [on(2), on(3)] }),
      ],
    });

    expect(columnsOf(graph)).toEqual([[rid(1)], [rid(3), rid(2)], [rid(4)]]);
  });

  it("draws a record from outside once, before the items, marked outside, and a wait on a Done one done", () => {
    const outside = on(9, "done", false);
    const graph = roadmapWaitGraph({
      items: [
        anItem(1, { state: "ready-to-shape" }),
        anItem(2, { state: "waiting", waitsFor: [outside, on(1)] }),
        anItem(3, { state: "waiting", waitsFor: [outside] }),
      ],
    });

    expect(columnsOf(graph)).toEqual([
      [rid(9), rid(1)],
      [rid(2), rid(3)],
    ]);
    expect(graph.columns[0]?.[0]).toEqual({
      id: rid(9),
      item: { outside: true, record: outside },
      outside: true,
    });
    expect(graph.waits.filter(({ from }) => from === rid(9))).toEqual([
      { from: rid(9), to: rid(2), done: true },
      { from: rid(9), to: rid(3), done: true },
    ]);
  });

  it("keeps a Dropped item in its place, a wait on it an ordinary one", () => {
    const graph = roadmapWaitGraph({
      items: [
        anItem(1, { state: "dropped" }),
        anItem(2, { state: "ready-to-shape", waitsFor: [on(1, "dropped")] }),
      ],
    });

    expect(columnsOf(graph)).toEqual([[rid(1)], [rid(2)]]);
    expect(graph.waits).toEqual([{ from: rid(1), to: rid(2), done: false }]);
  });

  it("still ends on a cycle", () => {
    const graph = roadmapWaitGraph({
      items: [
        anItem(1, { state: "waiting", waitsFor: [on(2)] }),
        anItem(2, { state: "waiting", waitsFor: [on(1)] }),
      ],
    });

    expect(graph.columns.flat()).toHaveLength(2);
  });
});
