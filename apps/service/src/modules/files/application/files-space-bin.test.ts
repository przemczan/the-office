import { describe, expect, it } from "vitest";
import { binPathOf } from "../domain/bin-item.js";
import type { FilesSpace } from "../domain/files-space.js";
import {
  FilesSpaceBinEmptied,
  FilesSpaceEntryDeletedForGood,
  FilesSpaceEntryDeletedToBin,
  FilesSpaceEntryRestored,
  type MadeBy,
} from "../domain/files-space-events.js";
import {
  FilesSpaceChangedSinceRead,
  FilesSpaceNameTaken,
  FilesSpaceNotFound,
  FilesSpaceRefused,
} from "../domain/files-space-refused.js";
import { ANN, eventLike, filesTestbed, type FilesTestbed } from "./files-application.fixtures.js";
import { BIN_PERIOD_SWEEP } from "./files-space-bin.js";

const DAY_MS = 24 * 60 * 60 * 1000;

const AN_AGENT: MadeBy = {
  author: { kind: "person", roleKey: "developer" },
  askedBy: { kind: "task", id: "task-1" },
};

async function setup() {
  const files = filesTestbed();
  const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs", (disk) => {
    disk.putFile("guides/deep/setup.md", "# Setup");
    disk.putFile("guides/intro.md", "# Intro");
    disk.putFile("notes.txt", "first notes");
  });
  const idOf = (path: string): string | undefined => files.index.atPath(filesSpace.id, path)?.id;
  const changeTagOf = async (path: string): Promise<string> =>
    (await storage.stat(path))?.changeTag ?? "";
  return { files, filesSpace, storage, idOf, changeTagOf };
}

/** Writes a file over the one at the root by Replace, as a save does: its old copy is a version. */
async function writeOver(
  files: FilesTestbed,
  filesSpace: FilesSpace,
  name: string,
  content: string,
): Promise<void> {
  await files.writes.write({ filesSpace, paths: [name] }, ANN, async (storage) => {
    const folder = await files.writes.folderOf(filesSpace, null);
    const landing = await files.writes.landing(filesSpace, storage, "", name, "replace", "file");
    if (landing.kind === "skip") throw new Error("A replace never skips.");
    await files.writes.landFile(filesSpace, storage, folder, landing, ANN, () =>
      files.writes.writeWhole(storage, landing.path, new TextEncoder().encode(content)),
    );
  });
}

