import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AttachmentRefused } from "../domain/attachment-refused.js";
import { ANN_LEE } from "../domain/work.fixtures.js";
import { startWorkApplication, type WorkApplication } from "../work-application.fixtures.js";
import { AttachmentReadings } from "./attachment-readings.js";
import { AttachmentService } from "./attachment-service.js";
import { FilesSpaceEntriesForTests } from "./files-space-entries.fixtures.js";
import { FilesSpaceEntries } from "./files-space-entries.js";
import { FilesSpaceLinkService } from "./files-space-link-service.js";
import { IdeaService } from "./idea-service.js";

let folder: string;
let work: WorkApplication;
let source: FilesSpaceEntriesForTests;
let readings: AttachmentReadings;
let attachments: AttachmentService;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "office-attachment-readings-"));
  work = await startWorkApplication(folder);
  source = new FilesSpaceEntriesForTests();
  work.app.get(FilesSpaceEntries).register(source);
  readings = work.app.get(AttachmentReadings);
  attachments = work.app.get(AttachmentService);
});

afterAll(async () => {
  await work.app.close();
  await rm(folder, { recursive: true, force: true });
});

async function anIdea() {
  const { id } = await work.app
    .get(IdeaService)
    .capture({ title: "Export", notes: "", projectId: undefined }, ANN_LEE);
  return { kind: "idea", ideaId: id } as const;
}

const aFile = (name: string, mediaType: string, content: string | Uint8Array) => ({
  name,
  mediaType,
  content: typeof content === "string" ? Buffer.from(content) : content,
});

describe("AttachmentReadings", () => {
  it("lists a file, a link with its address and a Files space link by its name alone", async () => {
    const owner = await anIdea();
    await attachments.addFile(owner, aFile("notes.md", "text/markdown", "# Notes"), ANN_LEE);
    await attachments.addLink(owner, { name: "Board", url: "https://example.com/b" }, ANN_LEE);
    const secret = source.file("spec.md", "# Spec", "private/spec.md");
    await work.app.get(FilesSpaceLinkService).addLinks(owner, [secret], ANN_LEE);

    const listed = await readings.listOf(owner);

    const none = { mediaType: null, size: null, address: null };
    const any = { id: expect.any(String) as string, owner, addedAt: expect.any(Date) as Date };
    expect(listed).toEqual([
      { ...any, ...none, kind: "document", name: "notes.md", mediaType: "text/markdown", size: 7 },
      { ...any, ...none, kind: "link", name: "Board", address: "https://example.com/b" },
      { ...any, ...none, kind: "files-space-link", name: "spec.md" },
    ]);
    const link = listed[2];
    await expect(readings.find(link?.id ?? "")).resolves.toEqual(link);

    source.setState(secret, { state: "files-space-removed" });
    await expect(readings.find(link?.id ?? "")).resolves.toMatchObject({
      name: "A file or folder of a Files space",
    });
  });

  it("reads a text in parts, and has none for an image; a link is refused", async () => {
    const owner = await anIdea();
    const notes = aFile("notes.txt", "text/plain", "one\ntwo");
    const text = await attachments.addFile(owner, notes, ANN_LEE);
    const picture = aFile("shot.png", "image/png", new Uint8Array([137, 80, 0]));
    const image = await attachments.addFile(owner, picture, ANN_LEE);
    const link = await attachments.addLink(owner, { name: "", url: "https://a.com" }, ANN_LEE);

    await expect(readings.text(text.id, undefined, 0, 4)).resolves.toEqual({
      text: "one\n",
      next: 4,
    });
    await expect(readings.text(text.id, undefined, 4, 4)).resolves.toEqual({
      text: "two",
      next: null,
    });
    await expect(readings.text(text.id, "a.txt", 0, 4)).resolves.toBeUndefined();
    await expect(readings.text(image.id, undefined, 0, 4)).resolves.toBeUndefined();
    await expect(readings.zipFiles(text.id)).resolves.toBeUndefined();
    await expect(readings.bytes(image.id)).resolves.toEqual(Buffer.from([137, 80, 0]));
    await expect(readings.text(link.id, undefined, 0, 4)).rejects.toThrow(AttachmentRefused);
  });

  it("answers an image sent in a chat as an unknown Attachment", async () => {
    const image = await attachments.addFile(
      { kind: "thread", threadId: randomUUID() },
      aFile("shot.png", "image/png", new Uint8Array([137, 80, 0])),
      ANN_LEE,
    );
    await expect(readings.find(image.id)).resolves.toBeUndefined();
    await expect(readings.find(randomUUID())).resolves.toBeUndefined();
  });
});
