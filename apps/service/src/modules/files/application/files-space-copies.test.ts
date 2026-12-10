import { describe, expect, it } from "vitest";
import { COPY_CANCELLED_ERROR, COPY_CUT_BY_RESTART_ERROR } from "../domain/files-space-copy.js";
import {
  FilesSpaceCopyEnded,
  FilesSpaceCopyProgressed,
  FilesSpaceStorageChanged,
} from "../domain/files-space-events.js";
import { FilesSpaceBeingCopied, FilesSpaceRefused } from "../domain/files-space-refused.js";
import { StorageCredential } from "../domain/storage-credential.js";
import { StorageFailure } from "../domain/storage-failure.js";
import { FilesSpaceStorageForTests } from "../ports/files-ports.fixtures.js";
import type { WriteStart, WriteToken } from "../ports/files-space-storage.js";
import { ANN, filesTestbed } from "./files-application.fixtures.js";

const OLD_FOLDER = "/data/docs";
const NEW_FOLDER = "/data/new-docs";
const TO_NEW_FOLDER = { settings: { kind: "local-disk" }, rootFolder: NEW_FOLDER } as const;

async function setup() {
  const files = filesTestbed();
  const { filesSpace, storage } = await files.addLocal("Docs", OLD_FOLDER, (disk) => {
    disk.putFile("guides/deep/setup.md", "# Setup");
    disk.putFile("guides/intro.md", "# Intro");
    disk.putFile("notes.txt", "first notes");
    disk.putFolder("empty");
  });
  const idOf = (path: string): string | undefined => files.index.atPath(filesSpace.id, path)?.id;
  const newStorage = files.adapters.storageAt(NEW_FOLDER);
  const newestCopy = async () =>
    (await files.copiesService.newest([filesSpace.id])).get(filesSpace.id);
  return { files, filesSpace, storage, newStorage, idOf, newestCopy };
}

/** A promise and the function that resolves it, to hold a copy partway. */
class Held {
  release: () => void = () => undefined;
  readonly promise = new Promise<void>((resolve) => {
    this.release = resolve;
  });
}

function held(): Held {
  return new Held();
}

/**
 * Holds the new place as it begins its `nth` write, until released; the connection check's own
 * write is the first when the copy starts through a storage change.
 */
function holdAtWrite(storage: FilesSpaceStorageForTests, nth: number) {
  const reached = held();
  const hold = held();
  const beginWrite = storage.beginWrite.bind(storage);
  let writes = 0;
  storage.beginWrite = async (path: string, start: WriteStart): Promise<WriteToken> => {
    writes += 1;
    if (writes === nth) {
      reached.release();
      await hold.promise;
    }
    return beginWrite(path, start);
  };
  return { reached: reached.promise, release: hold.release };
}

describe("Changing a Files space's storage: Use what is there", () => {
  it("switches at once and rescans, a file at the same path keeping its id, on its History", async () => {
    const { files, filesSpace, newStorage, idOf } = await setup();
    const notesId = idOf("notes.txt");
    newStorage.putFile("notes.txt", "notes there");
    newStorage.putFile("there.md", "only there");

    const changed = await files.filesSpaces.changeStorage(
      filesSpace.id,
      { ...TO_NEW_FOLDER, credentials: {}, files: "use-what-is-there" },
      ANN,
    );

    expect(changed).toMatchObject({ rootFolder: NEW_FOLDER });
    expect(idOf("notes.txt")).toBe(notesId);
    expect(idOf("there.md")).toBeDefined();
    expect(idOf("guides/intro.md")).toBeUndefined();
    expect(files.history.entries.at(-1)).toMatchObject({
      change: "storage-changed",
      detail: { toStorageKind: "local-disk", copied: false },
      madeBy: ANN,
    });
    expect(files.published.some((event) => event instanceof FilesSpaceStorageChanged)).toBe(true);
  });

  it("refuses a change of the place that doesn't say what happens to the files", async () => {
    const { files, filesSpace } = await setup();

    await expect(
      files.filesSpaces.changeStorage(
        filesSpace.id,
        { ...TO_NEW_FOLDER, credentials: {}, files: undefined },
        ANN,
      ),
    ).rejects.toEqual(
      new FilesSpaceRefused([
        "Choose what happens to the files: Copy the files there, or Use what is there.",
      ]),
    );
  });
});

