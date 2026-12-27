import { describe, expect, it, vi } from "vitest";
import type { MadeBy } from "../domain/files-space-events.js";
import {
  FilesSpaceBeingCopied,
  FilesSpaceChangedSinceRead,
  FilesSpaceFileTooLarge,
  FilesSpaceNameTaken,
  FilesSpaceNotFound,
  FilesSpaceRefused,
  KeptReadTooLong,
} from "../domain/files-space-refused.js";
import { KeptFolderGone } from "../domain/kept-folder.js";
import { StorageFailure } from "../domain/storage-failure.js";
import type { FilesSpaceStorageForTests } from "../ports/files-ports.fixtures.js";
import { ANN, filesTestbed } from "./files-application.fixtures.js";

const RADAR: MadeBy = {
  author: { kind: "office", tool: { id: "tool-radar", name: "Release radar" } },
  askedBy: null,
};
const AT = "work/tools/Release radar";
const WHOLE = { from: 0, to: undefined, limit: 1000 };

/** A kept folder in `work/tools` of NAS, with what `fill` puts there first. */
async function aKeptFolder(fill: (disk: FilesSpaceStorageForTests) => void = () => undefined) {
  const files = filesTestbed();
  const { filesSpace, storage } = await files.addLocal("NAS", "/data/nas", (disk) => {
    disk.putFolder(AT);
    disk.putFile("work/secret.md", "not the tool's");
    fill(disk);
  });
  const folderId = files.index.atPath(filesSpace.id, AT)?.id ?? "";
  const write = (path: string, content: string, changeTag: string | null = null) =>
    files.keptFolders.write(folderId, path, new TextEncoder().encode(content), changeTag, RADAR);
  const text = async (path: string) => {
    const read = await files.keptFolders.read(folderId, path, WHOLE);
    return read && new TextDecoder().decode(read.bytes);
  };
  const rename = (name: string, landing = () => Promise.resolve()) =>
    files.keptFolders.rename({ folderId, name, landing }, RADAR);
  return { files, kept: files.keptFolders, filesSpace, storage, folderId, write, text, rename };
}

describe("KeptFolders.make and rename", () => {
  it("makes a folder of a name the name rule allows, beside one already there", async () => {
    const { files, kept, filesSpace, storage } = await aKeptFolder();
    const place = {
      filesSpaceId: filesSpace.id,
      folderId: files.index.atPath(filesSpace.id, "work/tools")?.id ?? "",
    };

    const second = await kept.make(place, "release RADAR", RADAR);
    const third = await kept.make(place, "Ideas: a/b?", RADAR);

    expect(second).toMatchObject({ filesSpaceName: "NAS", path: "work/tools/release RADAR (2)" });
    expect(third.name).toBe("Ideas- a-b-");
    expect(storage.things.get(third.path)?.kind).toBe("folder");
    expect(await kept.locate(third.folderId)).toEqual(third);
    expect(files.history.entries.at(-1)).toMatchObject({ change: "new-folder", madeBy: RADAR });
  });

  it("renames it to a free name, and leaves one that has the name, numbered or not", async () => {
    const { files, storage, folderId, write, text, rename } = await aKeptFolder((disk) => {
      disk.putFolder("work/tools/Radar");
    });
    await write("a.md", "a");

    const renamed = await rename("Radar");
    const recorded = files.history.entries.length;
    const again = await rename("Radar");

    expect(renamed).toMatchObject({
      state: "moved",
      folder: { folderId, path: "work/tools/Radar (2)" },
    });
    expect(again).toEqual(renamed);
    expect(files.history.entries).toHaveLength(recorded);
    expect(storage.things.has(AT)).toBe(false);
    expect(await text("a.md")).toBe("a");
  });

  it("follows a user's move, a write under way and all", async () => {
    const { files, filesSpace, kept, folderId, write, text } = await aKeptFolder();
    const moving = files.transfers.move(
      { filesSpaceId: filesSpace.id, entryId: folderId, toFolderId: null, onClash: "ask" },
      ANN,
    );
    await Promise.all([moving, write("reports/a.md", "a")]);

    expect(await kept.locate(folderId)).toMatchObject({ path: "Release radar" });
    expect(await text("reports/a.md")).toBe("a");
  });
});

