import { describe, expect, it, vi } from "vitest";
import {
  FilesSpaceEntryCopied,
  FilesSpaceEntryMoved,
  FilesSpaceEntryRenamed,
  FilesSpaceTransferProgressed,
} from "../domain/files-space-events.js";
import {
  FilesSpaceChangedSinceRead,
  FilesSpaceNameTaken,
  FilesSpaceRefused,
} from "../domain/files-space-refused.js";
import { StorageFailure } from "../domain/storage-failure.js";
import { ANN, eventLike, filesTestbed, type FilesTestbed } from "./files-application.fixtures.js";

const TRANSFER_ID = "6f1c1c39-5ad5-4b8a-9d55-2f0a4f1b2c3d";

async function docsSpace(files: FilesTestbed) {
  return files.addLocal("Docs", "/data/docs", (disk) => {
    disk.putFile("guides/setup.md", "# Setup");
    disk.putFile("guides/deep/notes.txt", "notes");
    disk.putFile("readme.txt", "read me");
    disk.putFolder("archive");
  });
}

function idAt(files: FilesTestbed, filesSpaceId: string, path: string): string {
  const entry = files.index.atPath(filesSpaceId, path);
  if (entry === undefined) throw new Error(`Nothing indexed at ${path}.`);
  return entry.id;
}

