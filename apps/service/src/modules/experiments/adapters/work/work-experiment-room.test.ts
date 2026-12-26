import { beforeEach, describe, expect, it } from "vitest";
import type { ProjectService } from "../../../projects/index.js";
import type { RunEnvironmentRoom } from "../../../run-environments/index.js";
import type { FreeDesks, TaskService } from "../../../work/index.js";
import type { Experiment } from "../../domain/experiment.js";
import { WorkExperimentRoom } from "./work-experiment-room.js";

const EXPERIMENT = { id: "experiment-1", projectId: "billing" } as Experiment;
const TITLES = new Map([["task-1", "Fix the login"]]);

let deskTakenBy: string | undefined;
let runEnvironment: "on" | "off";
let runEnvironmentTakenBy: string | undefined;

function takenBy(): Promise<string | undefined> {
  const desks = {
    takenBy: async () => deskTakenBy && { title: deskTakenBy },
  } as unknown as FreeDesks;
  const slots = { takenBy: async () => runEnvironmentTakenBy } as unknown as RunEnvironmentRoom;
  const projects = { find: async () => ({ runEnvironment }) } as unknown as ProjectService;
  const tasks = {
    find: async (id: string) => (TITLES.has(id) ? { title: TITLES.get(id) } : undefined),
  } as unknown as TaskService;
  return new WorkExperimentRoom(desks, slots, projects, tasks).takenBy(EXPERIMENT, EXPERIMENT.id);
}

beforeEach(() => {
  deskTakenBy = undefined;
  runEnvironment = "on";
  runEnvironmentTakenBy = undefined;
});

describe("the room an Experiment has", () => {
  it("is there while a desk and a run environment are free", async () => {
    expect(await takenBy()).toBeUndefined();
  });

  it("is taken by the Task at the last desk before the one in the run environment", async () => {
    deskTakenBy = "Faster invoices";
    runEnvironmentTakenBy = "task-1";
    expect(await takenBy()).toBe("Faster invoices");
  });

  it("is taken by the Task that needs the run environment, only while the Project uses one", async () => {
    runEnvironmentTakenBy = "task-1";
    expect(await takenBy()).toBe("Fix the login");
    runEnvironment = "off";
    expect(await takenBy()).toBeUndefined();
  });

  it("names no Task when the one that took the run environment is gone", async () => {
    runEnvironmentTakenBy = "removed-task";
    expect(await takenBy()).toBe("other work that needs a run environment");
  });
});
