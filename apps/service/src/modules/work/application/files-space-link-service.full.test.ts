import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ATTACHMENT_SIZE_LIMIT } from "../domain/attachment.js";
import { AttachmentRefused } from "../domain/attachment-refused.js";
import type { Author, UserRef } from "../domain/author.js";
import type { Task } from "../domain/task.js";
import { ANN_LEE, BEN_ITO } from "../domain/work.fixtures.js";
import { FilesSpaceLinkRepository } from "../ports/files-space-link-repository.js";
import { startWorkApplication, type WorkApplication } from "../work-application.fixtures.js";
import { AttachmentService } from "./attachment-service.js";
import { FilesSpaceEntries } from "./files-space-entries.js";
import { FilesSpaceEntriesForTests } from "./files-space-entries.fixtures.js";
import { FilesSpaceLinkService } from "./files-space-link-service.js";
import { IdeaService } from "./idea-service.js";
import { InitiativeService } from "./initiative-service.js";
import { TaskService } from "./task-service.js";

let folder: string;
let work: WorkApplication;
let source: FilesSpaceEntriesForTests;
let task: Task;
let links: FilesSpaceLinkService;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "office-files-space-links-"));
});

afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
});

beforeEach(async () => {
  work = await startWorkApplication(folder);
  source = new FilesSpaceEntriesForTests();
  work.app.get(FilesSpaceEntries).register(source);
  links = work.app.get(FilesSpaceLinkService);
  task = await work.app
    .get(TaskService)
    .create(
      { title: "Link the specs", projectId: `project-${randomUUID()}`, priority: "normal" },
      ANN_LEE,
    );
});

afterEach(async () => {
  await work.app.close();
});

function userOf(author: Author): UserRef {
  if (author.kind !== "user" || author.user === null) throw new Error("Not a user.");
  return author.user;
}

describe("Files space links", () => {
  it("links files and folders once each, listed with the Attachments from one read of Files", async () => {
    const owner = { kind: "task", taskId: task.id } as const;
    await work.app
      .get(AttachmentService)
      .addLink(owner, { name: "Board", url: "https://example.com/board" }, ANN_LEE);
    const spec = source.file("spec.md", "# Spec", "docs/spec.md");
    const designs = source.folder("Designs", 3);

    const first = await links.addLinks(owner, [spec, designs, spec], ANN_LEE);
    const again = await links.addLinks(owner, [spec], ANN_LEE);
    source.statesAsked.length = 0;
    const listed = await links.listOf(owner);

    expect(first.added.map(({ name }) => name)).toEqual(["spec.md", "Designs"]);
    expect(again).toMatchObject({ added: [], already: [{ id: first.added[0]?.id }] });
    expect(listed.map(({ kind, name }) => ({ kind, name }))).toEqual([
      { kind: "link", name: "Board" },
      { kind: "files-space-link", name: "spec.md" },
      { kind: "files-space-link", name: "Designs" },
    ]);
    expect(source.statesAsked).toHaveLength(1);
  });

  it("refuses them all, naming each, when one isn't there now", async () => {
    const owner = { kind: "task", taskId: task.id } as const;
    const spec = source.file("spec.md", "# Spec");
    const old = source.file("old.md", "# Old");
    source.setState(old, {
      state: "in-bin",
      filesSpaceName: "Specs",
      kind: "file",
      name: "old.md",
      wasAt: "old.md",
      deleteForGoodAt: new Date("2027-01-01T00:00:00.000Z"),
    });

    await expect(links.addLinks(owner, [spec, old], ANN_LEE)).rejects.toThrow(/old\.md/);
    expect(await work.app.get(FilesSpaceLinkRepository).ofOwner(owner)).toEqual([]);
  });

  it("shows a link whose file is gone by the last name known", async () => {
    const owner = { kind: "task", taskId: task.id } as const;
    const spec = source.file("spec.md", "# Spec");
    await links.addLinks(owner, [spec], ANN_LEE);
    source.setState(spec, { state: "deleted", name: "spec.md" });

    const [link] = await links.listOf(owner);

    expect(link).toMatchObject({
      kind: "files-space-link",
      name: "spec.md",
      link: { state: "deleted" },
    });
  });

  it("moves an Idea's links to the Task it is shaped into", async () => {
    const ideas = work.app.get(IdeaService);
    const idea = await ideas.capture({ title: "Specs", notes: "", projectId: undefined }, ANN_LEE);
    const spec = source.file("spec.md", "# Spec");
    await links.addLinks({ kind: "idea", ideaId: idea.id }, [spec], ANN_LEE);

    const shaped = await ideas.shape(idea.id, task.projectId, ANN_LEE);

    expect(await links.listOf({ kind: "task", taskId: shaped.id })).toMatchObject([
      { kind: "files-space-link", name: "spec.md", owner: { kind: "task", taskId: shaped.id } },
    ]);
    expect(await links.listOf({ kind: "idea", ideaId: idea.id })).toEqual([]);
  });

  it("moves an Idea's links to the Initiative it is shaped into", async () => {
    const idea = await work.app
      .get(IdeaService)
      .capture({ title: "Specs", notes: "", projectId: undefined }, ANN_LEE);
    const designs = source.folder("Designs");
    await links.addLinks({ kind: "idea", ideaId: idea.id }, [designs], ANN_LEE);

    const initiative = await work.app.get(InitiativeService).shape(idea.id, ANN_LEE);

    expect(await links.listOf({ kind: "initiative", initiativeId: initiative.id })).toMatchObject([
      { kind: "files-space-link", name: "Designs" },
    ]);
  });

  it("removes only the user's own links, with their Attachments, all or none", async () => {
    const owner = { kind: "task", taskId: task.id } as const;
    const attachments = work.app.get(AttachmentService);
    const board = await attachments.addLink(
      owner,
      { name: "Board", url: "https://example.com/board" },
      ANN_LEE,
    );
    const {
      added: [mine],
    } = await links.addLinks(owner, [source.file("mine.md", "# Mine")], ANN_LEE);
    const {
      added: [bens],
    } = await links.addLinks(owner, [source.file("bens.md", "# Ben's")], BEN_ITO);
    if (!mine || !bens) throw new Error("Not linked.");

    await expect(attachments.removeAll([mine.id, bens.id], userOf(ANN_LEE))).rejects.toThrow(
      AttachmentRefused,
    );
    expect(await links.listOf(owner)).toHaveLength(3);

    await attachments.removeAll([board.id, mine.id], userOf(ANN_LEE));
    expect((await links.listOf(owner)).map(({ id }) => id)).toEqual([bens.id]);
  });

  it("refuses a removal naming an id that is neither an Attachment nor a link", async () => {
    await expect(
      work.app.get(AttachmentService).removeAll([randomUUID()], userOf(ANN_LEE)),
    ).rejects.toThrow(/not found|no Attachment/i);
  });
});