describe("FilesSpaceBin.delete and restore", () => {
  it("sends a folder to the bin whole and restores it whole, every id kept", async () => {
    const { files, filesSpace, storage, idOf } = await setup();
    const ids = {
      guides: idOf("guides"),
      deep: idOf("guides/deep"),
      setup: idOf("guides/deep/setup.md"),
      intro: idOf("guides/intro.md"),
    };

    const item = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: ids.guides ?? "" },
      ANN,
    );

    expect(item).toMatchObject({
      entryId: ids.guides,
      kind: "folder",
      wasAt: "guides",
      reason: "deleted",
      deleteForGoodAt: new Date("2003-05-05T10:00:00Z"),
    });
    expect(item.entriesBelow).toHaveLength(3);
    expect(idOf("guides")).toBeUndefined();
    expect(idOf("guides/deep/setup.md")).toBeUndefined();
    expect(storage.textAt(`${binPathOf(item.id, "guides")}/deep/setup.md`)).toBe("# Setup");
    expect(files.history.entries.at(-1)).toMatchObject({
      change: "delete",
      entryId: ids.guides,
      path: "guides",
      madeBy: ANN,
    });
    expect(files.published).toContainEqual(
      eventLike(
        new FilesSpaceEntryDeletedToBin(filesSpace.id, ids.guides ?? "", "guides", item.id, ANN),
      ),
    );

    const restored = await files.binService.restore(
      { filesSpaceId: filesSpace.id, binItemId: item.id, onClash: "ask" },
      ANN,
    );

    expect(restored).toMatchObject({ id: ids.guides, path: "guides", kind: "folder" });
    expect({
      guides: idOf("guides"),
      deep: idOf("guides/deep"),
      setup: idOf("guides/deep/setup.md"),
      intro: idOf("guides/intro.md"),
    }).toEqual(ids);
    expect(storage.textAt("guides/deep/setup.md")).toBe("# Setup");
    expect(await storage.stat(`.office/bin/${item.id}`)).toBeUndefined();
    expect(await files.bin.get(filesSpace.id, item.id)).toBeUndefined();
    expect(files.history.entries.at(-1)).toMatchObject({ change: "restore", entryId: ids.guides });
    expect(files.published).toContainEqual(
      eventLike(
        new FilesSpaceEntryRestored(filesSpace.id, ids.guides ?? "", "guides", item.id, ANN),
      ),
    );
  });

  it("restores a file where it was, its missing folders made again", async () => {
    const { files, filesSpace, storage, idOf } = await setup();
    const setupId = idOf("guides/deep/setup.md") ?? "";
    const file = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: setupId },
      ANN,
    );
    await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: idOf("guides") ?? "" },
      ANN,
    );

    const restored = await files.binService.restore(
      { filesSpaceId: filesSpace.id, binItemId: file.id, onClash: "ask" },
      ANN,
    );

    expect(restored).toMatchObject({ id: setupId, path: "guides/deep/setup.md" });
    expect(storage.textAt("guides/deep/setup.md")).toBe("# Setup");
    expect(idOf("guides/deep")).toBeDefined();
    expect(idOf("guides/intro.md")).toBeUndefined();
  });

  it("refuses a file's delete when it changed since its change tag was read", async () => {
    const { files, filesSpace, idOf } = await setup();

    await expect(
      files.binService.delete(
        { filesSpaceId: filesSpace.id, entryId: idOf("notes.txt") ?? "", changeTag: "stale" },
        ANN,
      ),
    ).rejects.toBeInstanceOf(FilesSpaceChangedSinceRead);
    expect(idOf("notes.txt")).toBeDefined();
  });

  it("asks on a name already there, and keeps both under a numbered name with the id kept", async () => {
    const { files, filesSpace, storage, idOf } = await setup();
    const notesId = idOf("notes.txt") ?? "";
    const item = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: notesId },
      ANN,
    );
    storage.putFile("notes.txt", "new notes");

    await expect(
      files.binService.restore(
        { filesSpaceId: filesSpace.id, binItemId: item.id, onClash: "ask" },
        ANN,
      ),
    ).rejects.toBeInstanceOf(FilesSpaceNameTaken);
    const restored = await files.binService.restore(
      { filesSpaceId: filesSpace.id, binItemId: item.id, onClash: "keep-both" },
      ANN,
    );

    expect(restored).toMatchObject({ id: notesId, path: "notes (2).txt" });
    expect(storage.textAt("notes (2).txt")).toBe("first notes");
    expect(storage.textAt("notes.txt")).toBe("new notes");
  });

  it("refuses to restore what is no longer in the bin", async () => {
    const { files, filesSpace, idOf } = await setup();
    const item = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: idOf("notes.txt") ?? "" },
      ANN,
    );
    await files.binService.restore(
      { filesSpaceId: filesSpace.id, binItemId: item.id, onClash: "ask" },
      ANN,
    );

    await expect(
      files.binService.restore(
        { filesSpaceId: filesSpace.id, binItemId: item.id, onClash: "ask" },
        ANN,
      ),
    ).rejects.toBeInstanceOf(FilesSpaceNotFound);
  });
});

