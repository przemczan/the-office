import { describe, expect, it } from "vitest";
import { FilesSpaceFolderChanged } from "../domain/files-space-events.js";
import { FilesSpaceNotFound, FilesSpaceRefused } from "../domain/files-space-refused.js";
import { FilesSpaceStorageFailure } from "../domain/files-space-storage-failure.js";
import { StorageFailure } from "../domain/storage-failure.js";
import { ANN, filesTestbed } from "./files-application.fixtures.js";

describe("FilesSpaceIndex, beyond the main cases", () => {
  it("reads a listing page after page, and a folder's entries a page at a time, folders first", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs", (disk) => {
      disk.pageSize = 2;
      for (const name of ["c.txt", "a.txt", "B.txt", "e.txt"]) disk.putFile(name, name);
      disk.putFolder("z-folder");
    });
    storage.pageSize = 2;

    const first = await files.filesSpaceIndex.folderPage(filesSpace.id, null, undefined, 3);
    const second = await files.filesSpaceIndex.folderPage(
      filesSpace.id,
      null,
      first.next ?? undefined,
      3,
    );

    expect(first.entries.map(({ name }) => name)).toEqual(["z-folder", "a.txt", "B.txt"]);
    expect(second.entries.map(({ name }) => name)).toEqual(["c.txt", "e.txt"]);
    expect(second.next).toBeNull();
    expect(first.ancestors).toEqual([]);
    await expect(
      files.filesSpaceIndex.folderPage(filesSpace.id, null, "not-a-cursor"),
    ).rejects.toBeInstanceOf(FilesSpaceRefused);
  });

  it("answers a folder's ancestors from the root down", async () => {
    const files = filesTestbed();
    const { filesSpace } = await files.addLocal("Docs", "/data/docs", (disk) => {
      disk.putFile("a/b/c.txt", "c");
    });
    const b = files.index.atPath(filesSpace.id, "a/b");

    const page = await files.filesSpaceIndex.folderPage(filesSpace.id, b?.id ?? null);

    expect(page.ancestors.map(({ path }) => path)).toEqual(["", "a"]);
    expect(page.entries.map(({ name }) => name)).toEqual(["c.txt"]);
  });

  it("drops a folder gone from the storage, with all below it, and answers it as not found", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs", (disk) => {
      disk.putFile("old/a.txt", "a");
    });
    const old = files.index.atPath(filesSpace.id, "old");
    const root = await files.index.root(filesSpace.id);
    storage.drop("old");

    await expect(
      files.filesSpaceIndex.folderPage(filesSpace.id, old?.id ?? null),
    ).rejects.toBeInstanceOf(FilesSpaceNotFound);
    expect(files.index.atPath(filesSpace.id, "old/a.txt")).toBeUndefined();
    expect(files.published.at(-1)).toBeInstanceOf(FilesSpaceFolderChanged);
    expect(files.published.at(-1)).toMatchObject({ folderId: root?.id });
  });

  it("fails a listing naming the Files space while its storage can't be reached", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs");
    storage.fail = new StorageFailure("unreachable", "The disk is gone.");

    const failed = await files.filesSpaceIndex
      .folderPage(filesSpace.id, null)
      .catch((error: unknown) => error);

    expect(failed).toBeInstanceOf(FilesSpaceStorageFailure);
    expect((failed as Error).message).toBe("Docs: The disk is gone.");
  });

  it("marks names written outside The Office that break the rule", async () => {
    const files = filesTestbed();
    const { filesSpace } = await files.addLocal("Docs", "/data/docs", (disk) => {
      disk.putFile("report.", "r");
      disk.putFile("caf�.txt", "c");
      disk.notUtf8.add("caf�.txt");
    });

    expect(files.index.atPath(filesSpace.id, "report.")?.nameProblems).toEqual([
      "ends-in-space-or-period",
    ]);
    expect(files.index.atPath(filesSpace.id, "caf�.txt")?.nameProblems).toEqual(["not-utf-8"]);
  });

  it("judges a large file by its first part, and a file turned into a folder anew", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs", (disk) => {
      disk.putFile("big.txt", "x".repeat(20_000));
      disk.putFile("thing", "a file");
    });
    const thing = files.index.atPath(filesSpace.id, "thing");

    expect(files.fileKinds.judged).toContain("big.txt (part)");

    storage.drop("thing");
    storage.putFile("thing/inside.txt", "now a folder");
    await files.filesSpaceIndex.rescan(filesSpace.id, ANN);

    expect(files.index.atPath(filesSpace.id, "thing")).toMatchObject({ kind: "folder" });
    expect(files.index.atPath(filesSpace.id, "thing")?.id).not.toBe(thing?.id);
    expect(files.index.atPath(filesSpace.id, "thing/inside.txt")).toBeDefined();
  });

  it("keeps the plain key with the name that held it when a name clashing by case appears", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs", (disk) => {
      disk.putFile("readme.md", "lower");
    });
    const lower = files.index.atPath(filesSpace.id, "readme.md");

    storage.putFile("README.md", "upper");
    await files.filesSpaceIndex.rescan(filesSpace.id, ANN);
    expect(files.index.atPath(filesSpace.id, "readme.md")).toMatchObject({
      id: lower?.id,
      pathKey: "readme.md",
    });
    expect(files.index.atPath(filesSpace.id, "README.md")?.pathKey).toBe(
      "readme.md\u0001README.md",
    );

    storage.drop("readme.md");
    await files.filesSpaceIndex.rescan(filesSpace.id, ANN);
    expect(files.index.atPath(filesSpace.id, "README.md")).toMatchObject({
      pathKey: "readme.md",
      nameProblems: [],
    });
  });

  it("writes nothing when a folder read again is as the index holds it", async () => {
    const files = filesTestbed();
    const { filesSpace } = await files.addLocal("Docs", "/data/docs", (disk) => {
      disk.putFile("a/b.txt", "b");
    });
    const written = files.index.replacements;

    await files.filesSpaceIndex.rescan(filesSpace.id, ANN);

    expect(files.index.replacements).toBe(written);
  });
});
