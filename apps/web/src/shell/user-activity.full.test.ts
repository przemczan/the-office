import { describe, expect, it } from "vitest";
import { pageAt, reportedTimeZone } from "./user-activity.ts";

describe("reportedTimeZone", () => {
  it("carries a zone the service accepts and leaves out one it would refuse", () => {
    expect(reportedTimeZone("Europe/Warsaw")).toEqual({ timeZone: "Europe/Warsaw" });
    expect(reportedTimeZone("Etc/Unknown")).toEqual({});
    expect(reportedTimeZone(undefined)).toEqual({});
  });
});

describe("pageAt", () => {
  it("tells Now, a Task's page and an Initiative's from the others", () => {
    const taskId = "6820f3e0-132c-414a-9d26-ed497c7ea9bf";

    expect(pageAt("/now")).toEqual({ kind: "now" });
    expect(pageAt(`/tasks/${taskId}`)).toEqual({ kind: "task", taskId });
    expect(pageAt(`/work/initiatives/${taskId}`)).toEqual({
      kind: "initiative",
      initiativeId: taskId,
    });
    expect(pageAt("/work/initiatives")).toEqual({ kind: "elsewhere" });
    expect(pageAt("/projects")).toEqual({ kind: "elsewhere" });
  });

  it("tells a Project's Test targets from its other sections", () => {
    expect(pageAt("/projects/billing/test-targets")).toEqual({
      kind: "test-instances",
      projectId: "billing",
    });
    expect(pageAt("/projects/billing")).toEqual({ kind: "elsewhere" });
    expect(pageAt("/projects/billing/commands")).toEqual({ kind: "elsewhere" });
  });

  it("tells an open tool, on any tab, from the shelf and its Removed tools", () => {
    const toolId = "6820f3e0-132c-414a-9d26-ed497c7ea9bf";

    expect(pageAt(`/tools/${toolId}`)).toEqual({ kind: "shelf-tool", toolId });
    expect(pageAt(`/tools/${toolId}/record`)).toEqual({ kind: "shelf-tool", toolId });
    expect(pageAt("/tools")).toEqual({ kind: "elsewhere" });
    expect(pageAt("/tools/removed")).toEqual({ kind: "elsewhere" });
  });

  it("tells CI runs from Work's other pages", () => {
    expect(pageAt("/work/ci")).toEqual({ kind: "ci-runs" });
    expect(pageAt("/work")).toEqual({ kind: "elsewhere" });
  });

  it("tells an Action's History from the Actions section", () => {
    expect(pageAt("/projects/billing/actions/release")).toEqual({
      kind: "action-history",
      projectId: "billing",
      actionKey: "release",
    });
    expect(pageAt("/projects/billing/actions")).toEqual({ kind: "elsewhere" });
  });

  it("tells an Experiment's page, an open try included, from the list", () => {
    const experimentId = "4e9d7c4b-9d88-4f4f-8a84-5c3a8d4f0b43";
    for (const path of [experimentId, `${experimentId}/tries/3`]) {
      expect(pageAt(`/work/experiments/${path}`)).toEqual({ kind: "experiment", experimentId });
    }
    expect(pageAt("/work/experiments")).toEqual({ kind: "elsewhere" });
  });

  it("tells an open Routine from the Routines section", () => {
    const routineId = "4e9d7c4b-9d88-4f4f-8a84-5c3a8d4f0b43";
    expect(pageAt(`/projects/billing/routines/${routineId}`)).toEqual({
      kind: "routine",
      projectId: "billing",
      routineId,
    });
    expect(pageAt("/projects/billing/routines")).toEqual({ kind: "elsewhere" });
  });
});
