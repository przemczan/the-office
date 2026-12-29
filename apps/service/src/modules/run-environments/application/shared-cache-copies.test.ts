import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OutputMask } from "../../projects/index.js";
import { ScriptedContainerRuntime } from "../adapters/scripted/scripted-container-runtime.js";
import { actionRunProjectNameOf, composeProjectNameOf } from "../domain/run-environment.js";
import { RunEnvironmentRefused } from "../domain/run-environment-refused.js";
import { sharedCacheLabels, sharedCacheVolumeOf } from "../domain/shared-cache.js";
import {
  restartedTestbed,
  runEnvironmentsTestbed,
  taskIn,
  writeFiles,
  type RunEnvironmentsTestbed,
} from "./run-environments.fixtures.js";

const DEFINITION = {
  ".devcontainer/devcontainer.json": `{ "dockerComposeFile": "compose.yaml", "service": "app", "overrideCommand": true }`,
  ".devcontainer/compose.yaml": `
services:
  app:
    image: node:22
volumes:
  gradle-home:
    labels:
      office.shared-cache: "true"
  konan-home:
    labels: ["office.shared-cache=true"]
  data: {}
`,
};
const TASK_ID = "5b1c7c1e-0000-4000-8000-000000000001";

let runtime: ScriptedContainerRuntime;
let testbed: RunEnvironmentsTestbed;
let outputFile: string;

beforeEach(async () => {
  runtime = new ScriptedContainerRuntime();
  testbed = await runEnvironmentsTestbed(runtime);
  outputFile = join(testbed.folder, "output.log");
});

afterEach(async () => {
  await rm(testbed.folder, { recursive: true, force: true });
});

/** The Shared cache of the testbed's Project, filled with the volumes named. */
async function filled(volumes: readonly string[], on = testbed): Promise<void> {
  await on.sharedCaches.save({
    projectId: "shop",
    contents: {
      filledAt: new Date("2026-12-29T10:00:00Z"),
      commit: "a".repeat(40),
      sizeBytes: 1024,
      generation: "g1",
      volumes,
    },
    attemptedDigest: undefined,
    fillAsked: false,
    lastFailure: undefined,
  });
  const { instance } = on.folders;
  for (const volume of volumes) {
    await runtime.createVolume(cacheVolume(volume), sharedCacheLabels(instance, "shop"));
  }
  runtime.steps.length = 0;
}

function cacheVolume(volume: string): string {
  return sharedCacheVolumeOf(testbed.folders.instance, "shop", "g1", volume);
}

function taskProject(): string {
  return composeProjectNameOf(testbed.folders.instance, TASK_ID);
}

async function prepareTask(on = testbed): Promise<void> {
  const task = taskIn(on, TASK_ID);
  await writeFiles(task.worktree, DEFINITION);
  await on.environments.prepare(task, outputFile);
}

/** The steps that touch the Task's compose project and volumes, the image's left out. */
function projectSteps(): readonly string[] {
  return runtime.steps.filter((step) => !step.startsWith("build "));
}

