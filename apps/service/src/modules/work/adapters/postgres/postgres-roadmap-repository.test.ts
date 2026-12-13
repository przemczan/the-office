import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { IdeaService } from "../../application/idea-service.js";
import { InitiativeService } from "../../application/initiative-service.js";
import { RoadmapService } from "../../application/roadmap-service.js";
import { WaitService } from "../../application/wait-service.js";
import { RoadmapRefused } from "../../domain/roadmap.js";
import { RoadmapChanged } from "../../domain/roadmap-events.js";
import { ANN_LEE, BEN_ITO } from "../../domain/work.fixtures.js";
import { RoadmapRepository } from "../../ports/roadmap-repository.js";
import { startWorkApplication, type WorkApplication } from "../../work-application.fixtures.js";

let officeData: string;
let work: WorkApplication;

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-roadmap-repository-"));
  work = await startWorkApplication(officeData);
});

afterAll(async () => {
  await work.app.close();
  await rm(officeData, { recursive: true, force: true });
});

function aProjectId(): string {
  return `project-${randomUUID()}`;
}

async function anIdea(title: string) {
  return work.app.get(IdeaService).capture({ title, notes: "", projectId: aProjectId() }, ANN_LEE);
}

async function aRoadmap(name: string) {
  return work.app
    .get(RoadmapService)
    .create({ name, goal: "A family can use it daily", projectIds: [aProjectId()] }, ANN_LEE);
}

async function refusalOf(act: () => Promise<unknown>): Promise<readonly string[]> {
  try {
    await act();
  } catch (error) {
    if (error instanceof RoadmapRefused) return error.reasons;
    throw error;
  }
  throw new Error("Not refused");
}