describe("FilesSpaceTransfers within one Files space", () => {
  it("moves a folder, keeping its id and the ids below it, and records the move", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await docsSpace(files);
    const guides = idAt(files, filesSpace.id, "guides");
    const notes = idAt(files, filesSpace.id, "guides/deep/notes.txt");
    const archive = idAt(files, filesSpace.id, "archive");

    const moved = await files.transfers.move(
      { filesSpaceId: filesSpace.id, entryId: guides, toFolderId: archive, onClash: "ask" },
      ANN,
    );

    expect(moved).toMatchObject({ id: guides, path: "archive/guides" });
    expect(storage.textAt("archive/guides/deep/notes.txt")).toBe("notes");
    expect(storage.things.has("guides")).toBe(false);
    expect(files.index.atPath(filesSpace.id, "archive/guides/deep/notes.txt")?.id).toBe(notes);
    expect(files.index.atPath(filesSpace.id, "guides")).toBeUndefined();
    expect(files.history.entries.at(-1)).toMatchObject({
      change: "move",
      entryId: guides,
      path: "guides",
      toPath: "archive/guides",
      detail: { folderId: idAt(files, filesSpace.id, ""), toFolderId: archive },
    });
    expect(files.published).toContainEqual(
      eventLike(
        new FilesSpaceEntryMoved(
          filesSpace.id,
          guides,
          "guides",
          filesSpace.id,
          "archive/guides",
          ANN,
        ),
      ),
    );
  });

  it("renames in its folder, a change of case alone too, keeping the id", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await docsSpace(files);
    const readme = idAt(files, filesSpace.id, "readme.txt");

    await files.transfers.move(
      {
        filesSpaceId: filesSpace.id,
        entryId: readme,
        toFolderId: null,
        name: "about.txt",
        onClash: "ask",
      },
      ANN,
    );
    const renamed = await files.transfers.move(
      {
        filesSpaceId: filesSpace.id,
        entryId: readme,
        toFolderId: null,
        name: "ABOUT.txt",
        onClash: "ask",
      },
      ANN,
    );

    expect(renamed).toMatchObject({ id: readme, path: "ABOUT.txt" });
    expect(storage.textAt("ABOUT.txt")).toBe("read me");
    expect(files.history.entries.slice(-2).map(({ change, toPath }) => [change, toPath])).toEqual([
      ["rename", "about.txt"],
      ["rename", "ABOUT.txt"],
    ]);
    expect(files.published).toContainEqual(
      eventLike(new FilesSpaceEntryRenamed(filesSpace.id, readme, "about.txt", "ABOUT.txt", ANN)),
    );
  });

  it("does nothing for a move onto its own place", async () => {
    const files = filesTestbed();
    const { filesSpace } = await docsSpace(files);
    const readme = idAt(files, filesSpace.id, "readme.txt");
    const recorded = files.history.entries.length;

    const answer = await files.transfers.move(
      { filesSpaceId: filesSpace.id, entryId: readme, toFolderId: null, onClash: "ask" },
      ANN,
    );

    expect(answer).toMatchObject({ id: readme, path: "readme.txt" });
    expect(files.history.entries).toHaveLength(recorded);
  });

  it("copies a folder under new ids, and sends its progress", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await docsSpace(files);
    const guides = idAt(files, filesSpace.id, "guides");
    const notes = idAt(files, filesSpace.id, "guides/deep/notes.txt");

    const copy = await files.transfers.copy(
      { filesSpaceId: filesSpace.id, entryId: guides, toFolderId: null, onClash: "keep-both" },
      ANN,
    );

    expect(copy).toMatchObject({ path: "guides (2)" });
    expect(copy?.id).not.toBe(guides);
    expect(storage.textAt("guides (2)/deep/notes.txt")).toBe("notes");
    expect(storage.textAt("guides/deep/notes.txt")).toBe("notes");
    const copiedNotes = files.index.atPath(filesSpace.id, "guides (2)/deep/notes.txt");
    expect(copiedNotes?.id).toBeDefined();
    expect(copiedNotes?.id).not.toBe(notes);
    const root = idAt(files, filesSpace.id, "");
    expect(files.history.entries.at(-1)).toMatchObject({
      change: "copy",
      detail: { copyEntryId: copy?.id, folderId: root, toFolderId: root },
    });
    expect(files.published).toContainEqual(
      eventLike(
        new FilesSpaceEntryCopied(
          filesSpace.id,
          guides,
          "guides",
          filesSpace.id,
          copy?.id ?? "",
          "guides (2)",
          ANN,
        ),
      ),
    );
  });

  it("asks on a name already there, then Replaces into the bin, Keeps both or Skips", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs", (disk) => {
      disk.putFile("a/report.txt", "new");
      disk.putFile("b/report.txt", "old");
      disk.putFile("a/plan.txt", "plan");
      disk.putFile("a/list.txt", "list");
    });
    const b = idAt(files, filesSpace.id, "b");
    const oldReport = idAt(files, filesSpace.id, "b/report.txt");
    const report = idAt(files, filesSpace.id, "a/report.txt");
    const move = (entryId: string, onClash: "ask" | "replace" | "keep-both" | "skip") =>
      files.transfers.move({ filesSpaceId: filesSpace.id, entryId, toFolderId: b, onClash }, ANN);

    await expect(move(report, "ask")).rejects.toBeInstanceOf(FilesSpaceNameTaken);
    const replaced = await move(report, "replace");

    expect(replaced).toMatchObject({ id: report, path: "b/report.txt" });
    expect(storage.textAt("b/report.txt")).toBe("new");
    expect([...files.bin.items.values()]).toEqual([
      expect.objectContaining({ entryId: oldReport, wasAt: "b/report.txt", reason: "replaced" }),
    ]);

    storage.putFile("a/report.txt", "again");
    await files.filesSpaceIndex.rescan(filesSpace.id, ANN);
    const another = idAt(files, filesSpace.id, "a/report.txt");
    expect(await move(another, "skip")).toBeNull();
    expect(storage.textAt("a/report.txt")).toBe("again");
    expect(await move(another, "keep-both")).toMatchObject({
      id: another,
      path: "b/report (2).txt",
    });
  });

  it("refuses a folder into itself or below it", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await docsSpace(files);
    const guides = idAt(files, filesSpace.id, "guides");
    const deep = idAt(files, filesSpace.id, "guides/deep");

    for (const toFolderId of [guides, deep]) {
      await expect(
        files.transfers.move(
          { filesSpaceId: filesSpace.id, entryId: guides, toFolderId, onClash: "ask" },
          ANN,
        ),
      ).rejects.toThrow("can't go into itself or a folder below it");
    }
    await expect(
      files.transfers.copy(
        { filesSpaceId: filesSpace.id, entryId: guides, toFolderId: deep, onClash: "ask" },
        ANN,
      ),
    ).rejects.toBeInstanceOf(FilesSpaceRefused);
    expect(storage.textAt("guides/deep/notes.txt")).toBe("notes");
  });

  it("refuses a name written outside The Office that breaks the rule until it is renamed", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs", (disk) => {
      disk.putFile("what?.txt", "odd");
      disk.putFolder("archive");
    });
    const odd = idAt(files, filesSpace.id, "what?.txt");
    const archive = idAt(files, filesSpace.id, "archive");

    await expect(
      files.transfers.move(
        { filesSpaceId: filesSpace.id, entryId: odd, toFolderId: archive, onClash: "ask" },
        ANN,
      ),
    ).rejects.toThrow("rename it before moving or copying it");
    await files.transfers.move(
      {
        filesSpaceId: filesSpace.id,
        entryId: odd,
        toFolderId: archive,
        name: "what.txt",
        onClash: "ask",
      },
      ANN,
    );

    expect(storage.textAt("archive/what.txt")).toBe("odd");
  });

  it("refuses a move of a file that changed since its change tag was read", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await docsSpace(files);
    const readme = idAt(files, filesSpace.id, "readme.txt");
    const archive = idAt(files, filesSpace.id, "archive");
    const changeTag = (await storage.stat("readme.txt"))?.changeTag ?? "";
    storage.putFile("readme.txt", "changed meanwhile");

    await expect(
      files.transfers.move(
        {
          filesSpaceId: filesSpace.id,
          entryId: readme,
          toFolderId: archive,
          onClash: "ask",
          changeTag,
        },
        ANN,
      ),
    ).rejects.toBeInstanceOf(FilesSpaceChangedSinceRead);
    expect(storage.textAt("readme.txt")).toBe("changed meanwhile");
  });
});

