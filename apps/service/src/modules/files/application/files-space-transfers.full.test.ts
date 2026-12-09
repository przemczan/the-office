import { describe, expect, it } from "vitest";
import { FilesSpaceRefusedAsFull } from "../domain/files-space-events.js";
import { FilesSpaceFull } from "../domain/files-space-refused.js";
import { StorageFailure } from "../domain/storage-failure.js";
import type { FilesSpaceStorageForTests } from "../ports/files-ports.fixtures.js";
import { ANN, filesTestbed, type FilesTestbed } from "./files-application.fixtures.js";

async function twoSpaces(files: FilesTestbed) {
  const docs = await files.addLocal("Docs", "/data/docs", (disk) => {
    disk.putFile("guides/a.txt", "first");
    disk.putFile("guides/b.txt", "second");
    disk.putFile("guides/deep/c.txt", "third");
  });
  const archive = await files.addLocal("Archive", "/data/archive");
  const guides = files.index.atPath(docs.filesSpace.id, "guides")?.id ?? "";
  return { docs, archive, guides };
}

/** Leaves out The Office's own folder, which the connection check made. */
function outsideOfficeFolder(path: string): boolean {
  return path !== ".office" && !path.startsWith(".office/");
}

/** The storage completes `writes` writes, then refuses every later one as full. */
function fullAfter(storage: FilesSpaceStorageForTests, writes: number): void {
  let completed = 0;
  const completeWrite = storage.completeWrite.bind(storage);
  storage.completeWrite = (token) => {
    completed += 1;
    if (completed > writes) {
      return Promise.reject(new StorageFailure("full", "No space left on device."));
    }
    return completeWrite(token);
  };
}

describe("FilesSpaceTransfers failing halfway", () => {
  it("leaves the source whole and removes what it copied when the target fills mid-move", async () => {
    const files = filesTestbed();
    const { docs, archive, guides } = await twoSpaces(files);
    fullAfter(archive.storage, 1);
    const recorded = files.history.entries.length;

    await expect(
      files.transfers.move(
        {
          filesSpaceId: docs.filesSpace.id,
          entryId: guides,
          toFilesSpaceId: archive.filesSpace.id,
          toFolderId: null,
          onClash: "ask",
        },
        ANN,
      ),
    ).rejects.toThrow(FilesSpaceFull);

    expect(docs.storage.textAt("guides/a.txt")).toBe("first");
    expect(docs.storage.textAt("guides/b.txt")).toBe("second");
    expect(docs.storage.textAt("guides/deep/c.txt")).toBe("third");
    expect([...archive.storage.things.keys()].filter(outsideOfficeFolder)).toEqual([""]);
    expect(archive.storage.unfinishedWrites).toBe(0);
    expect(files.index.atPath(docs.filesSpace.id, "guides")?.id).toBe(guides);
    expect(files.history.entries).toHaveLength(recorded);
    expect(files.published.at(-1)).toBeInstanceOf(FilesSpaceRefusedAsFull);
    expect(files.published.at(-1)).toMatchObject({ filesSpaceId: archive.filesSpace.id });
  });

  it("removes a copy whose source delete failed, so a moved file stays where it was", async () => {
    const files = filesTestbed();
    const { docs, archive } = await twoSpaces(files);
    const a = files.index.atPath(docs.filesSpace.id, "guides/a.txt")?.id ?? "";
    docs.storage.delete = () =>
      Promise.reject(new StorageFailure("refused-by-the-storage", "Read-only file system."));

    await expect(
      files.transfers.move(
        {
          filesSpaceId: docs.filesSpace.id,
          entryId: a,
          toFilesSpaceId: archive.filesSpace.id,
          toFolderId: null,
          onClash: "ask",
        },
        ANN,
      ),
    ).rejects.toThrow("Docs: Read-only file system.");

    expect(docs.storage.textAt("guides/a.txt")).toBe("first");
    expect(archive.storage.things.has("a.txt")).toBe(false);
  });

  it("removes a copy whose written size isn't the source's", async () => {
    const files = filesTestbed();
    const { docs, archive, guides } = await twoSpaces(files);
    const stat = archive.storage.stat.bind(archive.storage);
    archive.storage.stat = async (path) => {
      const found = await stat(path);
      return path === "guides/b.txt" && found !== undefined ? { ...found, size: 1 } : found;
    };

    await expect(
      files.transfers.copy(
        {
          filesSpaceId: docs.filesSpace.id,
          entryId: guides,
          toFilesSpaceId: archive.filesSpace.id,
          toFolderId: null,
          onClash: "ask",
        },
        ANN,
      ),
    ).rejects.toThrow("holds 1 bytes, not its 6");

    expect([...archive.storage.things.keys()].filter(outsideOfficeFolder)).toEqual([""]);
    expect(docs.storage.textAt("guides/b.txt")).toBe("second");
  });
});