describe("FilesSpaceBin versions", () => {
  it("keeps a write's old copy as a version, and restores it over the file by its change tag", async () => {
    const { files, filesSpace, storage, idOf, changeTagOf } = await setup();
    const notesId = idOf("notes.txt") ?? "";
    await writeOver(files, filesSpace, "notes.txt", "second notes");
    const [version] = await files.binService.versions(filesSpace.id, notesId);
    expect(version).toMatchObject({ entryId: notesId, reason: "replaced", size: 11 });

    await expect(
      files.binService.restore(
        {
          filesSpaceId: filesSpace.id,
          binItemId: version?.id ?? "",
          onClash: "replace",
          changeTag: "stale",
        },
        ANN,
      ),
    ).rejects.toBeInstanceOf(FilesSpaceChangedSinceRead);
    expect(storage.textAt("notes.txt")).toBe("second notes");

    const restored = await files.binService.restore(
      {
        filesSpaceId: filesSpace.id,
        binItemId: version?.id ?? "",
        onClash: "replace",
        changeTag: await changeTagOf("notes.txt"),
      },
      ANN,
    );

    expect(restored).toMatchObject({ id: notesId, path: "notes.txt" });
    expect(storage.textAt("notes.txt")).toBe("first notes");
    const versions = await files.binService.versions(filesSpace.id, notesId);
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({ reason: "replaced", size: 12 });
    expect(storage.textAt(binPathOf(versions[0]?.id ?? "", "notes.txt"))).toBe("second notes");
    expect(files.history.entries.at(-1)).toMatchObject({
      change: "restore",
      detail: { binItemId: version?.id, version: true },
    });
  });

  it("restores a version at its file's path after a rename, the file keeping its id", async () => {
    const { files, filesSpace, storage, idOf, changeTagOf } = await setup();
    const notesId = idOf("notes.txt") ?? "";
    await writeOver(files, filesSpace, "notes.txt", "second notes");
    const [version] = await files.binService.versions(filesSpace.id, notesId);
    await files.transfers.move(
      {
        filesSpaceId: filesSpace.id,
        entryId: notesId,
        toFolderId: null,
        name: "renamed.txt",
        onClash: "ask",
      },
      ANN,
    );

    const restored = await files.binService.restore(
      {
        filesSpaceId: filesSpace.id,
        binItemId: version?.id ?? "",
        onClash: "replace",
        changeTag: await changeTagOf("renamed.txt"),
      },
      ANN,
    );

    expect(restored).toMatchObject({ id: notesId, path: "renamed.txt" });
    expect(storage.textAt("renamed.txt")).toBe("first notes");
    expect(await storage.stat("notes.txt")).toBeUndefined();
    expect(idOf("renamed.txt")).toBe(notesId);
  });

  it("gives a version kept beside its file by Keep both an id of its own", async () => {
    const { files, filesSpace, storage, idOf } = await setup();
    const notesId = idOf("notes.txt") ?? "";
    await writeOver(files, filesSpace, "notes.txt", "second notes");
    const [version] = await files.binService.versions(filesSpace.id, notesId);

    const restored = await files.binService.restore(
      { filesSpaceId: filesSpace.id, binItemId: version?.id ?? "", onClash: "keep-both" },
      ANN,
    );

    expect(restored?.path).toBe("notes (2).txt");
    expect(restored?.id).not.toBe(notesId);
    expect(storage.textAt("notes (2).txt")).toBe("first notes");
    expect(idOf("notes.txt")).toBe(notesId);
    expect(storage.textAt("notes.txt")).toBe("second notes");
  });

  it("answers a file's page with its versions, newest first", async () => {
    const { files, filesSpace, idOf } = await setup();
    const notesId = idOf("notes.txt") ?? "";
    await writeOver(files, filesSpace, "notes.txt", "second");
    await files.schedule.advanceBy(60_000);
    await writeOver(files, filesSpace, "notes.txt", "third");

    const page = await files.binService.entryPage(filesSpace.id, notesId);

    expect(page.entry).toMatchObject({ id: notesId, path: "notes.txt" });
    expect(page.versions.map(({ size }) => size)).toEqual([6, 11]);
    expect(
      (await files.binService.entryPage(filesSpace.id, idOf("guides") ?? "")).versions,
    ).toEqual([]);
  });
});

describe("FilesSpaceBin deleting for good", () => {
  it("deletes what passed the Bin period for good once a day, keeping its record", async () => {
    const { files, filesSpace, storage, idOf } = await setup();
    const notesId = idOf("notes.txt") ?? "";
    const old = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: notesId },
      ANN,
    );
    await files.schedule.advanceBy(10 * DAY_MS);
    const recent = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: idOf("guides") ?? "" },
      ANN,
    );
    await files.schedule.advanceBy(25 * DAY_MS);
    files.binService.start();

    await files.schedule.runDaily(BIN_PERIOD_SWEEP);

    expect(await storage.stat(`.office/bin/${old.id}`)).toBeUndefined();
    expect((await files.bin.get(filesSpace.id, old.id))?.deletedForGoodAt).toEqual(
      files.schedule.now(),
    );
    expect(await storage.stat(recent.binPath)).toBeDefined();
    expect((await files.bin.inBin(filesSpace.id)).map(({ id }) => id)).toEqual([recent.id]);
    const office: MadeBy = { author: { kind: "office" }, askedBy: null };
    expect(files.history.entries.at(-1)).toMatchObject({
      change: "delete-for-good",
      entryId: notesId,
      path: "notes.txt",
      madeBy: office,
    });
    expect(files.published).toContainEqual(
      eventLike(
        new FilesSpaceEntryDeletedForGood(filesSpace.id, notesId, "notes.txt", old.id, office),
      ),
    );
  });

  it("deletes chosen items for good, then empties the bin", async () => {
    const { files, filesSpace, storage, idOf } = await setup();
    const notes = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: idOf("notes.txt") ?? "" },
      ANN,
    );
    const guides = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: idOf("guides") ?? "" },
      ANN,
    );

    await files.binService.deleteForGood(filesSpace.id, [notes.id], ANN);

    expect(await storage.stat(`.office/bin/${notes.id}`)).toBeUndefined();
    expect(files.history.entries.at(-1)).toMatchObject({
      change: "delete-for-good",
      entryId: notes.entryId,
    });
    await expect(
      files.binService.restore(
        { filesSpaceId: filesSpace.id, binItemId: notes.id, onClash: "ask" },
        ANN,
      ),
    ).rejects.toBeInstanceOf(FilesSpaceNotFound);

    await files.binService.empty(filesSpace.id, ANN);

    expect(await storage.stat(`.office/bin/${guides.id}`)).toBeUndefined();
    expect(await files.bin.inBin(filesSpace.id)).toEqual([]);
    expect(files.history.entries.at(-1)).toMatchObject({ change: "bin-emptied", entryId: null });
    expect(files.published).toContainEqual(
      eventLike(new FilesSpaceBinEmptied(filesSpace.id, [guides.id], ANN)),
    );
  });

  it("leaves emptying the bin and deleting from it for good to a user", async () => {
    const { files, filesSpace, idOf } = await setup();
    const notes = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: idOf("notes.txt") ?? "" },
      AN_AGENT,
    );

    await expect(files.binService.empty(filesSpace.id, AN_AGENT)).rejects.toBeInstanceOf(
      FilesSpaceRefused,
    );
    await expect(
      files.binService.deleteForGood(filesSpace.id, [notes.id], AN_AGENT),
    ).rejects.toBeInstanceOf(FilesSpaceRefused);
    expect(await files.bin.inBin(filesSpace.id)).toHaveLength(1);
  });
});

