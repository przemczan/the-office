import { describe, expect, it } from "vitest";
import { FilesSpaceFolderChanged, FilesSpaceRescanned } from "../domain/files-space-events.js";
import { ANN, eventLike, filesTestbed } from "./files-application.fixtures.js";

describe("FilesSpaceIndex", () => {
  it("reads a Files space whole, leaving out .office/, and keeps each path's id through a Rescan", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs", (disk) => {
      disk.putFile("guides/setup.md", "# Setup");
      disk.putFile("guides/old.txt", "old");
      disk.putFile("logo.png", new Uint8Array([137, 80, 78, 71, 0]));
      disk.putFile(".office/bin/x", "binned");
    });
    const setup = files.index.atPath(filesSpace.id, "guides/setup.md");
    const old = files.index.atPath(filesSpace.id, "guides/old.txt");

    expect([...files.index.entries.values()].map(({ path }) => path).toSorted()).toEqual([
      "",
      "guides",
      "guides/old.txt",
      "guides/setup.md",
      "logo.png",
    ]);
    expect(files.index.atPath(filesSpace.id, "logo.png")).toMatchObject({ text: false });

    storage.drop("guides/old.txt");
    storage.putFile("guides/new.txt", "new");
    await files.filesSpaceIndex.rescan(filesSpace.id, ANN);

    expect(files.index.atPath(filesSpace.id, "guides/setup.md")?.id).toBe(setup?.id);
    expect(files.index.atPath(filesSpace.id, "guides/old.txt")).toBeUndefined();
    expect(files.index.atPath(filesSpace.id, "guides/new.txt")?.id).not.toBe(old?.id);
    expect(files.published.at(-1)).toEqual(
      eventLike(new FilesSpaceRescanned(filesSpace.id, "Docs", ANN)),
    );
  });

  it("judges only new and changed files again", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs", (disk) => {
      disk.putFile("a.txt", "a");
      disk.putFile("b.txt", "b");
    });
    files.fileKinds.judged.length = 0;

    storage.putFile("b.txt", "b changed");
    await files.filesSpaceIndex.rescan(filesSpace.id, ANN);

    expect(files.fileKinds.judged).toEqual(["b.txt"]);
  });

  it("keys a name that clashes by case apart, and marks both names", async () => {
    const files = filesTestbed();
    const { filesSpace } = await files.addLocal("Docs", "/data/docs", (disk) => {
      disk.putFile("README.md", "upper");
      disk.putFile("readme.md", "lower");
      disk.putFile("Notes/a.txt", "a");
      disk.putFile("notes/b.txt", "b");
    });

    const upper = files.index.atPath(filesSpace.id, "README.md");
    const lower = files.index.atPath(filesSpace.id, "readme.md");
    expect(upper?.pathKey).toBe("readme.md");
    expect(lower?.pathKey).toBe("readme.md\u0001readme.md");
    expect(upper?.nameProblems).toContain("same-name-but-case");
    expect(lower?.nameProblems).toContain("same-name-but-case");
    expect(files.index.atPath(filesSpace.id, "notes/b.txt")?.pathKey).toBe(
      "notes\u0001notes/b.txt",
    );
  });

  it("refreshes a listed folder from the storage, telling the web only when it changed", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs", (disk) => {
      disk.putFile("a.txt", "a");
    });
    const root = await files.index.root(filesSpace.id);
    files.published.length = 0;

    const unchanged = await files.filesSpaceIndex.folderPage(filesSpace.id, null);
    storage.putFile("b.txt", "b");
    const changed = await files.filesSpaceIndex.folderPage(filesSpace.id, null);

    expect(unchanged.entries.map(({ name }) => name)).toEqual(["a.txt"]);
    expect(changed.entries.map(({ name }) => name)).toEqual(["a.txt", "b.txt"]);
    expect(changed.folder).toMatchObject({ id: root?.id, itemCount: 2 });
    expect(files.published).toEqual([
      eventLike(new FilesSpaceFolderChanged(filesSpace.id, root?.id ?? "")),
    ]);
  });
});