describe("KeptFolders' paths", () => {
  it("never leave the folder, on any call", async () => {
    const { files, kept, storage, folderId, write } = await aKeptFolder();
    const before = [...storage.things.keys()];
    for (const path of ["../../secret.md", "..", ".", "", "/a", "a/", "a//b", "a/../b", "b?.md"]) {
      const calls = [
        kept.entry(folderId, path),
        kept.read(folderId, path, WHOLE),
        write(path, "x"),
        kept.makeFolder(folderId, path, RADAR),
        kept.move(folderId, path, "ok.md", null, RADAR),
        kept.move(folderId, "ok.md", path, null, RADAR),
        kept.delete(folderId, path, null, RADAR),
        ...(path === "" ? [] : [kept.list(folderId, path, undefined)]),
      ];
      const reasons = (await Promise.allSettled(calls)).map((call) =>
        call.status === "rejected" ? (call.reason as unknown) : "answered",
      );
      expect(reasons).toEqual(calls.map(() => expect.any(FilesSpaceRefused) as unknown));
    }
    expect([...storage.things.keys()]).toEqual(before);
    expect(files.bin.items.size).toBe(0);
  });

  it("never reach The Office's own folder, were the root kept", async () => {
    const { files, kept, filesSpace } = await aKeptFolder();
    const rootId = files.index.atPath(filesSpace.id, "")?.id ?? "";

    await expect(kept.read(rootId, ".OFFICE/bin/x", WHOLE)).rejects.toBeInstanceOf(
      FilesSpaceRefused,
    );
    await expect(kept.list(rootId, ".office", undefined)).rejects.toBeInstanceOf(FilesSpaceRefused);
    await expect(
      kept.write(rootId, ".office/x", new Uint8Array(), null, RADAR),
    ).rejects.toBeInstanceOf(FilesSpaceRefused);
  });

  it("are compared as the name rule compares names", async () => {
    const { kept, folderId, storage, write, text } = await aKeptFolder();
    await write("Reports/Café.md", "one");

    expect(await text("reports/CAFE\u0301.MD")).toBe("one");
    await expect(write("REPORTS/café.md", "two")).rejects.toBeInstanceOf(FilesSpaceNameTaken);
    await write("reports/b.md", "b");
    expect(storage.textAt(`${AT}/Reports/b.md`)).toBe("b");
    expect(await kept.entry(folderId, "REPORTS")).toMatchObject({ path: "Reports" });
  });
});

