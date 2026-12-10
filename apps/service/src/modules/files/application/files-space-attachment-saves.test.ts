import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { FilesSpaceNameTaken } from "../domain/files-space-refused.js";
import { UPLOAD_PART_BYTES } from "../domain/upload.js";
import { inParts } from "./files-space-attachment-saves.js";
import { ANN, filesTestbed } from "./files-application.fixtures.js";

async function setup() {
  const files = filesTestbed();
  const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs", (disk) => {
    disk.putFile("brief.md", "old");
  });
  files.attachments.files.set("attachment-1", {
    name: "brief.md",
    mediaType: "text/markdown",
    content: "# New brief",
  });
  files.attachments.links.set("attachment-link", "The design board");
  return { files, filesSpace, storage };
}

describe("FilesSpaceAttachmentSaves", () => {
  it("saves a file Attachment under its name as an upload, a name already there answered", async () => {
    const { files, filesSpace } = await setup();
    const given = { attachmentId: "attachment-1", filesSpaceId: filesSpace.id, folderId: null };

    await expect(files.attachmentSaves.save({ ...given, onClash: "ask" }, ANN)).rejects.toThrow(
      FilesSpaceNameTaken,
    );
    expect(await files.attachmentSaves.save({ ...given, onClash: "skip" }, ANN)).toBeNull();
    const kept = await files.attachmentSaves.save({ ...given, onClash: "keep-both" }, ANN);

    expect(kept).toMatchObject({ name: "brief (2).md", size: 11 });
    expect(files.history.entries.at(-1)).toMatchObject({ change: "upload", path: "brief (2).md" });
  });

  it("refuses a link Attachment and one that isn't there, in words", async () => {
    const { files, filesSpace } = await setup();
    const given = { filesSpaceId: filesSpace.id, folderId: null, onClash: "ask" } as const;

    await expect(
      files.attachmentSaves.save({ ...given, attachmentId: "attachment-link" }, ANN),
    ).rejects.toThrow("The design board is a link, not a file.");
    await expect(
      files.attachmentSaves.save({ ...given, attachmentId: "attachment-gone" }, ANN),
    ).rejects.toThrow('There is no Attachment "attachment-gone".');
  });
});

describe("inParts", () => {
  it("cuts a stream into whole parts and a last one, refusing a size that differs", async () => {
    const size = UPLOAD_PART_BYTES + 10;
    const chunks = [Buffer.alloc(7, 1), Buffer.alloc(UPLOAD_PART_BYTES, 2), Buffer.alloc(3, 3)];
    const parts: number[] = [];
    for await (const part of inParts(Readable.from(chunks), size, "big.bin")) {
      parts.push(part.byteLength);
    }

    expect(parts).toEqual([UPLOAD_PART_BYTES, 10]);
    await expect(async () => {
      for await (const part of inParts(Readable.from([Buffer.alloc(4)]), 5, "short.bin")) {
        expect(part).toBeDefined();
      }
    }).rejects.toThrow("short.bin changed while it was saved; save it again.");
  });
});
