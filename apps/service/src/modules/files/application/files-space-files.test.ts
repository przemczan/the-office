import type { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import {
  FilesSpaceEntryRenamed,
  FilesSpaceFileWritten,
  FilesSpaceFolderMade,
  FilesSpaceRenamed,
  FilesSpaceWriteSucceeded,
} from "../domain/files-space-events.js";
import {
  FilesSpaceChangedSinceRead,
  FilesSpaceNameTaken,
  FilesSpaceRefused,
} from "../domain/files-space-refused.js";
import { pathKey } from "../domain/names.js";
import type { WriteToken } from "../ports/files-space-storage.js";
import { ANN, eventLike, filesTestbed } from "./files-application.fixtures.js";
import { FilesSpaceHistory } from "./files-space-history.js";

async function aFilesSpace() {
  const files = filesTestbed();
  const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs");
  files.published.length = 0;
  return { files, filesSpace, storage };
}

describe("FilesSpaceFiles", () => {
  it("makes a folder, recorded in History before its event", async () => {
    const { files, filesSpace, storage } = await aFilesSpace();

    const made = await files.files.makeFolder(
      { filesSpaceId: filesSpace.id, folderId: null, name: "Plans", onClash: "ask" },
      ANN,
    );

    expect(made).toMatchObject({ kind: "folder", name: "Plans", path: "Plans" });
    expect(storage.things.get("Plans")?.kind).toBe("folder");
    expect(files.history.entries).toEqual([
      expect.objectContaining({
        change: "new-folder",
        entryId: made?.id,
        path: "Plans",
        detail: { folderId: made?.parentId },
      }),
    ]);
    expect(files.published.slice(-2)).toEqual([
      eventLike(new FilesSpaceFolderMade(filesSpace.id, made?.id ?? "", "Plans", ANN)),
      eventLike(new FilesSpaceWriteSucceeded(filesSpace.id)),
    ]);
    expect(files.published.map((event) => event.constructor.name)).toContain(
      "FilesSpaceFolderChanged",
    );
  });

  it("answers a folder name already there as asked: refused, Keep both or Skip", async () => {
    const { files, filesSpace } = await aFilesSpace();
    const given = { filesSpaceId: filesSpace.id, folderId: null, name: "Plans" };
    await files.files.makeFolder({ ...given, onClash: "ask" }, ANN);

    await expect(files.files.makeFolder({ ...given, onClash: "ask" }, ANN)).rejects.toEqual(
      new FilesSpaceNameTaken("Docs", "Plans"),
    );
    expect(await files.files.makeFolder({ ...given, onClash: "skip" }, ANN)).toBeNull();
    expect(await files.files.makeFolder({ ...given, onClash: "keep-both" }, ANN)).toMatchObject({
      name: "Plans (2)",
    });
  });

  it("writes a file, then over it with its change tag, keeping its id and the old copy as a version", async () => {
    const { files, filesSpace, storage } = await aFilesSpace();
    const given = { filesSpaceId: filesSpace.id, folderId: null, name: "notes.md" };
    const first = await files.files.writeFile({ ...given, content: "one", onClash: "ask" }, ANN);
    expect(storage.textAt("notes.md")).toBe("one");

    const second = await files.files.writeFile(
      { ...given, content: "two", changeTag: first?.changeTag ?? "", onClash: "ask" },
      ANN,
    );

    expect(second?.id).toBe(first?.id);
    expect(storage.textAt("notes.md")).toBe("two");
    const versions = [...files.bin.items.values()];
    expect(versions).toEqual([
      expect.objectContaining({ entryId: first?.id, reason: "replaced", wasAt: "notes.md" }),
    ]);
    expect(storage.textAt(versions[0]?.binPath ?? "")).toBe("one");
    expect(files.history.entries.map(({ change, entryId }) => [change, entryId])).toEqual([
      ["write", first?.id],
      ["write", first?.id],
    ]);
    expect(files.published.slice(-2)).toEqual([
      eventLike(new FilesSpaceFileWritten(filesSpace.id, first?.id ?? "", "notes.md", true, ANN)),
      eventLike(new FilesSpaceWriteSucceeded(filesSpace.id)),
    ]);
  });

  it("refuses a write with a change tag the file no longer has, in the spec's words", async () => {
    const { files, filesSpace, storage } = await aFilesSpace();
    const given = { filesSpaceId: filesSpace.id, folderId: null, name: "notes.md" };
    const first = await files.files.writeFile({ ...given, content: "one", onClash: "ask" }, ANN);
    storage.putFile("notes.md", "changed elsewhere", new Date("2003-04-05T11:00:00Z"));

    const writing = files.files.writeFile(
      { ...given, content: "two", changeTag: first?.changeTag ?? "", onClash: "ask" },
      ANN,
    );

    await expect(writing).rejects.toBeInstanceOf(FilesSpaceChangedSinceRead);
    await expect(writing).rejects.toThrow(
      "Not done: notes.md in Docs changed since you read it (modified 2003-04-05T11:00:00.000Z). Read it again, then repeat the call with its new change tag.",
    );
    expect(storage.textAt("notes.md")).toBe("changed elsewhere");
    expect(files.bin.items.size).toBe(0);
  });

  it("answers a file name already there as asked: Replace, Keep both or Skip", async () => {
    const { files, filesSpace, storage } = await aFilesSpace();
    const given = { filesSpaceId: filesSpace.id, folderId: null, name: "notes.md" };
    const first = await files.files.writeFile({ ...given, content: "one", onClash: "ask" }, ANN);

    await expect(
      files.files.writeFile({ ...given, content: "x", onClash: "ask" }, ANN),
    ).rejects.toBeInstanceOf(FilesSpaceNameTaken);
    expect(await files.files.writeFile({ ...given, content: "x", onClash: "skip" }, ANN)).toBe(
      null,
    );
    const both = await files.files.writeFile(
      { ...given, content: "both", onClash: "keep-both" },
      ANN,
    );
    expect(both).toMatchObject({ name: "notes (2).md" });
    expect(storage.textAt("notes (2).md")).toBe("both");
    const replaced = await files.files.writeFile(
      { ...given, content: "three", onClash: "replace" },
      ANN,
    );
    expect(replaced?.id).toBe(first?.id);
    expect(storage.textAt("notes.md")).toBe("three");
    expect(files.bin.items.size).toBe(1);
  });

  it("runs two writes to one path one after the other", async () => {
    const { files, filesSpace, storage } = await aFilesSpace();
    let releaseFirst: (() => void) | undefined;
    const firstHeld = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const writePart = storage.writePart.bind(storage);
    const order: string[] = [];
    let parts = 0;
    storage.writePart = async (token: WriteToken, number: number, part: Readable) => {
      parts += 1;
      const which = parts;
      order.push(`start ${String(which)}`);
      if (which === 1) await firstHeld;
      const written = await writePart(token, number, part);
      order.push(`end ${String(which)}`);
      return written;
    };
    const given = { filesSpaceId: filesSpace.id, folderId: null, name: "notes.md" };

    const first = files.files.writeFile({ ...given, content: "one", onClash: "ask" }, ANN);
    const second = files.files.writeFile({ ...given, content: "two", onClash: "replace" }, ANN);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(order).toEqual(["start 1"]);
    releaseFirst?.();
    await Promise.all([first, second]);

    expect(order).toEqual(["start 1", "end 1", "start 2", "end 2"]);
    expect(storage.textAt("notes.md")).toBe("two");
    expect((await second)?.id).toBe((await first)?.id);
  });

  it("refuses a name that breaks the name rule", async () => {
    const { files, filesSpace } = await aFilesSpace();

    await expect(
      files.files.makeFolder(
        { filesSpaceId: filesSpace.id, folderId: null, name: "a:b", onClash: "ask" },
        ANN,
      ),
    ).rejects.toBeInstanceOf(FilesSpaceRefused);
  });
});

describe("FilesSpaces.rename", () => {
  it("renames a Files space, recorded in its History", async () => {
    const { files, filesSpace } = await aFilesSpace();

    const renamed = await files.filesSpaces.rename(filesSpace.id, "  Handbook ", ANN);

    expect(renamed.name).toBe("Handbook");
    expect((await files.filesSpaces.get(filesSpace.id)).name).toBe("Handbook");
    expect(files.history.entries).toEqual([
      expect.objectContaining({
        change: "rename",
        entryId: null,
        detail: { from: "Docs", name: "Handbook" },
      }),
    ]);
    expect(files.published).toEqual([
      eventLike(new FilesSpaceRenamed(filesSpace.id, "Docs", "Handbook", ANN)),
    ]);
  });

  it("refuses a name another Files space has, whatever its case", async () => {
    const { files, filesSpace } = await aFilesSpace();
    await files.addLocal("Shared", "/data/shared");

    await expect(files.filesSpaces.rename(filesSpace.id, "shared", ANN)).rejects.toEqual(
      new FilesSpaceRefused(["There is a Files space named Shared already."]),
    );
    expect(files.history.entries).toEqual([]);
  });

  it("changes nothing when the name is the one it has", async () => {
    const { files, filesSpace } = await aFilesSpace();

    expect((await files.filesSpaces.rename(filesSpace.id, "Docs", ANN)).name).toBe("Docs");
    expect(files.history.entries).toEqual([]);
    expect(files.published).toEqual([]);
  });
});

describe("FilesSpaceHistory", () => {
  it("narrows to a folder and all below it, and to a file, through the folder's rename", async () => {
    const { files, filesSpace, storage } = await aFilesSpace();
    const history = new FilesSpaceHistory(files.repository, files.index, files.history);
    const into = (folderId: string | null) => ({ filesSpaceId: filesSpace.id, folderId });
    const plans = await files.files.makeFolder(
      { ...into(null), name: "Plans", onClash: "ask" },
      ANN,
    );
    const plan = await files.files.writeFile(
      { ...into(plans?.id ?? null), name: "plan.md", content: "plan", onClash: "ask" },
      ANN,
    );
    await files.files.writeFile(
      { ...into(null), name: "elsewhere.md", content: "x", onClash: "ask" },
      ANN,
    );
    // A rename as a move in The Office makes it: on the storage, in the index, then recorded.
    await storage.move("Plans", "Ideas");
    await files.index.place({
      id: plans?.id ?? "",
      filesSpaceId: filesSpace.id,
      parentId: plans?.parentId ?? "",
      name: "Ideas",
      path: "Ideas",
      pathKey: pathKey("Ideas"),
      kind: "folder",
    });
    await files.writes.recorded(
      { change: "rename", entryId: plans?.id ?? "", path: "Plans", toPath: "Ideas", detail: null },
      new FilesSpaceEntryRenamed(filesSpace.id, plans?.id ?? "", "Plans", "Ideas", ANN),
    );
    await files.files.writeFile(
      {
        ...into(plans?.id ?? null),
        name: "plan.md",
        content: "plan 2",
        changeTag: plan?.changeTag ?? "",
        onClash: "ask",
      },
      ANN,
    );

    const ofFolder = await history.page(
      filesSpace.id,
      { kind: "folder", folderId: plans?.id ?? "" },
      undefined,
      10,
    );
    expect(ofFolder.entries.map(({ change, path }) => [change, path])).toEqual([
      ["write", "Ideas/plan.md"],
      ["rename", "Plans"],
      ["write", "Plans/plan.md"],
      ["new-folder", "Plans"],
    ]);
    expect(ofFolder.total).toBe(4);

    const ofFile = await history.page(
      filesSpace.id,
      { kind: "entry", entryId: plan?.id ?? "" },
      undefined,
      10,
    );
    expect(ofFile.entries.map(({ path }) => path)).toEqual(["Ideas/plan.md", "Plans/plan.md"]);

    const first = await history.page(filesSpace.id, { kind: "all" }, undefined, 2);
    expect(first.entries).toHaveLength(2);
    expect(first.total).toBe(5);
    const rest = await history.page(filesSpace.id, { kind: "all" }, first.next, 10);
    expect(rest.entries.map(({ change }) => change)).toEqual(["write", "write", "new-folder"]);
    expect(rest.next).toBeUndefined();
  });
});