describe("KeptFolders.list and read", () => {
  it("see what was written and deleted outside The Office, deep in folders never listed", async () => {
    const { files, filesSpace, kept, folderId, storage, text } = await aKeptFolder();
    storage.putFile(`${AT}/in/deep/new.md`, "new");

    expect(await kept.entry(folderId, "in/deep/new.md")).toBeUndefined();
    expect(await text("in/deep/new.md")).toBe("new");
    expect(await kept.list(folderId, "in/deep", undefined)).toMatchObject({
      entries: [{ path: "in/deep/new.md", name: "new.md", kind: "file", size: 3 }],
      next: null,
    });
    storage.drop(`${AT}/in`);
    expect(await text("in/deep/new.md")).toBeNull();
    expect(await kept.list(folderId, "in/deep", undefined)).toBeNull();
    expect(await kept.list(folderId, "", undefined)).toEqual({ entries: [], next: null });
    expect(files.index.atPath(filesSpace.id, `${AT}/in`)).toBeUndefined();
  });

  it("list in pages, with the change tags that a write, a move and a delete take", async () => {
    const { kept, folderId, write, text } = await aKeptFolder((disk) => {
      for (let at = 0; at < 120; at += 1) disk.putFile(`${AT}/${1000 + at}.md`, "x");
    });
    const first = await kept.list(folderId, "", undefined);
    const last = await kept.list(folderId, "", first?.next ?? "");
    expect([first?.entries.length, last?.entries.length, last?.next]).toEqual([100, 20, null]);

    const [one, two, three] = first?.entries ?? [];
    if (!one || !two || !three) throw new Error("Nothing listed.");
    await write(one.path, "written", one.changeTag);
    const moved = await kept.move(folderId, two.path, "moved.md", two.changeTag, RADAR);
    await write("moved.md", "over it", moved.changeTag);
    expect(await kept.delete(folderId, three.path, three.changeTag, RADAR)).toBe(true);
    expect([await text(one.path), await text("moved.md"), await text(three.path)]).toEqual([
      "written",
      "over it",
      null,
    ]);
  });

  it("ask the storage for a later page too, so one that doesn't answer is told of", async () => {
    const { kept, folderId, storage } = await aKeptFolder((disk) => {
      for (let at = 0; at < 120; at += 1) disk.putFile(`${AT}/${1000 + at}.md`, "x");
    });
    const first = await kept.list(folderId, "", undefined);
    storage.fail = new StorageFailure("unreachable", "timed out");
    await expect(kept.list(folderId, "", first?.next ?? "")).rejects.toMatchObject({
      kind: "unreachable",
    });
  });

  it("read a range, past the end too, and refuse more than the limit", async () => {
    const { kept, folderId, write } = await aKeptFolder();
    const { changeTag } = await write("a.md", "0123456789");
    const read = async (from: number, to: number | undefined, limit = 1000) => {
      const answer = await kept.read(folderId, "a.md", { from, to, limit });
      return answer && { ...answer, bytes: new TextDecoder().decode(answer.bytes) };
    };

    expect(await read(2, 5)).toEqual({ bytes: "234", size: 10, changeTag });
    expect((await read(8, 50))?.bytes).toBe("89");
    expect((await read(50, 60))?.bytes).toBe("");
    expect((await read(5, undefined, 5))?.bytes).toBe("56789");
    await expect(read(0, undefined, 9)).rejects.toEqual(new KeptReadTooLong(9));
    expect(await kept.read(folderId, "none.md", WHOLE)).toBeNull();
    await kept.makeFolder(folderId, "dir", RADAR);
    expect(await kept.read(folderId, "dir", WHOLE)).toBeNull();
    expect(await kept.list(folderId, "a.md", undefined)).toBeNull();
  });
});

