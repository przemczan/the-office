import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { roadmapListSchema, roadmapSchema } from "@the-office/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { RoadmapService } from "../../application/roadmap-service.js";
import { WaitService } from "../../application/wait-service.js";
import { ANN_LEE } from "../../domain/work.fixtures.js";
import { aProjectId, initiativesHttp } from "../../initiatives.controller.fixtures.js";
import {
  sendJson,
  startWorkApplication,
  type WorkApplication,
} from "../../work-application.fixtures.js";

let officeData: string;
let work: WorkApplication;
const { capture, shape } = initiativesHttp(() => work);

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-roadmaps-http-"));
});

afterAll(async () => {
  await rm(officeData, { recursive: true, force: true });
});

beforeEach(async () => {
  work = await startWorkApplication(officeData);
});

afterEach(async () => {
  await work.app.close();
});

describe("GET /api/roadmaps and /api/roadmaps/:id", () => {
  it("list every Roadmap and read one with its items in order, each with its state and waits", async () => {
    const roadmaps = work.app.get(RoadmapService);
    const { roadmap } = await roadmaps.create(
      { name: "NotHomeAlone v1", goal: "A family can use it daily", projectIds: [aProjectId()] },
      ANN_LEE,
    );
    const later = await capture();
    const sooner = await shape(await capture());
    await roadmaps.addItem(roadmap.id, later.id, ANN_LEE);
    await roadmaps.addItem(roadmap.id, sooner.id, ANN_LEE);
    await work.app.get(WaitService).addWait(later.id, sooner.id, ANN_LEE);

    const list = roadmapListSchema.parse(await (await sendJson(work, "GET", "/roadmaps")).json());
    const read = roadmapSchema.parse(
      await (await sendJson(work, "GET", `/roadmaps/${roadmap.id}`)).json(),
    );

    expect(list.roadmaps.find(({ id }) => id === roadmap.id)).toMatchObject({
      progress: { done: 0, counted: 2 },
      readyToShape: 0,
      waiting: 1,
      items: [
        { kind: "initiative", id: sooner.id },
        { kind: "idea", id: later.id },
      ],
    });
    expect(read.items.map(({ id, state }) => [id, state])).toEqual([
      [sooner.id, "shaping"],
      [later.id, "waiting"],
    ]);
    expect(read.items[1]?.waitsFor).toEqual([
      {
        kind: "initiative",
        id: sooner.id,
        name: sooner.name,
        standing: "holding",
        inThisRoadmap: true,
      },
    ]);
  });

  it("answers 404 for a Roadmap that isn't there", async () => {
    const response = await sendJson(work, "GET", `/roadmaps/${randomUUID()}`);

    expect(response.status).toBe(404);
  });
});
