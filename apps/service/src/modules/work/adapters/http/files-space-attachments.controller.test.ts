import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  attachmentListSchema,
  historySchema,
  taskSchema,
  workRefusalSchema,
  type Task,
} from "@the-office/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FilesSpaceEntries } from "../../application/files-space-entries.js";
import { FilesSpaceEntriesForTests } from "../../application/files-space-entries.fixtures.js";
import { initiativesHttp } from "../../initiatives.controller.fixtures.js";
import {
  sendJson,
  startWorkApplication,
  webEventsOf,
  type WorkApplication,
} from "../../work-application.fixtures.js";

let officeData: string;
let work: WorkApplication;
let source: FilesSpaceEntriesForTests;
let task: Task;

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-files-space-attachments-http-"));
});

afterAll(async () => {
  await rm(officeData, { recursive: true, force: true });
});

beforeEach(async () => {
  work = await startWorkApplication(officeData);
  source = new FilesSpaceEntriesForTests();
  work.app.get(FilesSpaceEntries).register(source);
  const response = await sendJson(work, "POST", "/tasks", {
    title: "Link the specs",
    projectId: `project-${randomUUID()}`,
    priority: "normal",
  });
  task = taskSchema.parse(await response.json());
  work.published.length = 0;
});

afterEach(async () => {
  await work.app.close();
});

const { capture, shape } = initiativesHttp(() => work);

async function listed(path: string) {
  return attachmentListSchema.parse(await (await sendJson(work, "GET", path)).json());
}

describe("POST /api/tasks/:id/attachments/files-space-links", () => {
  it("answers the new links, listed with the Task's Attachments", async () => {
    const spec = source.file("spec.md", "# Spec", "docs/spec.md");

    const response = await sendJson(
      work,
      "POST",
      `/tasks/${task.id}/attachments/files-space-links`,
      {
        entries: [spec],
      },
    );

    expect(response.status).toBe(201);
    const [link] = attachmentListSchema.parse(await response.json());
    expect(link).toMatchObject({
      kind: "files-space-link",
      name: "spec.md",
      ...spec,
      addedBy: { kind: "user" },
      link: { state: "there", filesSpaceName: "Specs", entry: { path: "docs/spec.md" } },
    });
    expect(await listed(`/tasks/${task.id}/attachments`)).toEqual([link]);
    expect(webEventsOf(work)).toEqual([
      {
        type: "attachment.added",
        attachmentId: link?.id,
        owner: { kind: "task", taskId: task.id },
      },
    ]);
  });

  it("refuses, with nothing linked, one not in a Files space now", async () => {
    const gone = source.file("gone.md", "");
    source.setState(gone, { state: "gone", name: "gone.md" });

    const response = await sendJson(
      work,
      "POST",
      `/tasks/${task.id}/attachments/files-space-links`,
      {
        entries: [source.file("spec.md", "# Spec"), gone],
      },
    );

    expect(response.status).toBe(422);
    expect(workRefusalSchema.parse(await response.json()).reasons).toEqual([
      "“gone.md” is no longer in its Files space.",
    ]);
    expect(await listed(`/tasks/${task.id}/attachments`)).toEqual([]);
  });
});

describe("POST /api/tasks/:id/attachments/files-space-copies", () => {
  it("answers the copies, each keeping where it came from", async () => {
    const response = await sendJson(
      work,
      "POST",
      `/tasks/${task.id}/attachments/files-space-copies`,
      {
        entries: [source.file("notes.md", "# Notes", "docs/notes.md")],
      },
    );

    expect(response.status).toBe(201);
    expect(attachmentListSchema.parse(await response.json())).toMatchObject([
      {
        kind: "document",
        name: "notes.md",
        copiedFrom: {
          filesSpaceId: source.filesSpaceId,
          filesSpaceName: "Specs",
          path: "docs/notes.md",
        },
      },
    ]);
  });

  it("refuses a folder", async () => {
    const response = await sendJson(
      work,
      "POST",
      `/tasks/${task.id}/attachments/files-space-copies`,
      {
        entries: [source.folder("Designs")],
      },
    );

    expect(response.status).toBe(422);
  });
});

describe("the Initiatives' and Ideas' Files space routes", () => {
  it("links to and copies into an Idea and an Initiative", async () => {
    const idea = await capture();
    const initiative = await shape(await capture());

    const responses = await Promise.all([
      sendJson(work, "POST", `/ideas/${idea.id}/attachments/files-space-links`, {
        entries: [source.folder("Designs")],
      }),
      sendJson(work, "POST", `/ideas/${idea.id}/attachments/files-space-copies`, {
        entries: [source.file("a.md", "# A")],
      }),
      sendJson(work, "POST", `/initiatives/${initiative.id}/attachments/files-space-links`, {
        entries: [source.file("b.md", "# B")],
      }),
      sendJson(work, "POST", `/initiatives/${initiative.id}/attachments/files-space-copies`, {
        entries: [source.file("c.md", "# C")],
      }),
    ]);

    expect(responses.map(({ status }) => status)).toEqual([201, 201, 201, 201]);
    expect(
      (await listed(`/ideas/${idea.id}/attachments`)).map(({ kind }) => kind).toSorted(),
    ).toEqual(["document", "files-space-link"]);
    expect(
      (await listed(`/initiatives/${initiative.id}/attachments`))
        .map(({ kind }) => kind)
        .toSorted(),
    ).toEqual(["document", "files-space-link"]);
  });
});

describe("POST /api/attachments/remove with a Files space link", () => {
  it("removes the link alone, with a line on the Task's History", async () => {
    const created = await sendJson(
      work,
      "POST",
      `/tasks/${task.id}/attachments/files-space-links`,
      {
        entries: [source.file("spec.md", "# Spec")],
      },
    );
    const [link] = attachmentListSchema.parse(await created.json());

    const response = await sendJson(work, "POST", "/attachments/remove", {
      attachmentIds: [link?.id],
    });

    expect(response.status).toBe(204);
    expect(await listed(`/tasks/${task.id}/attachments`)).toEqual([]);
    const history = historySchema.parse(
      await (await sendJson(work, "GET", `/tasks/${task.id}/history`)).json(),
    );
    expect(history.at(-1)).toMatchObject({ kind: "attachment-removal", name: "spec.md" });
  });
});