describe("KeptFolders.write", () => {
  it("makes the folders missing above, and sends what it writes over to the bin", async () => {
    const { files, storage, write } = await aKeptFolder();
    const first = await write("reports/2026/today.md", "one");
    const second = await write("reports/2026/today.md", "two", first.changeTag);

    expect(storage.textAt(`${AT}/reports/2026/today.md`)).toBe("two");
    const [version] = [...files.bin.items.values()];
    expect(version).toMatchObject({ reason: "replaced", deletedBy: RADAR.author });
    expect(storage.textAt(version?.binPath ?? "")).toBe("one");
    expect(files.history.entries.map(({ change, path }) => [change, path])).toEqual([
      ["new-folder", `${AT}/reports`],
      ["new-folder", `${AT}/reports/2026`],
      ["write", `${AT}/reports/2026/today.md`],
      ["write", `${AT}/reports/2026/today.md`],
    ]);
    await expect(write("reports/2026/today.md", "three", first.changeTag)).rejects.toBeInstanceOf(
      FilesSpaceChangedSinceRead,
    );
    await write("reports/2026/today.md", "three", second.changeTag);
  });

  it("needs the tag of a file there, and the file of a tag given", async () => {
    const { storage, write } = await aKeptFolder();
    const { changeTag } = await write("a.md", "one");

    await expect(write("a.md", "two")).rejects.toEqual(
      new FilesSpaceNameTaken("NAS", `${AT}/a.md`),
    );
    storage.drop(`${AT}/a.md`);
    await expect(write("a.md", "two", changeTag)).rejects.toBeInstanceOf(
      FilesSpaceChangedSinceRead,
    );
    await expect(write("new/a.md", "two", changeTag)).rejects.toBeInstanceOf(
      FilesSpaceChangedSinceRead,
    );
    expect([...storage.things.keys()].filter((path) => path.startsWith(`${AT}/`))).toEqual([]);
  });

  it("answers a tag that holds, even of a file of the same size written in the same second", async () => {
    const { storage, write, text } = await aKeptFolder();
    const first = await write("a.md", "one");
    // A storage whose tag is the content's, and which keeps times to the second.
    const stat = storage.stat.bind(storage);
    const list = storage.list.bind(storage);
    const sameTime = new Date(0);
    storage.stat = async (path) => {
      const found = await stat(path);
      const tag = found?.kind === "file" ? `etag-${storage.textAt(path)}` : null;
      return found && { ...found, modifiedAt: sameTime, changeTag: tag };
    };
    storage.list = async (path, cursor) => {
      const page = await list(path, cursor);
      return { ...page, entries: page.entries.map((each) => ({ ...each, modifiedAt: sameTime })) };
    };
    expect(first.changeTag).not.toBe("etag-one");

    const second = await write("a.md", "two", "etag-one");
    const third = await write("a.md", "six", second.changeTag);
    await write("a.md", "ten", third.changeTag);

    expect(await text("a.md")).toBe("ten");
  });

  it.each(["beginWrite", "writePart", "completeWrite"] as const)(
    "leaves the file there, and nothing in the bin, when %s of the new one fails",
    async (step) => {
      const { files, kept, folderId, storage, write } = await aKeptFolder();
      const { changeTag } = await write("a.md", "one");
      const id = (await kept.entry(folderId, "a.md"))?.entryId;
      vi.spyOn(storage, step).mockRejectedValueOnce(new StorageFailure("full", "No space left."));

      await expect(write("a.md", "two", changeTag)).rejects.toThrow("NAS is full");

      expect(storage.textAt(`${AT}/a.md`)).toBe("one");
      expect(files.bin.items.size).toBe(0);
      expect(storage.unfinishedWrites).toBe(0);
      await write("a.md", "two", changeTag);
      expect(await kept.entry(folderId, "a.md")).toMatchObject({ entryId: id, size: 3 });
    },
  );

  it("keeps in the bin what can't be put back, as another writer took its name", async () => {
    const { files, storage, write } = await aKeptFolder();
    const { changeTag } = await write("a.md", "one");
    vi.spyOn(storage, "completeWrite").mockImplementationOnce(() => {
      storage.putFile(`${AT}/a.md`, "theirs");
      return Promise.reject(new StorageFailure("already-there", "taken"));
    });

    await expect(write("a.md", "two", changeTag)).rejects.toMatchObject({ kind: "already-there" });

    expect(storage.textAt(`${AT}/a.md`)).toBe("theirs");
    const [version] = [...files.bin.items.values()];
    expect(storage.textAt(version?.binPath ?? "")).toBe("one");
  });

  it("lets writes at once into one missing folder all land", async () => {
    const { files, storage, write } = await aKeptFolder();
    const names = ["a", "b", "c", "d"];

    await Promise.all(names.map((name) => write(`new/deep/${name}.md`, name)));

    expect(names.map((name) => storage.textAt(`${AT}/new/deep/${name}.md`))).toEqual(names);
    const made = files.history.entries.filter(({ change }) => change === "new-folder");
    expect(made).toHaveLength(2);
  });

  it("refuses over the Upload size limit, below a file, and while the Files space is copied", async () => {
    const { files, filesSpace, storage, write } = await aKeptFolder();
    files.settingsStore.settings = { ...files.settingsStore.settings, uploadSizeLimit: 3 };

    await expect(write("new/a.md", "four")).rejects.toEqual(
      new FilesSpaceFileTooLarge("new/a.md is 4 bytes, over the Upload size limit of 3 bytes."),
    );
    await write("a.md", "a");
    await expect(write("a.md/b.md", "b")).rejects.toThrow("is a file, not a folder");
    await files.copyGate.beginCopy(filesSpace.id, "NAS", 1);
    await expect(write("b.md", "b")).rejects.toBeInstanceOf(FilesSpaceBeingCopied);
    expect(storage.things.has(`${AT}/b.md`)).toBe(false);
  });
});

