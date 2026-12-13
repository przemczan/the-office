import { describe, expect, it } from "vitest";
import { anIdea, anInitiative, aRoadmapSummary, rid } from "./roadmap.fixtures.ts";
import {
  draftProblem,
  firstProjectsFor,
  itemStateWords,
  itemTasksWords,
  projectsChosenFirst,
  roadmapCandidates,
  roadmapCountsWords,
  roadmapProgressWords,
  roadmapsToAddTo,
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
    );

    expect(candidates.map(({ name }) => name)).toEqual(["Done", "Apple", "Zebra"]);
    expect(candidates[1]?.projectIds).toEqual(["billing"]);
  });

  it("adds from an Idea or an Initiative only to a Roadmap not archived", () => {
    const open = aRoadmapSummary(1);
    expect(
      roadmapsToAddTo([open, aRoadmapSummary(2, { archivedAt: "2026-11-12T09:00:00.000Z" })]),
    ).toEqual([open]);
  });
});
