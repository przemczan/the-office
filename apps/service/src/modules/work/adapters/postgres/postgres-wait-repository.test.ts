import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { IdeaService } from "../../application/idea-service.js";
import { InitiativeService } from "../../application/initiative-service.js";
import { TaskService } from "../../application/task-service.js";
import { WaitService } from "../../application/wait-service.js";
import { TaskStateChanged } from "../../domain/task-events.js";
import { TaskRefused } from "../../domain/task-refused.js";
import { WaitRefused } from "../../domain/waits-for.js";
import { ANN_LEE } from "../../domain/work.fixtures.js";
import { TaskRepository } from "../../ports/task-repository.js";
import { WaitRepository } from "../../ports/wait-repository.js";
import { startWorkApplication, type WorkApplication } from "../../work-application.fixtures.js";

let officeData: string;
let work: WorkApplication;

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-wait-repository-"));
  work = await startWorkApplication(officeData);
});

afterAll(async () => {
  await work.app.close();
  await rm(officeData, { recursive: true, force: true });
});

function aProjectId(): string {
  return `project-${randomUUID()}`;
}

async function anIdea(title: string, projectId: string | undefined = aProjectId()) {
  return work.app.get(IdeaService).capture({ title, notes: "", projectId }, ANN_LEE);
}

/** An Initiative being shaped, with a Task in `projectId`. */
async function anInitiative(name: string, projectId = aProjectId()) {
  const idea = await anIdea(name);
  const initiative = await work.app.get(InitiativeService).shape(idea.id, ANN_LEE);
  const task = await work.app
    .get(InitiativeService)
    .addTask(initiative.id, { title: `${name} Task`, projectId, priority: "normal" }, [], ANN_LEE);
  return { initiative, task };
}