describe("FilesSpaceTransfers between two Files spaces", () => {
  it("moves a folder file by file, keeping its ids, and deletes the source last", async () => {
    const files = filesTestbed();
    const { filesSpace: docs, storage: docsDisk } = await docsSpace(files);
    const { filesSpace: archive, storage: archiveDisk } = await files.addLocal(
      "Archive",
      "/data/archive",
    );
    const guides = idAt(files, docs.id, "guides");
    const notes = idAt(files, docs.id, "guides/deep/notes.txt");

    const moved = await files.transfers.move(
      {
        filesSpaceId: docs.id,
        entryId: guides,
        toFilesSpaceId: archive.id,
        toFolderId: null,
        onClash: "ask",
        transferId: TRANSFER_ID,
      },
      ANN,
    );

    expect(moved).toMatchObject({ id: guides, filesSpaceId: archive.id, path: "guides" });
    expect(archiveDisk.textAt("guides/deep/notes.txt")).toBe("notes");
    expect(archiveDisk.textAt("guides/setup.md")).toBe("# Setup");
    expect(docsDisk.things.has("guides")).toBe(false);
    expect(files.index.atPath(archive.id, "guides/deep/notes.txt")?.id).toBe(notes);
    expect(files.index.atPath(docs.id, "guides")).toBeUndefined();
    expect(files.history.entries.at(-1)).toMatchObject({
      filesSpaceId: docs.id,
      change: "move",
      entryId: guides,
      toPath: "guides",
      detail: {
        folderId: idAt(files, docs.id, ""),
        toFolderId: idAt(files, archive.id, ""),
        toFilesSpaceId: archive.id,
        toFilesSpaceName: "Archive",
      },
    });
    const progress = files.published.filter(
      (event): event is FilesSpaceTransferProgressed =>
        event instanceof FilesSpaceTransferProgressed,
    );
    expect(progress.at(-1)).toMatchObject({
      transferId: TRANSFER_ID,
      filesSpaceId: docs.id,
      files: { done: 2, total: 2 },
      bytes: { done: 12, total: 12 },
    });
  });

  it("moves a file keeping its id, and copies one under a new id", async () => {
    const files = filesTestbed();
    const { filesSpace: docs, storage: docsDisk } = await docsSpace(files);
    const { filesSpace: archive, storage: archiveDisk } = await files.addLocal(
      "Archive",
      "/data/archive",
      (disk) => disk.putFolder("old"),
    );
    const old = idAt(files, archive.id, "old");
    const readme = idAt(files, docs.id, "readme.txt");
    const setup = idAt(files, docs.id, "guides/setup.md");

    const copy = await files.transfers.copy(
      {
        filesSpaceId: docs.id,
        entryId: setup,
        toFilesSpaceId: archive.id,
        toFolderId: old,
        onClash: "ask",
      },
      ANN,
    );
    const moved = await files.transfers.move(
      {
        filesSpaceId: docs.id,
        entryId: readme,
        toFilesSpaceId: archive.id,
        toFolderId: old,
        onClash: "ask",
      },
      ANN,
    );

    expect(copy).toMatchObject({ filesSpaceId: archive.id, path: "old/setup.md" });
    expect(copy?.id).not.toBe(setup);
    expect(docsDisk.textAt("guides/setup.md")).toBe("# Setup");
    expect(moved).toMatchObject({ id: readme, filesSpaceId: archive.id, path: "old/readme.txt" });
    expect(archiveDisk.textAt("old/readme.txt")).toBe("read me");
    expect(docsDisk.things.has("readme.txt")).toBe(false);
  });

  it("Replaces a file there on a move into the other Files space's bin", async () => {
    const files = filesTestbed();
    const { filesSpace: docs } = await docsSpace(files);
    const { filesSpace: archive, storage: archiveDisk } = await files.addLocal(
      "Archive",
      "/data/archive",
      (disk) => disk.putFile("readme.txt", "older"),
    );
    const older = idAt(files, archive.id, "readme.txt");
    const readme = idAt(files, docs.id, "readme.txt");

    await files.transfers.move(
      {
        filesSpaceId: docs.id,
        entryId: readme,
        toFilesSpaceId: archive.id,
        toFolderId: null,
        onClash: "replace",
      },
      ANN,
    );

    expect(archiveDisk.textAt("readme.txt")).toBe("read me");
    expect(files.index.atPath(archive.id, "readme.txt")?.id).toBe(readme);
    expect([...files.bin.items.values()]).toEqual([
      expect.objectContaining({ filesSpaceId: archive.id, entryId: older, reason: "replaced" }),
    ]);
  });

  it.each([
    ["move", "completeWrite"],
    ["move", "writePart"],
    ["copy", "completeWrite"],
    ["copy", "writePart"],
  ] as const)("leaves the file a %s would replace when %s fails", async (transfer, step) => {
    const files = filesTestbed();
    const { filesSpace, storage } = await docsSpace(files);
    const { filesSpace: cloud, storage: target } = await files.addLocal(
      "Cloud",
      "/data/cloud",
      (disk) => disk.putFile("readme.txt", "theirs"),
    );
    const theirs = idAt(files, cloud.id, "readme.txt");
    vi.spyOn(target, step).mockRejectedValueOnce(new StorageFailure("full", "No space left."));

    await expect(
      files.transfers[transfer](
        {
          filesSpaceId: filesSpace.id,
          entryId: idAt(files, filesSpace.id, "readme.txt"),
          toFilesSpaceId: cloud.id,
          toFolderId: null,
          onClash: "replace",
        },
        ANN,
      ),
    ).rejects.toThrow("Cloud is full");

    expect(target.textAt("readme.txt")).toBe("theirs");
    expect(idAt(files, cloud.id, "readme.txt")).toBe(theirs);
    expect(storage.textAt("readme.txt")).toBe("read me");
    expect(files.bin.items.size).toBe(0);
    expect(target.unfinishedWrites).toBe(0);
  });
});
