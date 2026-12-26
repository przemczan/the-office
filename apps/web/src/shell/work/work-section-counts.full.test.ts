import type { CiRun, Idea, Initiative, RoadmapSummary, Task } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import {
  activeRoadmapsCount,
  goingOnExperimentsCount,
  newIdeasCount,
  openInitiativesCount,
  openTasksCount,
  runningCiRunsCount,
} from "./work-section-counts.ts";

const ARCHIVED_AT = "2026-11-01T10:00:00.000Z";

/** The Project filter showing only firmware. */
const showsFirmware = (projectIds: readonly string[]): boolean => projectIds.includes("firmware");
const showsAll = (): boolean => true;

function aTask(id: string, fields: Partial<Task> = {}): Task {
  return {
    id,
    title: `Task ${id}`,
    projectId: "firmware",
    state: "backlog",
    priority: "normal",
    tags: [],
    description: "",
    plan: "",
    planConfirmed: false,
    filesToChange: [],
    estimatedTokens: null,
    definitionOfDone: [],
    definitionOfDoneConfirmed: false,
    commitMessage: "Commit message",
    commitMessageWritten: false,
    commitMessagePublishedAt: null,
    pipelineId: "full",
    proposedPipeline: null,
    pausedBy: null,
    engineStandIns: [],
    resumesAt: null,
    autoMode: false,
    ownAutoMode: null,
    autoModeFrom: "none",
    initiativePlanningThreadId: null,
    markedPlanned: false,
    hasPlanningThread: false,
    blockedBy: [],
    originIdeaId: null,
    engineOverride: null,
    initiativeEngineOverride: null,
    peopleEngineSettings: [],
    initiativeId: null,
    madeFor: null,
    resolvesTaskId: null,
    targetBranch: null,
    publishBranch: null,
    routineRun: null,
    fromTry: null,
    projectMoves: [],
    createdBy: { kind: "user", user: null },
    createdAt: "2026-10-28T10:00:00.000Z",
    archivedAt: null,
    endedAt: null,
    pullRequestEnd: null,
    kind: "feature",
    causedBy: null,
    foundInVersion: null,
    foundWhileWorkingOn: null,
    dropReason: null,
    ...fields,
  };
}

function anInitiative(id: string, fields: Partial<Initiative> = {}): Initiative {
  return {
    id,
    name: `Initiative ${id}`,
    outcome: "",
    state: "shaping",
    originIdeaId: "idea",
    projectIds: ["firmware"],
    createdBy: { kind: "user", user: null },
    createdAt: "2026-10-28T10:00:00.000Z",
    endedAt: null,
    archivedAt: null,
    pausedAt: null,
    planningThreadId: null,
    autoMode: false,
    pipelines: [],
    shortName: null,
    engineOverride: null,
    branches: [],
    ...fields,
  };
}

function anIdea(id: string, fields: Partial<Idea> = {}): Idea {
  return {
    id,
    title: `Idea ${id}`,
    notes: "",
    projectId: "firmware",
    state: "new",
    taskId: null,
    initiativeId: null,
    foundWhileWorkingOn: null,
    capturedBy: { kind: "user", user: null },
    capturedAt: "2026-10-28T10:00:00.000Z",
    droppedAt: null,
    ...fields,
  };
}

function aRoadmap(id: string, fields: Partial<RoadmapSummary> = {}): RoadmapSummary {
  return {
    id,
    name: `Roadmap ${id}`,
    goal: "",
    projectIds: ["firmware"],
    createdAt: "2026-10-28T10:00:00.000Z",
    createdBy: "Przemek",
    archivedAt: null,
    progress: { done: 1, counted: 3 },
    readyToShape: 0,
    waiting: 0,
    items: [{ kind: "idea", id: "00000000-0000-4000-8000-000000000001" }],
    ...fields,
  };
}

function aCiRun(id: number, fields: Partial<CiRun> = {}): CiRun {
  return {
    id,
    projectId: "firmware",
    number: id,
    attempt: 1,
    workflow: "ci.yml",
    title: `Run ${id}`,
    trigger: "push",
    branch: "main",
    commit: "0123456789abcdef0123456789abcdef01234567",
    status: "running",
    startedAt: "2026-10-28T10:00:00.000Z",
    updatedAt: "2026-10-28T10:00:00.000Z",
    url: `https://github.com/office/firmware/actions/runs/${id}`,
    taskId: null,
    failure: null,
    ...fields,
  };
}