describe("KeptFolders.makeFolder, move and delete", () => {
  it("makes a folder once, and refuses a file's name", async () => {
    const { files, kept, folderId, storage, write } = await aKeptFolder();
    await kept.makeFolder(folderId, "a/b", RADAR);
    const recorded = files.history.entries.length;
    await kept.makeFolder(folderId, "a/b", RADAR);
    expect(files.history.entries).toHaveLength(recorded);
    expect(storage.things.get(`${AT}/a/b`)?.kind).toBe("folder");

    await write("a/file", "x");
    await expect(kept.makeFolder(folderId, "a/file", RADAR)).rejects.toBeInstanceOf(
      FilesSpaceNameTaken,
    );
  });

  it("moves into folders it makes, keeping the id, and never over what is there", async () => {
    const { files, kept, folderId, storage, write } = await aKeptFolder();
    const { changeTag } = await write("a.md", "a");
    await write("b.md", "b");
    const id = (await kept.entry(folderId, "a.md"))?.entryId;

    await expect(kept.move(folderId, "a.md", "b.md", changeTag, RADAR)).rejects.toBeInstanceOf(
      FilesSpaceNameTaken,
    );
    await expect(kept.move(folderId, "a.md", "new/a.md", null, RADAR)).rejects.toBeInstanceOf(
      FilesSpaceChangedSinceRead,
    );
    expect(storage.things.has(`${AT}/new`)).toBe(false);
    await kept.move(folderId, "a.md", "new/a.md", changeTag, RADAR);
    expect(await kept.entry(folderId, "new/a.md")).toMatchObject({ entryId: id });

    await expect(kept.move(folderId, "a.md", "c.md", changeTag, RADAR)).rejects.toBeInstanceOf(
      FilesSpaceNotFound,
    );
    await expect(kept.move(folderId, "new", "NEW/in/it", null, RADAR)).rejects.toBeInstanceOf(
      FilesSpaceRefused,
    );
    expect(await kept.move(folderId, "new", "New", null, RADAR)).toEqual({ changeTag: null });
    expect(storage.textAt(`${AT}/New/a.md`)).toBe("a");
    const recorded = files.history.entries.length;
    await kept.move(folderId, "new", "New", null, RADAR);
    expect(files.history.entries).toHaveLength(recorded);
  });

  it("deletes into the bin, with a file's tag, and answers false for nothing", async () => {
    const { files, kept, folderId, storage, write } = await aKeptFolder();
    const { changeTag } = await write("a/b.md", "b");

    await expect(kept.delete(folderId, "a/b.md", null, RADAR)).rejects.toBeInstanceOf(
      FilesSpaceChangedSinceRead,
    );
    expect(await kept.delete(folderId, "a/b.md", changeTag, RADAR)).toBe(true);
    expect(await kept.delete(folderId, "a/b.md", changeTag, RADAR)).toBe(false);
    expect(await kept.delete(folderId, "a", null, RADAR)).toBe(true);
    expect([...files.bin.items.values()].map(({ wasAt }) => wasAt)).toEqual([
      `${AT}/a/b.md`,
      `${AT}/a`,
    ]);
    expect(storage.things.has(`${AT}/a`)).toBe(false);
  });
});

describe("KeptFolders.size", () => {
  it("counts what is there, never listed too, and what the bin holds of it", async () => {
    const { kept, folderId, filesSpace, files, storage, write } = await aKeptFolder();
    await write("a.md", "12345");
    await write("old/b.md", "123");
    await kept.delete(folderId, "old", null, RADAR);
    const { changeTag } = await write(
      "a.md",
      "1234567",
      (await kept.entry(folderId, "a.md"))?.changeTag,
    );
    storage.putFile(`${AT}/outside/deep/c.md`, "12");
    await files.filesSpaceIndex.folderPage(filesSpace.id, folderId);

    expect(await kept.size(folderId)).toEqual({ files: 2, bytes: 9, binBytes: 8 });

    await kept.delete(folderId, "a.md", changeTag, RADAR);
    await files.binService.empty(filesSpace.id, ANN);
    expect(await kept.size(folderId)).toEqual({ files: 1, bytes: 2, binBytes: 0 });
  });

  it("answers what the index holds while the storage doesn't answer", async () => {
    const { kept, folderId, storage, write } = await aKeptFolder();
    await write("a.md", "12345");
    await kept.makeFolder(folderId, "empty", RADAR);
    storage.fail = new StorageFailure("unreachable", "timed out");
    expect(await kept.size(folderId)).toMatchObject({ files: 1, bytes: 5 });
    storage.calls.length = 0;
    await kept.size(folderId);
    expect(storage.calls).toEqual([]);
  });
});