describe("FilesSpaceBin.page", () => {
  it("pages the bin newest deleted first, narrowed to a folder and all below it", async () => {
    const { files, filesSpace, idOf } = await setup();
    const guidesId = idOf("guides") ?? "";
    const deleted = [];
    for (const path of ["guides/deep/setup.md", "guides/intro.md", "notes.txt"]) {
      deleted.push(
        await files.binService.delete(
          { filesSpaceId: filesSpace.id, entryId: idOf(path) ?? "" },
          ANN,
        ),
      );
      await files.schedule.advanceBy(1000);
    }

    const all = await files.binService.page(filesSpace.id, {}, undefined);
    const below = await files.binService.page(filesSpace.id, { folderId: guidesId }, undefined);

    expect(all.items.map(({ wasAt }) => wasAt)).toEqual([
      "notes.txt",
      "guides/intro.md",
      "guides/deep/setup.md",
    ]);
    expect(all).toMatchObject({ next: null, total: 3 });
    expect(below.items.map(({ wasAt }) => wasAt)).toEqual([
      "guides/intro.md",
      "guides/deep/setup.md",
    ]);
    expect(below.total).toBe(2);
    await expect(files.binService.page(filesSpace.id, {}, "not-a-cursor")).rejects.toBeInstanceOf(
      FilesSpaceRefused,
    );
  });

  it("finds the items whose name holds the words given, any case, inside the narrowing", async () => {
    const { files, filesSpace, idOf } = await setup();
    const guidesId = idOf("guides") ?? "";
    for (const path of ["guides/deep/setup.md", "guides/intro.md", "notes.txt"]) {
      await files.binService.delete(
        { filesSpaceId: filesSpace.id, entryId: idOf(path) ?? "" },
        ANN,
      );
    }

    const md = await files.binService.page(filesSpace.id, { name: ".MD" }, undefined);
    const inGuides = await files.binService.page(
      filesSpace.id,
      { folderId: guidesId, name: "Intro" },
      undefined,
    );

    expect(md.items.map(({ name }) => name).toSorted()).toEqual(["intro.md", "setup.md"]);
    expect(md.total).toBe(2);
    expect(inGuides.items.map(({ name }) => name)).toEqual(["intro.md"]);
    expect((await files.binService.page(filesSpace.id, { name: "" }, undefined)).total).toBe(3);
  });
});

describe("FilesSpaceBin and History's folders", () => {
  it("keeps the work an Agent deleted for, and a user's delete for none", async () => {
    const { files, filesSpace, idOf } = await setup();

    const agents = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: idOf("notes.txt") ?? "" },
      AN_AGENT,
    );
    const users = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: idOf("guides") ?? "" },
      ANN,
    );

    expect(agents.deletedFor).toEqual({ kind: "task", id: "task-1" });
    expect((await files.bin.get(filesSpace.id, agents.id))?.deletedFor).toEqual(agents.deletedFor);
    expect(users.deletedFor).toBeNull();
  });

  it("records the folder each delete, restore and delete for good was in", async () => {
    const { files, filesSpace, idOf } = await setup();
    const guidesId = idOf("guides");
    const introId = idOf("guides/intro.md") ?? "";

    const item = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: introId },
      ANN,
    );
    expect(files.history.entries.at(-1)?.detail).toEqual({
      binItemId: item.id,
      folderId: guidesId,
    });

    await files.binService.restore(
      { filesSpaceId: filesSpace.id, binItemId: item.id, onClash: "ask" },
      ANN,
    );
    expect(files.history.entries.at(-1)?.detail).toMatchObject({ folderId: guidesId });

    const again = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: introId },
      ANN,
    );
    await files.binService.deleteForGood(filesSpace.id, [again.id], ANN);
    expect(files.history.entries.at(-1)).toMatchObject({
      change: "delete-for-good",
      detail: { binItemId: again.id, folderId: guidesId },
    });
  });
});
