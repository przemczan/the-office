import { describe, expect, it } from "vitest";
import {
  FilesSpaceAdded,
  FilesSpaceBecameUnreachable,
  FilesSpaceReachableAgain,
  FilesSpaceRemoved,
} from "../domain/files-space-events.js";
import { FilesSpaceRefused } from "../domain/files-space-refused.js";
import { FilesSpaceStorageFailure } from "../domain/files-space-storage-failure.js";
import { StorageFailure } from "../domain/storage-failure.js";
import { ANN, eventLike, filesTestbed } from "./files-application.fixtures.js";

describe("FilesSpaces", () => {
  it("adds a Files space: checks its storage, makes .office/, reads it whole and says so", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs", (disk) => {
      disk.putFile("guides/setup.md", "# Setup");
    });

    expect(filesSpace).toMatchObject({
      name: "Docs",
      rootFolder: "/data/docs",
      unreachable: null,
      lastAnsweredAt: files.schedule.now(),
    });
    expect(storage.things.get(".office")?.kind).toBe("folder");
    expect([...storage.things.keys()].filter((path) => path.startsWith(".office/"))).toEqual([]);
    expect(storage.calls[0]).toBe("list ");
    expect(storage.calls.some((call) => call.startsWith("delete .office/connection-check-"))).toBe(
      true,
    );
    expect(files.index.atPath(filesSpace.id, "guides/setup.md")).toMatchObject({
      kind: "file",
      text: true,
    });
    expect(files.published).toEqual([expect.any(FilesSpaceAdded)]);
    expect(await files.filesSpaces.list()).toEqual([filesSpace]);
  });

  it("refuses a place with every reason it breaks, keeping nothing", async () => {
    const files = filesTestbed([{ name: "Shop", path: "/code/shop" }]);
    await files.addLocal("Docs", "/data/docs");

    const adding = files.filesSpaces.add(
      { name: "Bad", settings: { kind: "local-disk" }, rootFolder: "/code", credentials: {} },
      ANN,
    );
    await expect(adding).rejects.toEqual(
      new FilesSpaceRefused(["The folder holds Shop's folder."]),
    );
    const overlapping = files.filesSpaces.add(
      {
        name: "Inner",
        settings: { kind: "local-disk" },
        rootFolder: "/srv/office-data/worktrees",
        credentials: {},
      },
      ANN,
    );
    await expect(overlapping).rejects.toBeInstanceOf(FilesSpaceRefused);

    const inside = await files.filesSpaces
      .add(
        {
          name: "Inside",
          settings: { kind: "local-disk" },
          rootFolder: "/data/docs/inner",
          credentials: {},
        },
        ANN,
      )
      .catch((error: unknown) => error);
    expect((inside as FilesSpaceRefused).reasons).toEqual([
      "The root folder overlaps Docs's: two Files spaces' root folders are never the same folder, nor one inside the other.",
    ]);
    expect((await files.filesSpaces.list()).map(({ name }) => name)).toEqual(["Docs"]);
  });

  it("refuses the add with the storage's error when the connection check fails", async () => {
    const files = filesTestbed();
    files.adapters.storageAt("/data/docs").fail = new StorageFailure(
      "not-allowed",
      "Permission denied: /data/docs",
    );

    await expect(
      files.filesSpaces.add(
        {
          name: "Docs",
          settings: { kind: "local-disk" },
          rootFolder: "/data/docs",
          credentials: {},
        },
        ANN,
      ),
    ).rejects.toEqual(new FilesSpaceRefused(["Permission denied: /data/docs"]));
    expect(await files.filesSpaces.list()).toEqual([]);
    expect(files.published).toEqual([]);
  });

  it("removes a Files space: its rows go, its files stay in the storage", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs", (disk) => {
      disk.putFile("a.txt", "a");
    });

    await files.filesSpaces.remove(filesSpace.id, ANN);

    expect(await files.repository.get(filesSpace.id)).toBeUndefined();
    expect(files.index.atPath(filesSpace.id, "a.txt")).toBeUndefined();
    expect(storage.textAt("a.txt")).toBe("a");
    expect(files.published.at(-1)).toEqual(
      eventLike(new FilesSpaceRemoved(filesSpace.id, "Docs", ANN)),
    );
  });

  it("marks it Unreachable when a call can't reach the storage, and clears that on the next success", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs");
    storage.fail = new StorageFailure("unreachable", "The disk is gone.");

    const failed = await files.storages
      .withStorage(filesSpace, (opened) => opened.list(""))
      .catch((error: unknown) => error);

    expect(failed).toBeInstanceOf(FilesSpaceStorageFailure);
    expect(failed).toMatchObject({ kind: "unreachable", message: "Docs: The disk is gone." });
    const unreachable = await files.filesSpaces.get(filesSpace.id);
    expect(unreachable.unreachable).toEqual({
      error: "The disk is gone.",
      since: files.schedule.now(),
    });
    expect(files.published.at(-1)).toBeInstanceOf(FilesSpaceBecameUnreachable);

    storage.fail = undefined;
    await files.schedule.advanceBy(5_000);
    await files.filesSpaces.tryAgain(filesSpace.id);

    expect(await files.filesSpaces.get(filesSpace.id)).toMatchObject({
      unreachable: null,
      lastAnsweredAt: files.schedule.now(),
    });
    expect(files.published.at(-1)).toEqual(
      eventLike(new FilesSpaceReachableAgain(filesSpace.id, "Docs")),
    );
  });
});