describe("openTasksCount", () => {
  it("counts the Tasks on the board that are neither Done nor Dropped", () => {
    const tasks = [
      aTask("backlog"),
      aTask("ready", { state: "ready" }),
      aTask("in progress", { state: "in-progress" }),
      aTask("done", { state: "done" }),
      aTask("dropped", { state: "dropped" }),
    ];
    expect(openTasksCount(tasks, showsAll)).toBe(3);
  });

  it("leaves out the Tasks in Shaping and the archived ones", () => {
    const tasks = [
      aTask("shaping", { state: "shaping" }),
      aTask("archived", { state: "backlog", archivedAt: ARCHIVED_AT }),
    ];
    expect(openTasksCount(tasks, showsAll)).toBe(0);
  });

  it("counts only the Projects the Project filter shows", () => {
    const tasks = [aTask("firmware"), aTask("website", { projectId: "website" })];
    expect(openTasksCount(tasks, showsFirmware)).toBe(1);
  });
});

describe("openInitiativesCount", () => {
  it("counts the Initiatives in Shaping or Active that aren't archived", () => {
    const initiatives = [
      anInitiative("shaping"),
      anInitiative("active", { state: "active" }),
      anInitiative("done", { state: "done" }),
      anInitiative("dropped", { state: "dropped" }),
      anInitiative("archived", { archivedAt: ARCHIVED_AT }),
    ];
    expect(openInitiativesCount(initiatives, showsAll)).toBe(2);
  });

  it("counts one spanning a shown Project, and none spanning only others", () => {
    const initiatives = [
      anInitiative("both", { projectIds: ["website", "firmware"] }),
      anInitiative("website", { projectIds: ["website"] }),
    ];
    expect(openInitiativesCount(initiatives, showsFirmware)).toBe(1);
  });

  it("is 0 when none is in Shaping or Active", () => {
    expect(openInitiativesCount([anInitiative("done", { state: "done" })], showsAll)).toBe(0);
  });
});

describe("newIdeasCount", () => {
  it("counts the new Ideas in the Projects the Project filter shows", () => {
    const ideas = [
      anIdea("new"),
      anIdea("shaped", { state: "shaped" }),
      anIdea("dropped", { state: "dropped" }),
      anIdea("website", { projectId: "website" }),
    ];
    expect(newIdeasCount(ideas, showsFirmware)).toBe(1);
  });

  it("is 0 when there is no new Idea", () => {
    expect(newIdeasCount([], showsAll)).toBe(0);
  });
});

describe("goingOnExperimentsCount", () => {
  it("counts those Running, Held and Paused in the Projects shown", () => {
    const states = ["draft", "running", "held", "paused", "ended"] as const;
    const experiments = states.flatMap((state) => [
      { state, projectId: "firmware" },
      { state, projectId: "app" },
    ]);
    expect(goingOnExperimentsCount(experiments, ([id]) => id === "app")).toBe(3);
  });
});

describe("activeRoadmapsCount", () => {
  it("counts the Roadmaps neither archived nor All done, one with no item yet too", () => {
    const roadmaps = [
      aRoadmap("under way"),
      aRoadmap("no item yet", { items: [], progress: { done: 0, counted: 0 } }),
      aRoadmap("all done", { progress: { done: 3, counted: 3 } }),
      aRoadmap("archived", { archivedAt: ARCHIVED_AT }),
    ];
    expect(activeRoadmapsCount(roadmaps, showsAll)).toBe(2);
  });

  it("counts one spanning a shown Project, and none spanning only others", () => {
    const roadmaps = [
      aRoadmap("both", { projectIds: ["website", "firmware"] }),
      aRoadmap("website", { projectIds: ["website"] }),
    ];
    expect(activeRoadmapsCount(roadmaps, showsFirmware)).toBe(1);
  });
});

describe("runningCiRunsCount", () => {
  it("counts the runs Queued or Running", () => {
    const runs = [
      aCiRun(1),
      aCiRun(2, { status: "queued" }),
      aCiRun(3, { status: "waiting" }),
      aCiRun(4, { status: "succeeded" }),
      aCiRun(5, { status: "failed" }),
      aCiRun(6, { status: "cancelled" }),
    ];
    expect(runningCiRunsCount(runs, showsAll)).toBe(2);
  });

  it("counts only the Projects the Project filter shows", () => {
    const runs = [aCiRun(1), aCiRun(2, { projectId: "website" })];
    expect(runningCiRunsCount(runs, showsFirmware)).toBe(1);
  });
});