describe("Attach a copy", () => {
  it("attaches each file as a file Attachment that keeps where it came from", async () => {
    const owner = { kind: "task", taskId: task.id } as const;
    const notes = source.file("notes.md", "# Notes", "docs/notes.md");
    const data = source.file("data.csv", "a,b\n1,2", "data.csv");

    const copies = await links.addCopies(owner, [notes, data], ANN_LEE);

    expect(copies).toMatchObject([
      {
        kind: "document",
        name: "notes.md",
        text: true,
        copiedFrom: {
          filesSpaceId: source.filesSpaceId,
          filesSpaceName: "Specs",
          path: "docs/notes.md",
        },
      },
      { kind: "file", name: "data.csv", mediaType: "text/csv", text: true },
    ]);
    const content = await work.app.get(AttachmentService).contentOf(copies[0]?.id ?? "");
    expect(new TextDecoder().decode(content)).toBe("# Notes");
    expect(await work.app.get(AttachmentService).read(copies[0]?.id ?? "")).toMatchObject({
      copiedFrom: { path: "docs/notes.md" },
    });
  });

  it("refuses a folder, with nothing attached and nothing read", async () => {
    const owner = { kind: "task", taskId: task.id } as const;
    const notes = source.file("notes.md", "# Notes");

    await expect(
      links.addCopies(owner, [notes, source.folder("Designs")], ANN_LEE),
    ).rejects.toThrow(/folder/);
    expect(source.opened).toEqual([]);
    expect(await links.listOf(owner)).toEqual([]);
  });

  it("refuses a file past the size limit before reading it", async () => {
    const big = source.file("big.bin", "x");
    source.setSize(big, ATTACHMENT_SIZE_LIMIT + 1);

    await expect(
      links.addCopies({ kind: "task", taskId: task.id }, [big], ANN_LEE),
    ).rejects.toThrow(AttachmentRefused);
    expect(source.opened).toEqual([]);
  });

  it("removes the copies kept when a later one fails", async () => {
    const owner = { kind: "task", taskId: task.id } as const;
    const failing = source.file("b.md", "# B");
    source.failingOpens.add(failing.entryId);

    await expect(
      links.addCopies(owner, [source.file("a.md", "# A"), failing], ANN_LEE),
    ).rejects.toThrow(/storage failed/);
    expect(await links.listOf(owner)).toEqual([]);
  });
});
