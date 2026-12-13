import { describe, expect, it } from "vitest";
import { IdeaRefused } from "./idea-refused.js";
import { captureIdeaPlaced, type IdeaCapture, type PlacementHeld } from "./idea-placed.js";
import type { HeldRoadmap, Roadmap } from "./roadmap.js";
import { createRoadmap } from "./roadmap-changes.js";
import { RoadmapChanged } from "./roadmap-events.js";
import { WaitAdded } from "./wait-events.js";
import { AT, held, idea, initiative, wait } from "./waits-for.fixtures.js";
import { ANN_LEE } from "./work.fixtures.js";

const NEW_ID = "new-idea";

const CAPTURE: IdeaCapture = {
  id: NEW_ID,
  given: { title: " Sharing ", notes: "", projectId: "app" },
  capturedBy: ANN_LEE,
  capturedAt: AT,
};

const ROADMAP: Roadmap = createRoadmap(
  "r1",
  { name: "NotHomeAlone v1", goal: "A family can use it daily", projectIds: ["app"] },
  new Set(["app"]),
  ANN_LEE,
  AT,
).roadmap;

const SYNC = idea("sync", "Sync");
const ACCOUNTS = initiative("accounts", "Accounts");
const OLD_PLAN = idea("old", "Old plan", { state: "dropped" });
const GONE = initiative("gone", "Gone", { archived: true });

function roadmapHeld(roadmap: Roadmap = ROADMAP): HeldRoadmap {
  return {
    roadmap,
    items: [
      {
        roadmapId: roadmap.id,
        record: { kind: "idea", id: "sync" },
        addedAt: AT,
        addedBy: ANN_LEE,
      },
    ],
  };
}

function placementHeld(roadmap: HeldRoadmap | undefined): PlacementHeld {
  return { roadmap, waits: held([SYNC, ACCOUNTS, OLD_PLAN, GONE], [wait(ACCOUNTS, SYNC)]) };
}

function refusalOf(act: () => unknown): readonly string[] {
  try {
    act();
  } catch (error) {
    if (error instanceof IdeaRefused) return error.reasons;
    throw error;
  }
  throw new Error("Not refused");
}

describe("captureIdeaPlaced", () => {
  it("captures the Idea last in the Roadmap, waiting for each record named, in order", () => {
    const placed = captureIdeaPlaced(
      CAPTURE,
      { roadmapId: "r1", waitsFor: ["sync", "accounts", "sync"] },
      placementHeld(roadmapHeld()),
    );

    expect(placed.captured.idea).toMatchObject({ id: NEW_ID, title: "Sharing", state: "new" });
    expect(placed.roadmap).toBe(ROADMAP);
    expect(placed.roadmapItem?.item).toEqual({
      roadmapId: "r1",
      record: { kind: "idea", id: NEW_ID },
      addedAt: AT,
      addedBy: ANN_LEE,
    });
    expect(placed.roadmapItem?.change).toMatchObject({
      change: "added",
      roadmapName: ROADMAP.name,
    });
    expect(placed.roadmapItem?.event).toBeInstanceOf(RoadmapChanged);
    expect(
      placed.waits.map(({ wait: { waiting, waitsFor } }) => [waiting.id, waitsFor.id]),
    ).toEqual([
      [NEW_ID, "sync"],
      [NEW_ID, "accounts"],
    ]);
    expect(placed.waits.map(({ change }) => change.name)).toEqual(["Sync", "Accounts"]);
    expect(placed.waits.every(({ event }) => event instanceof WaitAdded)).toBe(true);
  });

  it("captures with waits and no Roadmap", () => {
    const placed = captureIdeaPlaced(
      CAPTURE,
      { roadmapId: undefined, waitsFor: ["accounts"] },
      placementHeld(undefined),
    );

    expect(placed.roadmap).toBeUndefined();
    expect(placed.roadmapItem).toBeUndefined();
    expect(placed.waits).toHaveLength(1);
  });

  it("refuses with every reason at once: the caller's, the title's, the Roadmap's and each wait's", () => {
    expect(
      refusalOf(() =>
        captureIdeaPlaced(
          { ...CAPTURE, given: { title: " ", notes: "", projectId: undefined } },
          { roadmapId: "r9", waitsFor: ["nowhere", "old", "gone"] },
          placementHeld(undefined),
          ['There is no Project "x".'],
        ),
      ),
    ).toEqual([
      'There is no Project "x".',
      "Give the Idea a title.",
      'There is no Roadmap "r9".',
      'There is no Idea or Initiative "nowhere".',
      "Old plan is Dropped, so it holds nothing back.",
      "Gone is archived, so nothing waits for it.",
    ]);
  });

  it("refuses an archived Roadmap", () => {
    const archived = { ...ROADMAP, archivedAt: AT, archivedBy: ANN_LEE };

    expect(
      refusalOf(() =>
        captureIdeaPlaced(
          CAPTURE,
          { roadmapId: "r1", waitsFor: [] },
          placementHeld(roadmapHeld(archived)),
        ),
      ),
    ).toEqual([`The Roadmap ${ROADMAP.name} is archived: restore it first.`]);
  });
});