describe("Changing a Files space's storage: Copy the files there", () => {
  it("copies every file and folder, the bin's too, then switches, ids, bin items and links kept", async () => {
    const { files, filesSpace, storage, newStorage, idOf, newestCopy } = await setup();
    const binned = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: idOf("guides/intro.md") ?? "" },
      ANN,
    );
    const ids = { notes: idOf("notes.txt"), setup: idOf("guides/deep/setup.md") };

    await files.filesSpaces.changeStorage(
      filesSpace.id,
      { ...TO_NEW_FOLDER, credentials: {}, files: "copy" },
      ANN,
    );
    await files.copiesService.whenEnded(filesSpace.id);

    expect(newStorage.textAt("notes.txt")).toBe("first notes");
    expect(newStorage.textAt("guides/deep/setup.md")).toBe("# Setup");
    expect((await newStorage.stat("empty"))?.kind).toBe("folder");
    expect(newStorage.textAt(binned.binPath)).toBe("# Intro");
    expect(storage.textAt("notes.txt")).toBe("first notes");
    expect(await files.filesSpaces.get(filesSpace.id)).toMatchObject({ rootFolder: NEW_FOLDER });
    expect({ notes: idOf("notes.txt"), setup: idOf("guides/deep/setup.md") }).toEqual(ids);
    expect(files.index.atPath(filesSpace.id, "notes.txt")?.changeTag).toBe(
      (await newStorage.stat("notes.txt"))?.changeTag,
    );
    expect(
      (await files.binService.page(filesSpace.id, {}, undefined)).items.map(({ id }) => id),
    ).toEqual([binned.id]);
    expect(await newestCopy()).toMatchObject({
      state: "switched",
      files: { done: 3, total: 3 },
      bytes: { done: 7 + 7 + 11, total: 7 + 7 + 11 },
    });
    expect(files.history.entries.at(-1)).toMatchObject({
      change: "storage-changed",
      detail: { copied: true },
    });
    expect(files.copyGate.isCopying(filesSpace.id)).toBe(false);
  });

  it("refuses a new place that holds more than .office/, naming what is there", async () => {
    const { files, filesSpace, newStorage, newestCopy } = await setup();
    newStorage.putFile("old.txt", "old");
    newStorage.putFolder("photos");

    await expect(
      files.filesSpaces.changeStorage(
        filesSpace.id,
        { ...TO_NEW_FOLDER, credentials: {}, files: "copy" },
        ANN,
      ),
    ).rejects.toEqual(
      new FilesSpaceRefused([
        "The new storage isn't empty: it holds old.txt, photos. Copy the files only to an empty place, or Use what is there.",
      ]),
    );
    expect(await newestCopy()).toBeUndefined();
  });

  it("is read-only while it copies: writes refused with the spec's words, reads from the old place, uploads aborted, no change or removal", async () => {
    const { files, filesSpace, newStorage, idOf } = await setup();
    const upload = await files.uploads.begin(
      { filesSpaceId: filesSpace.id, folderId: null, name: "big.bin", size: 3, onClash: "ask" },
      ANN,
    );
    const holding = holdAtWrite(newStorage, 3);

    await files.filesSpaces.changeStorage(
      filesSpace.id,
      { ...TO_NEW_FOLDER, credentials: {}, files: "copy" },
      ANN,
    );
    await holding.reached;

    expect(await files.uploadRepository.ofFilesSpace(filesSpace.id)).toEqual([]);
    expect(upload.id).toBeDefined();
    const writing = files.files.writeFile(
      {
        filesSpaceId: filesSpace.id,
        folderId: null,
        name: "new.txt",
        content: "x",
        onClash: "ask",
      },
      ANN,
    );
    await expect(writing).rejects.toBeInstanceOf(FilesSpaceBeingCopied);
    await expect(writing).rejects.toMatchObject({
      reasons: [
        "Not done: Docs is being copied to its new storage (1 of 3 files). Try again once the copy ends.",
      ],
    });
    const read = await files.fileReads.fileToRead(filesSpace.id, {
      entryId: idOf("notes.txt") ?? "",
    });
    expect(read.size).toBe(11);
    await expect(files.filesSpaces.remove(filesSpace.id, ANN)).rejects.toBeInstanceOf(
      FilesSpaceBeingCopied,
    );
    await expect(files.filesSpaces.rename(filesSpace.id, "Papers", ANN)).rejects.toBeInstanceOf(
      FilesSpaceBeingCopied,
    );
    await expect(
      files.filesSpaces.changeStorage(
        filesSpace.id,
        { ...TO_NEW_FOLDER, credentials: {}, files: "use-what-is-there" },
        ANN,
      ),
    ).rejects.toBeInstanceOf(FilesSpaceBeingCopied);

    holding.release();
    await files.copiesService.whenEnded(filesSpace.id);
    expect(
      await files.files.writeFile(
        {
          filesSpaceId: filesSpace.id,
          folderId: null,
          name: "new.txt",
          content: "x",
          onClash: "ask",
        },
        ANN,
      ),
    ).toMatchObject({ path: "new.txt" });
    expect(newStorage.textAt("new.txt")).toBe("x");
  });

  it("keeps the bin period's deletes waiting until the copy ends", async () => {
    const { files, filesSpace, newStorage, idOf } = await setup();
    await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: idOf("notes.txt") ?? "" },
      ANN,
    );
    await files.schedule.advanceBy(400 * 24 * 60 * 60 * 1000);
    const holding = holdAtWrite(newStorage, 2);
    await files.filesSpaces.changeStorage(
      filesSpace.id,
      { ...TO_NEW_FOLDER, credentials: {}, files: "copy" },
      ANN,
    );
    await holding.reached;

    expect(await files.binService.deleteDue()).toBe(0);

    holding.release();
    await files.copiesService.whenEnded(filesSpace.id);
    expect(await files.binService.deleteDue()).toBe(1);
  });

  it("cancelled, stays on its old place and writable, the partial copy removed", async () => {
    const { files, filesSpace, newStorage, newestCopy } = await setup();
    const holding = holdAtWrite(newStorage, 2);
    await files.filesSpaces.changeStorage(
      filesSpace.id,
      { ...TO_NEW_FOLDER, credentials: {}, files: "copy" },
      ANN,
    );
    await holding.reached;

    const cancelling = files.filesSpaces.cancelCopy(filesSpace.id);
    holding.release();
    const cancelled = await cancelling;

    expect(cancelled.rootFolder).toBe(OLD_FOLDER);
    expect(await newestCopy()).toMatchObject({ state: "cancelled", error: COPY_CANCELLED_ERROR });
    expect(newStorage.things.size).toBe(onlyOfficeFolder(newStorage.things));
    expect(files.copyGate.isCopying(filesSpace.id)).toBe(false);
    expect(files.published.at(-1)).toBeInstanceOf(FilesSpaceCopyEnded);
    expect(files.published.some((event) => event instanceof FilesSpaceCopyProgressed)).toBe(true);
    await expect(files.filesSpaces.cancelCopy(filesSpace.id)).rejects.toEqual(
      new FilesSpaceRefused(["Docs isn't being copied."]),
    );
  });

  it("failing partway, removes the partial copy and records the error, its credentials hidden", async () => {
    const { files, filesSpace, newStorage, newestCopy } = await setup();
    const secret = "s3cret-of-the-new-place";
    const beginWrite = newStorage.beginWrite.bind(newStorage);
    let writes = 0;
    newStorage.beginWrite = (path: string, start: WriteStart) => {
      writes += 1;
      return writes === 2
        ? Promise.reject(new StorageFailure("unreachable", `Refused with ${secret}`))
        : beginWrite(path, start);
    };
    const credential = StorageCredential.of(secret);
    if (credential === undefined) throw new Error("A credential is never empty here.");

    await files.copiesService.start(
      await files.filesSpaces.get(filesSpace.id),
      TO_NEW_FOLDER,
      { password: credential },
      ANN,
    );
    await files.copiesService.whenEnded(filesSpace.id);

    const copy = await newestCopy();
    expect(copy).toMatchObject({ state: "failed" });
    expect(copy?.error).not.toContain(secret);
    expect(copy?.error).toContain("Refused with [secret Docs password]");
    expect(newStorage.things.size).toBe(onlyOfficeFolder(newStorage.things));
    expect(await files.filesSpaces.get(filesSpace.id)).toMatchObject({
      rootFolder: OLD_FOLDER,
      unreachable: null,
    });
    expect(files.copyGate.isCopying(filesSpace.id)).toBe(false);
    expect(await files.repository.credentials(filesSpace.id, "new")).toEqual({});
  });

  it("once switched, keeps the new place's files and writable even when what follows fails", async () => {
    const { files, filesSpace, newStorage, newestCopy } = await setup();
    const holding = holdAtWrite(newStorage, 2);
    await files.filesSpaces.changeStorage(
      filesSpace.id,
      { ...TO_NEW_FOLDER, credentials: {}, files: "copy" },
      ANN,
    );
    await holding.reached;
    files.credentialMasks.refresh = () => Promise.reject(new Error("The database went away."));

    holding.release();
    await files.copiesService.whenEnded(filesSpace.id);

    expect(await newestCopy()).toMatchObject({ state: "switched" });
    expect(await files.filesSpaces.get(filesSpace.id)).toMatchObject({ rootFolder: NEW_FOLDER });
    expect(newStorage.textAt("notes.txt")).toBe("first notes");
    expect(files.copyGate.isCopying(filesSpace.id)).toBe(false);
  });

  it("cut by a restart, fails as The Office starts, the partial copy removed", async () => {
    const { files, filesSpace, newStorage, newestCopy } = await setup();
    await files.copies.start(
      {
        id: "copy-cut",
        filesSpaceId: filesSpace.id,
        to: TO_NEW_FOLDER,
        startedBy: ANN.author,
        startedAt: files.schedule.now(),
      },
      {},
    );
    newStorage.putFolder(".office");
    newStorage.putFile("notes.txt", "first notes");
    newStorage.putFile("guides/intro.md", "# Intro");
    newStorage.putFile(".office/bin/abc/notes.txt", "old notes");

    await files.copiesService.failCutByRestart();

    expect(await newestCopy()).toMatchObject({
      state: "failed",
      error: COPY_CUT_BY_RESTART_ERROR,
    });
    expect([...newStorage.things.keys()].filter((path) => path !== "")).toEqual([".office"]);
    expect(await files.filesSpaces.get(filesSpace.id)).toMatchObject({ rootFolder: OLD_FOLDER });
  });
});

/** How many things the new place holds when the copy left only `.office/` and what it holds. */
function onlyOfficeFolder(things: ReadonlyMap<string, unknown>): number {
  return [...things.keys()].filter(
    (path) => path === "" || path === ".office" || path.startsWith(".office/"),
  ).length;
}