describe("PostgresWaitRepository", () => {
  it("keeps waits many to many across Projects, with the records they join", async () => {
    const auth = await anInitiative("New auth");
    const sync = await anInitiative("Offline sync");
    const idea = await anIdea("Dark mode");
    const waits = work.app.get(WaitService);

    await waits.addWait(sync.initiative.id, auth.initiative.id, ANN_LEE);
    await waits.addWait(sync.initiative.id, idea.id, ANN_LEE);
    await waits.addWait(idea.id, auth.initiative.id, ANN_LEE);

    const ofSync = await waits.waitsOf(sync.initiative.id);
    expect(ofSync.waitsFor.map(({ id }) => id)).toEqual([auth.initiative.id, idea.id]);
    expect(ofSync.waitsFor[0]).toMatchObject({
      kind: "initiative",
      name: "New auth",
      projectIds: [auth.task.projectId],
    });
    expect(ofSync.waitsFor[1]).toMatchObject({ kind: "idea", projectIds: [idea.projectId] });
    expect((await waits.waitsOf(auth.initiative.id)).waitingForIt.map(({ id }) => id)).toEqual([
      sync.initiative.id,
      idea.id,
    ]);
    expect(
      (await waits.holdingFor([sync.initiative.id, auth.initiative.id]))
        .get(sync.initiative.id)
        ?.map(({ id }) => id),
    ).toEqual([auth.initiative.id, idea.id]);
    expect((await waits.changesOf(sync.initiative.id)).map(({ change }) => change)).toEqual([
      "added",
      "added",
    ]);

    await waits.removeWait(sync.initiative.id, idea.id, ANN_LEE);

    expect((await waits.waitsOf(sync.initiative.id)).waitsFor.map(({ id }) => id)).toEqual([
      auth.initiative.id,
    ]);
    expect((await waits.changesOf(sync.initiative.id)).at(-1)).toMatchObject({
      change: "removed",
      name: "Dark mode",
    });
  });

  it("adds only one of two waits added at once that would close a cycle between them", async () => {
    const auth = await anInitiative("New auth");
    const sync = await anInitiative("Offline sync");
    const repository = work.app.get(WaitRepository);

    const outcomes = await Promise.allSettled([
      repository.add(sync.initiative.id, auth.initiative.id, ANN_LEE, new Date()),
      repository.add(auth.initiative.id, sync.initiative.id, ANN_LEE, new Date()),
    ]);

    expect(outcomes.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    const refused = outcomes.find((outcome) => outcome.status === "rejected");
    expect(refused?.reason).toBeInstanceOf(WaitRefused);
    expect(refused?.reason).toMatchObject({
      reasons: [expect.stringMatching(/already waits for .*, so /)],
    });
    const { waits } = await repository.all();
    expect(
      waits.filter(({ waiting }) => [sync.initiative.id, auth.initiative.id].includes(waiting.id)),
    ).toHaveLength(1);
  });

  it("refuses a Task dependency across Initiatives that closes a cycle with a wait", async () => {
    const auth = await anInitiative("New auth");
    const sync = await anInitiative("Offline sync");
    await work.app.get(WaitService).addWait(sync.initiative.id, auth.initiative.id, ANN_LEE);

    const adding = work.app.get(TaskService).addDependency(auth.task.id, sync.task.id);

    await expect(adding).rejects.toBeInstanceOf(TaskRefused);
    await expect(adding).rejects.toThrow(
      "Offline sync already waits for New auth, so a Task of New auth can't wait for a Task of Offline sync.",
    );
    expect((await work.app.get(TaskService).read(auth.task.id)).blockedBy).toEqual([]);
  });

  it("refuses a Task added to an Initiative waiting for a Task of one that waits for it", async () => {
    const auth = await anInitiative("New auth");
    const sync = await anInitiative("Offline sync");
    await work.app.get(WaitService).addWait(sync.initiative.id, auth.initiative.id, ANN_LEE);

    const adding = work.app
      .get(InitiativeService)
      .addTask(
        auth.initiative.id,
        { title: "Login", projectId: auth.task.projectId, priority: "normal" },
        [sync.task.id],
        ANN_LEE,
      );

    await expect(adding).rejects.toBeInstanceOf(TaskRefused);
  });
});

const ids = (records: readonly { readonly id: string }[]) => records.map(({ id }) => id);

describe("WaitService's ready reads", () => {
  it("names a new Idea ready to shape once what it waits for is Dropped, and none that never waited", async () => {
    const auth = await anInitiative("New auth");
    const darkMode = await anIdea("Dark mode");
    const neverWaited = await anIdea("Never waited");
    const waits = work.app.get(WaitService);
    await waits.addWait(darkMode.id, auth.initiative.id, ANN_LEE);

    expect(ids(await waits.readyToShape())).not.toContain(darkMode.id);

    const dropped = await work.app.get(InitiativeService).drop(auth.initiative.id, ANN_LEE);

    const ready = await waits.readyToShape();
    expect(ready.find(({ id }) => id === darkMode.id)).toMatchObject({
      kind: "idea",
      name: "Dark mode",
      projectIds: [darkMode.projectId],
      readySince: dropped.endedAt,
    });
    expect(ids(ready)).not.toContain(neverWaited.id);

    await work.app.get(IdeaService).drop(darkMode.id, ANN_LEE);

    expect(ids(await waits.readyToShape())).not.toContain(darkMode.id);
  });

  it("names an active Initiative ready to start until one of its Tasks starts, never one in Shaping", async () => {
    const auth = await anInitiative("New auth");
    const sync = await anInitiative("Offline sync");
    const waits = work.app.get(WaitService);
    await waits.addWait(sync.initiative.id, auth.initiative.id, ANN_LEE);
    await work.app.get(InitiativeService).drop(auth.initiative.id, ANN_LEE);

    expect(ids(await waits.readyToStart())).not.toContain(sync.initiative.id);

    await work.app.get(InitiativeService).confirm(sync.initiative.id, ANN_LEE);

    expect((await waits.readyToStart()).find(({ id }) => id === sync.initiative.id)).toMatchObject({
      name: "Offline sync",
      projectIds: [sync.task.projectId],
    });

    await work.app.get(TaskRepository).update(sync.task.id, (task) => ({
      task: { ...task, state: "in-progress" },
      event: new TaskStateChanged(task.id, task.state, "in-progress"),
    }));

    expect(ids(await waits.readyToStart())).not.toContain(sync.initiative.id);
  });
});
