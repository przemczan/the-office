import { describe, expect, it } from "vitest";
import { RoadmapRefused, type HeldRoadmap, type Roadmap, type RoadmapItem } from "./roadmap.js";
import {
  addToRoadmap,
  archiveRoadmap,
  changeRoadmap,
  createRoadmap,
  NOT_A_ROADMAP_ITEM,
  restoreRoadmap,
  roadmapOnShaping,
  takeOutOfRoadmap,
} from "./roadmap-changes.js";
import { RoadmapChanged } from "./roadmap-events.js";
import { AT, idea, initiative } from "./waits-for.fixtures.js";
import { ANN_LEE, BEN_ITO } from "./work.fixtures.js";

const LATER = new Date("2026-12-02T09:00:00.000Z");
const KNOWN = new Set(["app", "web"]);

function refusalOf(act: () => unknown): readonly string[] {
  try {
    act();
  } catch (error) {
    if (error instanceof RoadmapRefused) return error.reasons;
    throw error;
  }
  throw new Error("Not refused");
}

function aRoadmap(fields: Partial<Roadmap> = {}): Roadmap {
  return {
    ...createRoadmap(
      "r1",
      { name: "NotHomeAlone v1", goal: "A family can use it daily", projectIds: ["app"] },
      KNOWN,
      ANN_LEE,
      AT,
    ).roadmap,
    ...fields,
  };
}

function heldOf(roadmap: Roadmap, items: readonly RoadmapItem[] = []): HeldRoadmap {
  return { roadmap, items };
}

const archived = aRoadmap({ archivedAt: AT, archivedBy: ANN_LEE });
const ARCHIVED_REFUSAL = "The Roadmap NotHomeAlone v1 is archived: restore it first.";

describe("createRoadmap", () => {
  it("makes the Roadmap with its fields trimmed, who made it and its event", () => {
    const { roadmap, event } = createRoadmap(
      "r1",
      { name: " v1 ", goal: " Daily use ", projectIds: ["app", "app", "web"] },
      KNOWN,
      ANN_LEE,
      AT,
    );

    expect(roadmap).toMatchObject({
      id: "r1",
      name: "v1",
      goal: "Daily use",
      projectIds: ["app", "web"],
      createdAt: AT,
      createdBy: ANN_LEE,
      archivedAt: undefined,
    });
    expect(event).toBeInstanceOf(RoadmapChanged);
    expect(event.roadmapId).toBe("r1");
  });

  it("refuses with every reason: no name, a goal too long or of two lines, no Project, an unknown one", () => {
    expect(
      refusalOf(() =>
        createRoadmap("r1", { name: " ", goal: "a\nb", projectIds: [] }, KNOWN, ANN_LEE, AT),
      ),
    ).toEqual([
      "A Roadmap needs a name.",
      "A Roadmap's goal is one line of at most 160 characters.",
      "A Roadmap covers at least one Project.",
    ]);
    expect(
      refusalOf(() =>
        createRoadmap(
          "r1",
          { name: "n".repeat(81), goal: "g".repeat(161), projectIds: ["nope"] },
          KNOWN,
          ANN_LEE,
          AT,
        ),
      ),
    ).toEqual([
      "A Roadmap's name is at most 80 characters.",
      "A Roadmap's goal is one line of at most 160 characters.",
      'There is no Project "nope".',
    ]);
  });

  it("takes a name and goal at their limits", () => {
    const { roadmap } = createRoadmap(
      "r1",
      { name: "n".repeat(80), goal: "g".repeat(160), projectIds: ["app"] },
      KNOWN,
      ANN_LEE,
      AT,
    );

    expect(roadmap.name).toHaveLength(80);
  });
});

describe("changeRoadmap", () => {
  it("changes only the fields given, and nothing when they are the same", () => {
    const roadmap = aRoadmap();

    expect(changeRoadmap(roadmap, { goal: "Weekly use" }, KNOWN, LATER)?.roadmap).toMatchObject({
      name: "NotHomeAlone v1",
      goal: "Weekly use",
      projectIds: ["app"],
    });
    expect(changeRoadmap(roadmap, { name: "NotHomeAlone v1" }, KNOWN, LATER)).toBeUndefined();
  });

  it("keeps a Project The Office no longer has, refusing only a newly chosen unknown one", () => {
    const roadmap = aRoadmap({ projectIds: ["gone"] });

    expect(changeRoadmap(roadmap, { name: "v2" }, KNOWN, LATER)?.roadmap.projectIds).toEqual([
      "gone",
    ]);
    expect(
      refusalOf(() => changeRoadmap(roadmap, { projectIds: ["other"] }, KNOWN, LATER)),
    ).toEqual(['There is no Project "other".']);
  });

  it("refuses while the Roadmap is archived", () => {
    expect(refusalOf(() => changeRoadmap(archived, { name: "v2" }, KNOWN, LATER))).toEqual([
      ARCHIVED_REFUSAL,
    ]);
  });
});

describe("archiveRoadmap and restoreRoadmap", () => {
  it("archives with who and when, and restores it, each once", () => {
    const done = archiveRoadmap(aRoadmap(), BEN_ITO, LATER);

    expect(done?.roadmap).toMatchObject({ archivedAt: LATER, archivedBy: BEN_ITO });
    expect(archiveRoadmap(archived, BEN_ITO, LATER)).toBeUndefined();
    expect(restoreRoadmap(archived, BEN_ITO, LATER)?.roadmap).toMatchObject({
      archivedAt: undefined,
      archivedBy: undefined,
      restoredAt: LATER,
      restoredBy: BEN_ITO,
    });
    expect(restoreRoadmap(aRoadmap(), BEN_ITO, LATER)).toBeUndefined();
  });
});