describe("A kept folder that is gone or doesn't answer", () => {
  it.each(["read", "list", "write", "delete"] as const)(
    "is told apart from a path inside it by %s, once deleted outside The Office",
    async (call) => {
      const { kept, folderId, storage, write, text, rename } = await aKeptFolder();
      expect(await kept.isKnownGone(folderId)).toBe(false);
      storage.drop(AT);
      const calls = {
        read: () => kept.read(folderId, "a.md", WHOLE),
        list: () => kept.list(folderId, "", undefined),
        write: () => write("a.md", "a"),
        delete: () => kept.delete(folderId, "a.md", null, RADAR),
      };

      await expect(calls[call]()).rejects.toEqual(new KeptFolderGone(folderId));

      expect(await kept.isKnownGone(folderId)).toBe(true);
      await expect(kept.size(folderId)).rejects.toBeInstanceOf(KeptFolderGone);
      await expect(kept.entry(folderId, "a.md")).rejects.toBeInstanceOf(KeptFolderGone);
      await expect(rename("x")).rejects.toBeInstanceOf(KeptFolderGone);
      expect(storage.things.has(AT)).toBe(false);

      storage.putFile(`${AT}/a.md`, "back");
      expect(await kept.isKnownGone(folderId)).toBe(false);
      expect(await text("a.md")).toBe("back");
    },
  );

  it("isn't gone while its disk isn't mounted, which no listing takes for deleted either", async () => {
    const { files, kept, filesSpace, folderId, storage, write, text } = await aKeptFolder();
    await write("a.md", "a");
    const mounted = new Map(storage.things);
    storage.drop("work");
    storage.drop(".office");
    const isUnmounted = { kind: "unreachable", message: expect.stringContaining("isn't mounted") };

    await expect(text("a.md")).rejects.toMatchObject(isUnmounted);
    await expect(write("b.md", "b")).rejects.toMatchObject(isUnmounted);
    await expect(kept.isGone(folderId)).rejects.toMatchObject(isUnmounted);
    expect(await kept.isKnownGone(folderId)).toBe(false);
    expect((await files.filesSpaces.get(filesSpace.id)).unreachable).not.toBeNull();
    for (const listed of [null, folderId]) {
      await expect(files.filesSpaceIndex.folderPage(filesSpace.id, listed)).rejects.toMatchObject(
        isUnmounted,
      );
    }
    await expect(files.filesSpaceIndex.rescan(filesSpace.id, ANN)).rejects.toMatchObject(
      isUnmounted,
    );

    for (const [path, thing] of mounted) storage.things.set(path, thing);
    expect(await text("a.md")).toBe("a");
    expect(await kept.locate(folderId)).toMatchObject({ path: AT });
  });

  it("keeps the folder while its storage is Unreachable, and asks each storage again", async () => {
    const { files, kept, filesSpace, folderId, storage } = await aKeptFolder();
    const { filesSpace: cloud } = await files.addLocal("Cloud", "/data/cloud");
    storage.fail = new StorageFailure("unreachable", "timed out");

    await expect(kept.read(folderId, "a.md", WHOLE)).rejects.toMatchObject({
      kind: "unreachable",
      filesSpaceName: "NAS",
    });
    expect(await kept.locate(folderId)).toMatchObject({ path: AT });
    await expect(kept.refuseUnlessAnswering([cloud.id, filesSpace.id])).rejects.toMatchObject({
      filesSpaceName: "NAS",
    });
    storage.fail = undefined;
    await kept.refuseUnlessAnswering([cloud.id, filesSpace.id]);
    expect((await files.filesSpaces.get(filesSpace.id)).unreachable).toBeNull();
  });
});
