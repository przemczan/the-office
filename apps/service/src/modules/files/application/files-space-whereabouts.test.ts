import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ANN, filesTestbed } from "./files-application.fixtures.js";
import { FilesSpaceWhereabouts } from "./files-space-whereabouts.js";

async function setup() {
  const files = filesTestbed();
  const { filesSpace } = await files.addLocal("Docs", "/data/docs", (disk) => {
    disk.putFile("guides/deep/setup.md", "# Setup");
    disk.putFile("notes.txt", "notes");
  });
  const { filesSpace: archive } = await files.addLocal("Archive", "/data/archive");
  const idOf = (path: string): string => files.index.atPath(filesSpace.id, path)?.id ?? "";
  const whereabouts = new FilesSpaceWhereabouts(files.index, files.bin);
  return { files, filesSpace, archive, idOf, whereabouts };
}

describe("FilesSpaceWhereabouts", () => {
  it("finds an entry in whichever Files space holds it, after a move between two", async () => {
    const { files, filesSpace, archive, idOf, whereabouts } = await setup();
    const notesId = idOf("notes.txt");

    expect(await whereabouts.of(notesId)).toMatchObject({
      state: "there",
      entry: { filesSpaceId: filesSpace.id, path: "notes.txt" },
    });

    await files.transfers.move(
      {
        filesSpaceId: filesSpace.id,
        entryId: notesId,
        toFilesSpaceId: archive.id,
        toFolderId: null,
        onClash: "ask",
      },
      ANN,
    );

    expect(await whereabouts.of(notesId)).toMatchObject({
      state: "there",
      entry: { id: notesId, filesSpaceId: archive.id, path: "notes.txt" },
    });
  });

  it("finds a deleted folder and what was below it in the bin, then neither once deleted for good", async () => {
    const { files, filesSpace, idOf, whereabouts } = await setup();
    const guidesId = idOf("guides");
    const setupId = idOf("guides/deep/setup.md");
    const item = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: guidesId },
      ANN,
    );

    expect(await whereabouts.of(guidesId)).toEqual({
      state: "in-bin",
      item,
      kind: "folder",
      name: "guides",
      wasAt: "guides",
    });
    expect(await whereabouts.of(setupId)).toEqual({
      state: "in-bin",
      item,
      kind: "file",
      name: "setup.md",
      wasAt: "guides/deep/setup.md",
    });

    await files.binService.deleteForGood(filesSpace.id, [item.id], ANN);

    expect(await whereabouts.of(guidesId)).toEqual({ state: "gone" });
    expect(await whereabouts.of(setupId)).toEqual({ state: "gone" });
    expect(await whereabouts.of(randomUUID())).toEqual({ state: "gone" });
  });

  it("answers the newest bin item when several hold one entry: a deleted file's, not its version's", async () => {
    const { files, filesSpace, idOf, whereabouts } = await setup();
    const notesId = idOf("notes.txt");
    await files.files.writeFile(
      {
        filesSpaceId: filesSpace.id,
        folderId: null,
        name: "notes.txt",
        content: "new",
        onClash: "replace",
      },
      ANN,
    );
    await files.schedule.advanceBy(1000);
    const deleted = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: notesId },
      ANN,
    );

    expect(await files.bin.count(filesSpace.id, { kind: "entry", entryId: notesId })).toBe(2);
    expect(await whereabouts.of(notesId)).toMatchObject({
      state: "in-bin",
      item: { id: deleted.id, reason: "deleted" },
    });
  });
});
