import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { IdeaService } from "../../application/idea-service.js";
import { InitiativeService } from "../../application/initiative-service.js";
import { WaitService } from "../../application/wait-service.js";
import { ANN_LEE } from "../../domain/work.fixtures.js";
import { startWorkApplication, type WorkApplication } from "../../work-application.fixtures.js";

let officeData: string;
let work: WorkApplication;

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-wait-repository-full-"));
  work = await startWorkApplication(officeData);
});

afterAll(async () => {
  await work.app.close();
  await rm(officeData, { recursive: true, force: true });
});

async function anIdea(title: string) {
  return work.app
    .get(IdeaService)
    .capture({ title, notes: "", projectId: `project-${randomUUID()}` }, ANN_LEE);
}

async function anInitiativeId(name: string): Promise<string> {
  return (await work.app.get(InitiativeService).shape((await anIdea(name)).id, ANN_LEE)).id;
}

describe("PostgresIdeaRepository shaping an Idea with waits", () => {
  it("moves its waits and the waits on it to the Initiative, with their History lines", async () => {
    const auth = await anInitiativeId("New auth");
    const billing = await anInitiativeId("Billing");
    const idea = await anIdea("Sync idea");
    const waits = work.app.get(WaitService);
    await waits.addWait(idea.id, auth, ANN_LEE);
    await waits.addWait(billing, idea.id, ANN_LEE);

    const sync = await work.app.get(InitiativeService).shape(idea.id, ANN_LEE);

    expect((await waits.waitsOf(sync.id)).waitsFor.map(({ id }) => id)).toEqual([auth]);
    expect((await waits.waitsOf(sync.id)).waitingForIt.map(({ id }) => id)).toEqual([billing]);
    expect(await waits.waitsOf(idea.id)).toEqual({ waitsFor: [], waitingForIt: [] });
    expect(await waits.changesOf(sync.id)).toMatchObject([
      { change: "carried-over", name: "Sync idea", ideaTitle: "Sync idea" },
    ]);
    expect((await waits.changesOf(billing)).map(({ change, name }) => [change, name])).toEqual([
      ["added", "Sync idea"],
      ["replaced", sync.name],
    ]);
  });

  it("removes its waits and the waits on it as it becomes a Task, with their History lines", async () => {
    const auth = await anInitiativeId("New auth");
    const billing = await anInitiativeId("Billing");
    const idea = await anIdea("Small fix");
    const waits = work.app.get(WaitService);
    await waits.addWait(idea.id, auth, ANN_LEE);
    await waits.addWait(billing, idea.id, ANN_LEE);

    await work.app.get(IdeaService).shape(idea.id, idea.projectId ?? "", ANN_LEE);

    expect(await waits.waitsOf(idea.id)).toEqual({ waitsFor: [], waitingForIt: [] });
    expect((await waits.waitsOf(billing)).waitsFor).toEqual([]);
    expect((await waits.changesOf(idea.id)).at(-1)).toMatchObject({
      change: "removed-on-shaping",
      name: "New auth",
      ideaTitle: "Small fix",
    });
    expect((await waits.changesOf(billing)).at(-1)).toMatchObject({
      change: "removed-on-shaping",
      name: "Small fix",
    });
  });
});