describe("PostgresRoadmapRepository", () => {
  it("keeps a Roadmap and its items, an Idea or Initiative in one Roadmap at most", async () => {
    const roadmaps = work.app.get(RoadmapService);
    const first = await aRoadmap("NotHomeAlone v1");
    const second = await aRoadmap("Platform");
    const idea = await anIdea("Dark mode");

    const added = await roadmaps.addItem(first.roadmap.id, idea.id, BEN_ITO);
    const twice = await refusalOf(() => roadmaps.addItem(second.roadmap.id, idea.id, BEN_ITO));
    const read = await roadmaps.read(first.roadmap.id);

    expect(added.view.items.map(({ record }) => record.id)).toEqual([idea.id]);
    expect(twice).toEqual([
      "Dark mode is in the Roadmap NotHomeAlone v1: take it out there first.",
    ]);
    expect(read.roadmap).toMatchObject({ name: "NotHomeAlone v1", createdBy: ANN_LEE });
    expect(read.view.items[0]).toMatchObject({
      state: "ready-to-shape",
      item: { addedBy: BEN_ITO },
    });
    expect((await roadmaps.holderOf(idea.id))?.id).toBe(first.roadmap.id);
    expect((await roadmaps.list()).map(({ roadmap }) => roadmap.id)).toEqual(
      expect.arrayContaining([first.roadmap.id, second.roadmap.id]),
    );

    await roadmaps.takeOut(idea.id, BEN_ITO);
    await roadmaps.addItem(second.roadmap.id, idea.id, BEN_ITO);

    expect((await roadmaps.holderOf(idea.id))?.id).toBe(second.roadmap.id);
    expect(
      (await work.app.get(RoadmapRepository).changesOf(idea.id)).map(({ change, roadmapName }) => [
        change,
        roadmapName,
      ]),
    ).toEqual([
      ["added", "NotHomeAlone v1"],
      ["taken-out", "NotHomeAlone v1"],
      ["added", "Platform"],
    ]);
    expect(await refusalOf(() => roadmaps.takeOut(randomUUID(), BEN_ITO))).toHaveLength(1);
  });

  it("lets one of two adds racing for a record win, the other naming the holder", async () => {
    const roadmaps = work.app.get(RoadmapService);
    const [one, other] = [await aRoadmap("One"), await aRoadmap("Other")];
    const idea = await anIdea("Raced");

    const outcomes = await Promise.allSettled([
      roadmaps.addItem(one.roadmap.id, idea.id, ANN_LEE),
      roadmaps.addItem(other.roadmap.id, idea.id, ANN_LEE),
    ]);

    expect(outcomes.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    const [refused] = outcomes.flatMap((outcome) =>
      outcome.status === "rejected" ? [outcome.reason] : [],
    );
    expect(refused).toBeInstanceOf(RoadmapRefused);
    expect((refused as RoadmapRefused).reasons[0]).toMatch(/^Raced is in the Roadmap (One|Other)/);
  });

  it("puts the Initiative in its Idea's place as it is shaped, in the same step, with both History lines", async () => {
    const roadmaps = work.app.get(RoadmapService);
    const { roadmap } = await aRoadmap("Swap");
    const before = await anIdea("Before");
    const shaped = await anIdea("Shaped");
    await roadmaps.addItem(roadmap.id, shaped.id, ANN_LEE);
    await roadmaps.addItem(roadmap.id, before.id, ANN_LEE);
    const addedAt = (await roadmaps.read(roadmap.id)).view.items[0]?.item.addedAt;
    work.published.length = 0;

    const initiative = await work.app.get(InitiativeService).shape(shaped.id, BEN_ITO);

    const read = await roadmaps.read(roadmap.id);
    expect(read.view.items.map(({ record }) => record.id)).toEqual([initiative.id, before.id]);
    expect(read.view.items[0]).toMatchObject({ state: "shaping", item: { addedAt } });
    expect(await roadmaps.holderOf(shaped.id)).toBeUndefined();
    expect(
      work.published.flatMap((event) => (event instanceof RoadmapChanged ? [event.roadmapId] : [])),
    ).toEqual([roadmap.id]);
    const repository = work.app.get(RoadmapRepository);
    expect((await repository.changesOf(shaped.id)).map(({ change }) => change)).toEqual([
      "added",
      "left-on-shaping",
    ]);
    expect((await repository.changesOf(initiative.id)).map(({ change }) => change)).toEqual([
      "took-idea-place",
    ]);
    expect(
      (await work.app.get(InitiativeService).history(initiative.id)).filter(
        ({ kind }) => kind === "roadmap",
      ),
    ).toEqual([expect.objectContaining({ change: "took-idea-place", roadmapName: "Swap" })]);
  });

  it("lets an Idea shaped into a Task leave its Roadmap, keeping its waits", async () => {
    const roadmaps = work.app.get(RoadmapService);
    const { roadmap } = await aRoadmap("Leaves");
    const idea = await anIdea("Small fix");
    await roadmaps.addItem(roadmap.id, idea.id, ANN_LEE);

    await work.app.get(IdeaService).shape(idea.id, aProjectId(), ANN_LEE);

    expect((await roadmaps.read(roadmap.id)).view.items).toEqual([]);
    expect(
      (await work.app.get(IdeaService).history(idea.id))
        .filter(({ kind }) => kind === "roadmap")
        .map((entry) => entry.kind === "roadmap" && entry.change),
    ).toEqual(["added", "left-on-shaping"]);
  });

  it("orders the items by their waits and counts an active Initiative's Tasks", async () => {
    const roadmaps = work.app.get(RoadmapService);
    const { roadmap } = await aRoadmap("Ordered");
    const later = await anIdea("Later");
    const sooner = await anIdea("Sooner");
    await roadmaps.addItem(roadmap.id, later.id, ANN_LEE);
    await roadmaps.addItem(roadmap.id, sooner.id, ANN_LEE);
    await work.app.get(WaitService).addWait(later.id, sooner.id, ANN_LEE);

    const read = await roadmaps.read(roadmap.id);

    expect(read.view.items.map(({ record, state }) => [record.name, state])).toEqual([
      ["Sooner", "ready-to-shape"],
      ["Later", "waiting"],
    ]);
    expect(read.view.progress).toEqual({ done: 0, counted: 2 });
  });
});
