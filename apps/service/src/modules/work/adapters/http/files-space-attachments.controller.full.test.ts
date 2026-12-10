import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { attachmentListSchema, taskSchema } from "@the-office/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FilesSpaceEntries } from "../../application/files-space-entries.js";
import { FilesSpaceEntriesForTests } from "../../application/files-space-entries.fixtures.js";
import { initiativesHttp } from "../../initiatives.controller.fixtures.js";
import {
  sendJson,
  startWorkApplication,
  type WorkApplication,
} from "../../work-application.fixtures.js";

let officeData: string;
let work: WorkApplication;
let source: FilesSpaceEntriesForTests;

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-files-space-attachments-full-"));
});

afterAll(async () => {
  await rm(officeData, { recursive: true, force: true });
});

beforeEach(async () => {
  work = await startWorkApplication(officeData);
  source = new FilesSpaceEntriesForTests();
  work.app.get(FilesSpaceEntries).register(source);
});

afterEach(async () => {
  await work.app.close();
});

const { capture, shape } = initiativesHttp(() => work);

/** Links a folder to the record at `path`, and answers how its link is listed after each step. */
async function linkedThrough(path: string, steps: readonly string[]): Promise<unknown[]> {
  const linking = await sendJson(work, "POST", `${path}/attachments/files-space-links`, {
    entries: [source.folder("Designs", 2)],
  });
  expect(linking.status).toBe(201);
  const states: unknown[] = [];
  for (const step of steps) {
    const response = await sendJson(work, "POST", `${path}/${step}`, {});
    expect(response.ok, `${step}: ${response.status}`).toBe(true);
    const listed = attachmentListSchema.parse(
      await (await sendJson(work, "GET", `${path}/attachments`)).json(),
    );
    states.push(
      listed.map((each) => (each.kind === "files-space-link" ? each.link.state : each.kind)),
    );
  }
  return states;
}

describe("Archived and Dropped work keeps its Files space links (spec §2.17)", () => {
  it("a Task's link works through Drop, Archive and Restore", async () => {
    const created = await sendJson(work, "POST", "/tasks", {
      title: "Link the specs",
      projectId: `project-${randomUUID()}`,
      priority: "normal",
    });
    const task = taskSchema.parse(await created.json());

    expect(await linkedThrough(`/tasks/${task.id}`, ["drop", "archive", "restore"])).toEqual([
      ["there"],
      ["there"],
      ["there"],
    ]);
  });

  it("an Idea's link works through Drop and Restore", async () => {
    const idea = await capture();

    expect(await linkedThrough(`/ideas/${idea.id}`, ["drop", "restore"])).toEqual([
      ["there"],
      ["there"],
    ]);
  });

  it("an Initiative's link works through Drop, Archive and Restore", async () => {
    const initiative = await shape(await capture());

    expect(
      await linkedThrough(`/initiatives/${initiative.id}`, ["drop", "archive", "restore"]),
    ).toEqual([["there"], ["there"], ["there"]]);
  });
});
