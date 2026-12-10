import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ANN, filesTestbed } from "./files-application.fixtures.js";

async function setup() {
  const files = filesTestbed();
  const { filesSpace } = await files.addLocal("Docs", "/data/docs", (disk) => {
    disk.putFile("guides/deep/setup.md", "# Setup");
    disk.putFile("notes.txt", "notes");
  });
  const { filesSpace: archive } = await files.addLocal("Archive", "/data/archive");
  const idOf = (path: string): string => files.index.atPath(filesSpace.id, path)?.id ?? "";
  const at = (path: string) => ({ filesSpaceId: filesSpace.id, entryId: idOf(path) });
  return { files, filesSpace, archive, idOf, at };
}

describe("FilesSpaceLinkStates", () => {
  it("shows a file and a folder there, in the order asked, a folder with its item count", async () => {
    const { files, at } = await setup();

    const [notes, guides] = await files.linkStates.of([at("notes.txt"), at("guides")]);

    expect(notes).toMatchObject({
      state: "there",
      filesSpaceName: "Docs",
      entry: { name: "notes.txt", path: "notes.txt", kind: "file", itemCount: null },
    });
    expect(guides).toMatchObject({
      state: "there",
      filesSpaceName: "Docs",
      entry: { name: "guides", kind: "folder", itemCount: 1 },
    });
    expect(await files.linkStates.of([])).toEqual([]);
  });

  it("follows a file moved to another Files space by its id", async () => {
    const { files, filesSpace, archive, at } = await setup();
    const address = at("notes.txt");
    await files.transfers.move(
      {
        filesSpaceId: filesSpace.id,
        entryId: address.entryId,
        toFilesSpaceId: archive.id,
        toFolderId: null,
        onClash: "ask",
      },
      ANN,
    );

    expect(await files.linkStates.of([address])).toMatchObject([
      { state: "there", filesSpaceName: "Archive", entry: { filesSpaceId: archive.id } },
    ]);
  });

  it("shows a deleted folder and a file below it in the bin, with the day it is deleted for good", async () => {
    const { files, filesSpace, at } = await setup();
    const guides = at("guides");
    const setupMd = at("guides/deep/setup.md");
    const item = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: guides.entryId },
      ANN,
    );

    expect(await files.linkStates.of([guides, setupMd])).toEqual([
      {
        state: "in-bin",
        filesSpaceName: "Docs",
        kind: "folder",
        name: "guides",
        wasAt: "guides",
        deleteForGoodAt: item.deleteForGoodAt,
      },
      {
        state: "in-bin",
        filesSpaceName: "Docs",
        kind: "file",
        name: "setup.md",
        wasAt: "guides/deep/setup.md",
        deleteForGoodAt: item.deleteForGoodAt,
      },
    ]);

    await files.binService.deleteForGood(filesSpace.id, [item.id], ANN);

    expect(await files.linkStates.of([guides, setupMd])).toEqual([
      { state: "deleted", name: "guides" },
      { state: "deleted", name: "setup.md" },
    ]);
  });

  it("shows Gone for an id no Files space nor bin knows, and Files space removed for a removed one", async () => {
    const { files, filesSpace, archive } = await setup();
    const gone = { filesSpaceId: filesSpace.id, entryId: randomUUID() };
    const removed = { filesSpaceId: randomUUID(), entryId: randomUUID() };
    const inArchive = { filesSpaceId: archive.id, entryId: randomUUID() };
    await files.filesSpaces.remove(archive.id, ANN);

    expect(await files.linkStates.of([gone, removed, inArchive])).toEqual([
      { state: "gone", name: null },
      { state: "files-space-removed" },
      { state: "files-space-removed" },
    ]);
  });

  it("shows Unreachable with the error while its Files space is Unreachable", async () => {
    const { files, filesSpace, at } = await setup();
    const unreachable = { error: "The disk went away.", since: new Date("2003-04-05T09:00:00Z") };
    files.repository.filesSpaces.set(filesSpace.id, { ...filesSpace, unreachable });

    expect(
      await files.linkStates.of([at("notes.txt"), { ...at("notes.txt"), entryId: randomUUID() }]),
    ).toEqual([
      { state: "unreachable", filesSpaceName: "Docs", unreachable },
      { state: "unreachable", filesSpaceName: "Docs", unreachable },
    ]);
  });
});