describe("addToRoadmap", () => {
  const raw = idea("i1", "Dark mode");
  const sync = initiative("n1", "Offline sync");

  it("adds a new Idea and an Initiative not Dropped, with the History line", () => {
    const added = addToRoadmap(heldOf(aRoadmap()), raw, undefined, undefined, BEN_ITO, LATER);

    expect(added.item).toEqual({
      roadmapId: "r1",
      record: { kind: "idea", id: "i1" },
      addedAt: LATER,
      addedBy: BEN_ITO,
    });
    expect(added.change).toEqual({
      record: { kind: "idea", id: "i1" },
      change: "added",
      roadmapId: "r1",
      roadmapName: "NotHomeAlone v1",
      at: LATER,
      by: BEN_ITO,
    });
    expect(
      addToRoadmap(
        heldOf(aRoadmap()),
        initiative("n2", "Done one", { state: "done" }),
        undefined,
        undefined,
        BEN_ITO,
        LATER,
      ).item.record,
    ).toEqual({ kind: "initiative", id: "n2" });
  });

  it("refuses one held by a Roadmap, in the spec's words", () => {
    const other = aRoadmap({ id: "r2", name: "Platform" });

    expect(
      refusalOf(() => addToRoadmap(heldOf(aRoadmap()), sync, other, undefined, BEN_ITO, LATER)),
    ).toEqual(["Offline sync is in the Roadmap Platform: take it out there first."]);
  });

  it("refuses a Dropped one, an Idea shaped into a Task, and one shaped into an Initiative naming it", () => {
    const roadmap = heldOf(aRoadmap());

    expect(
      refusalOf(() =>
        addToRoadmap(
          roadmap,
          initiative("n3", "Gone", { state: "dropped" }),
          undefined,
          undefined,
          BEN_ITO,
          LATER,
        ),
      ),
    ).toEqual(["Gone is Dropped, so it can't be added to a Roadmap."]);
    expect(
      refusalOf(() =>
        addToRoadmap(
          roadmap,
          idea("i2", "Fix", { state: "shaped", shapedInto: { kind: "task", id: "t1" } }),
          undefined,
          undefined,
          BEN_ITO,
          LATER,
        ),
      ),
    ).toEqual(["Fix is shaped into a Task, and a Task is never an item of a Roadmap."]);
    expect(
      refusalOf(() =>
        addToRoadmap(
          roadmap,
          idea("i3", "Sync", { state: "shaped", shapedInto: { kind: "initiative", id: "n1" } }),
          undefined,
          sync,
          BEN_ITO,
          LATER,
        ),
      ),
    ).toEqual(["Sync is shaped into an Initiative. Add its Initiative Offline sync."]);
  });

  it("refuses a record neither an Idea nor an Initiative, and any while archived", () => {
    expect(
      refusalOf(() =>
        addToRoadmap(heldOf(aRoadmap()), undefined, undefined, undefined, BEN_ITO, LATER),
      ),
    ).toEqual([NOT_A_ROADMAP_ITEM]);
    expect(
      refusalOf(() => addToRoadmap(heldOf(archived), raw, undefined, undefined, BEN_ITO, LATER)),
    ).toEqual([ARCHIVED_REFUSAL]);
  });
});

describe("takeOutOfRoadmap", () => {
  const item: RoadmapItem = {
    roadmapId: "r1",
    record: { kind: "idea", id: "i1" },
    addedAt: AT,
    addedBy: ANN_LEE,
  };
  const raw = idea("i1", "Dark mode");

  it("takes the item out with its History line", () => {
    const out = takeOutOfRoadmap(heldOf(aRoadmap(), [item]), raw, BEN_ITO, LATER);

    expect(out.item).toBe(item);
    expect(out.change).toMatchObject({ change: "taken-out", roadmapName: "NotHomeAlone v1" });
  });

  it("refuses one the Roadmap doesn't hold, and any while archived", () => {
    expect(refusalOf(() => takeOutOfRoadmap(heldOf(aRoadmap()), raw, BEN_ITO, LATER))).toEqual([
      "Dark mode isn't in the Roadmap NotHomeAlone v1.",
    ]);
    expect(
      refusalOf(() => takeOutOfRoadmap(heldOf(archived, [item]), raw, BEN_ITO, LATER)),
    ).toEqual([ARCHIVED_REFUSAL]);
  });
});

describe("roadmapOnShaping", () => {
  const item: RoadmapItem = {
    roadmapId: "r1",
    record: { kind: "idea", id: "i1" },
    addedAt: AT,
    addedBy: ANN_LEE,
  };

  it("puts the Initiative in the Idea's place, keeping when it was added, even while archived", () => {
    const shaping = roadmapOnShaping(
      archived,
      item,
      { id: "i1" },
      { kind: "initiative", id: "n1" },
      BEN_ITO,
      LATER,
    );

    expect(shaping.item).toEqual({ ...item, record: { kind: "initiative", id: "n1" } });
    expect(shaping.changes.map(({ record, change }) => [record.id, change])).toEqual([
      ["i1", "left-on-shaping"],
      ["n1", "took-idea-place"],
    ]);
  });

  it("lets the Idea leave when it is shaped into a Task", () => {
    const shaping = roadmapOnShaping(aRoadmap(), item, { id: "i1" }, undefined, BEN_ITO, LATER);

    expect(shaping.item).toBeUndefined();
    expect(shaping.changes.map(({ change }) => change)).toEqual(["left-on-shaping"]);
    expect(shaping.event.roadmapId).toBe("r1");
  });
});