describe("SharedCacheCopies", () => {
  it("copies the Shared cache into a new Task's labelled volumes before its services start", async () => {
    await filled(["gradle-home", "konan-home"]);

    await prepareTask();

    expect(projectSteps()).toEqual([
      `create ${taskProject()}`,
      `copy ${cacheVolume("gradle-home")} into ${taskProject()}_gradle-home`,
      `copy ${cacheVolume("konan-home")} into ${taskProject()}_konan-home`,
      `up ${taskProject()}`,
    ]);
  });

  it("copies nothing into volumes that are there already", async () => {
    await prepareTask();
    await testbed.environments.stop(TASK_ID);
    await filled(["gradle-home", "konan-home"]);

    await prepareTask();

    expect(projectSteps()).toEqual([`up ${taskProject()}`]);
  });

  it("starts a labelled volume the Shared cache doesn't hold empty, and never copies an unlabelled one", async () => {
    await filled(["gradle-home", "data"]);

    await prepareTask();

    expect([...runtime.copiedInto.keys()]).toEqual([`${taskProject()}_gradle-home`]);
    expect(await runtime.volumeExists(`${taskProject()}_konan-home`)).toBe(true);
  });

  it("starts with empty volumes when a copy fails, keeping the project's other volumes", async () => {
    await filled(["gradle-home", "konan-home"]);
    runtime.failing.add("copy");

    await prepareTask();

    expect(projectSteps().slice(-3)).toEqual([
      `down ${taskProject()} keeping volumes`,
      `remove volumes ${taskProject()}_gradle-home ${taskProject()}_konan-home`,
      `up ${taskProject()}`,
    ]);
    expect(runtime.copiedInto.size).toBe(0);
    expect(await runtime.volumeExists(`${taskProject()}_gradle-home`)).toBe(true);
    expect(await readFile(outputFile, "utf8")).toContain("The Shared cache couldn't be copied");
    expect(testbed.environments.isRunning(TASK_ID)).toBe(true);
  });

  it("copies nothing into a labelled volume compose didn't make, as no service uses it", async () => {
    await filled(["gradle-home", "konan-home"]);
    const unused = `${taskProject()}_konan-home`;
    vi.spyOn(runtime, "create").mockImplementation(async (project) => {
      await runtime.createVolume(`${project.name}_gradle-home`, {});
    });

    await prepareTask();

    expect([...runtime.copiedInto.keys()]).toEqual([`${taskProject()}_gradle-home`]);
    expect(runtime.steps.some((step) => step.endsWith(` into ${unused}`))).toBe(false);
  });

  it("starts empty when the Shared cache's own volume is gone", async () => {
    await filled(["gradle-home"]);
    await runtime.removeVolumes([cacheVolume("gradle-home")]);

    await prepareTask();

    expect(runtime.copiedInto.size).toBe(0);
    expect(testbed.environments.isRunning(TASK_ID)).toBe(true);
  });

  it("doesn't start on a half-filled volume it couldn't remove, and copies again at the next start", async () => {
    await filled(["gradle-home"]);
    runtime.failing.add("copy").add("remove volumes");

    await expect(prepareTask()).rejects.toBeInstanceOf(RunEnvironmentRefused);
    expect(runtime.steps).not.toContain(`up ${taskProject()}`);

    await prepareTask();
    expect(runtime.copiedInto.get(`${taskProject()}_gradle-home`)).toEqual([
      cacheVolume("gradle-home"),
    ]);
  });

  it("removes and copies again what a restart of The Office cut off", async () => {
    const restarted = await restartedTestbed(testbed, runtime);
    await filled(["gradle-home"], restarted);
    const halfFilled = `${taskProject()}_gradle-home`;
    await runtime.createVolume(halfFilled, {});
    await writeFiles(restarted.folders.taskFolder(TASK_ID), {
      "shared-cache-copying.json": JSON.stringify([halfFilled]),
    });
    runtime.steps.length = 0;

    await prepareTask(restarted);

    expect(projectSteps()).toEqual([
      `down ${taskProject()} keeping volumes`,
      `remove volumes ${halfFilled}`,
      `create ${taskProject()}`,
      `copy ${cacheVolume("gradle-home")} into ${halfFilled}`,
      `up ${taskProject()}`,
    ]);
  });

  it("copies it into an Action run's volumes too, outside its commands' time", async () => {
    await filled(["gradle-home"]);
    const runId = "7a2b3c4d-5e6f-4a8b-9c0d-1e2f3a4b5c6d";
    const checkout = join(testbed.folder, "action-runs", runId);
    await writeFiles(checkout, DEFINITION);

    await testbed.actionRunEnvironments.run({
      runId,
      projectId: "shop",
      checkout,
      commands: [{ name: "Build", commandLine: "./gradlew build" }],
      environment: { set: [], unset: [], prependPath: [] },
      installCommand: undefined,
      installInputs: [],
      installVariables: [],
      logFile: outputFile,
      mask: new OutputMask([]),
      timeoutMs: 60_000,
    });

    const project = actionRunProjectNameOf(testbed.folders.instance, runId);
    const steps = projectSteps();
    expect(steps.indexOf(`copy ${cacheVolume("gradle-home")} into ${project}_gradle-home`)).toBe(1);
    expect(steps.indexOf(`up ${project}`)).toBe(2);
    expect(await runtime.volumeExists(cacheVolume("gradle-home"))).toBe(true);
  });

  it("copies nothing from another Project's Shared cache", async () => {
    await filled(["gradle-home"]);
    const task = { ...taskIn(testbed, TASK_ID), projectId: "other" };
    await writeFiles(task.worktree, DEFINITION);

    await testbed.environments.prepare(task, outputFile);

    expect(runtime.copiedInto.size).toBe(0);
  });

  it("takes a file it can't read for a copy cut off, and removes every labelled volume", async () => {
    await prepareTask();
    await testbed.environments.stop(TASK_ID);
    await writeFile(
      join(testbed.folders.taskFolder(TASK_ID), "shared-cache-copying.json"),
      '["offi',
    );
    runtime.steps.length = 0;

    await prepareTask();

    expect(projectSteps()).toContain(
      `remove volumes ${taskProject()}_gradle-home ${taskProject()}_konan-home`,
    );
  });
});
