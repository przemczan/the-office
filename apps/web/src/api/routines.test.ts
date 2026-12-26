import type { WebEvent } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { roleEventInvalidations } from "./people.ts";
import { pipelineEventInvalidations } from "./pipelines.ts";
import { projectEventInvalidations, projectQueries } from "./projects.ts";
import { ROUTINES } from "./routine-keys.ts";
import { routineEventInvalidations, routineQueries } from "./routines.ts";
import { workEventInvalidations } from "./work.ts";

const AT = "2026-12-14T06:00:00.000Z";

describe("a Routine's event", () => {
  it("reads its Project's Routines and Recent activity again", () => {
    const event = {
      type: "routine.changed",
      occurredAt: AT,
      projectId: "shop",
      routineId: "00000000-0000-4000-8000-000000000001",
    };

    const stale = routineEventInvalidations["routine.changed"](event);

    expect(stale).toContainEqual(routineQueries.ofProject("shop").queryKey);
    expect(stale).toContainEqual(projectQueries.settingChanges("shop").queryKey);
  });
});

describe("why a Routine can't run", () => {
  const invalidations = {
    ...projectEventInvalidations,
    ...pipelineEventInvalidations,
    ...roleEventInvalidations,
    ...workEventInvalidations,
  };

  it.each([
    "project.command-added",
    "project.command-removed",
    "project.engine-changed",
    "pipeline.saved",
    "role.hired",
    "duty.changed",
    "usage-settings.changed",
  ] as const)("is read again on %s", (type) => {
    const event: WebEvent = { type, occurredAt: AT };

    expect(invalidations[type](event)).toContainEqual(ROUTINES);
  });
});
