import { describe, expect, it, vi } from "vitest";
import { FilesSpaceEntryMoved, type MadeBy } from "../domain/files-space-events.js";
import { KeptFolderGone, type FilesSpacePath } from "../domain/kept-folder.js";
import { pathKey } from "../domain/names.js";
import { StorageFailure } from "../domain/storage-failure.js";
import { ANN, eventLike, filesTestbed } from "./files-application.fixtures.js";

const TOOL: MadeBy = {
  author: { kind: "office", tool: { id: "tool-radar", name: "Release radar" } },
  askedBy: null,
};
const FROM = "tools/Release radar";
const TO = "apps/Release radar";

/** A tool's folder with files on NAS, and `apps` to move it to on Cloud and on NAS itself. */
async function twoSpaces() {
  const files = filesTestbed();
  const { filesSpace: nas, storage: source } = await files.addLocal("NAS", "/data/nas", (disk) => {
    disk.putFile(`${FROM}/a.md`, "a");
    disk.putFile(`${FROM}/deep/b.md`, "bb");
    disk.putFolder(`${FROM}/empty`);
    disk.putFolder("apps");
  });
  const { filesSpace: cloud, storage: target } = await files.addLocal(
    "Cloud",
    "/data/cloud",
    (disk) => disk.putFolder("apps"),
  );
  const idAt = (filesSpaceId: string, path: string) => {
    const entry = files.index.atPath(filesSpaceId, path);
    if (entry === undefined) throw new Error(`Nothing indexed at ${path}.`);
    return entry.id;
  };
  const folderId = idAt(nas.id, FROM);
  const landings: [FilesSpacePath, FilesSpacePath][] = [];
  const cancel = new AbortController();
  const moveTo = (filesSpaceId: string, landing?: () => Promise<void>) =>
    files.keptFolders.moveWhole(
      {
        folderId,
        toFilesSpaceId: filesSpaceId,
        toFolderId: idAt(filesSpaceId, "apps"),
        signal: cancel.signal,
        landing: async (from, to) => {
          landings.push([from, to]);
          await landing?.();
        },
      },
      TOOL,
    );
  const from = { filesSpaceId: nas.id, path: FROM };
  const to = { filesSpaceId: cloud.id, path: TO };
  const toWithin = { filesSpaceId: nas.id, path: TO };
  return {
    files,
    kept: files.keptFolders,
    nas,
    cloud,
    source,
    target,
    folderId,
    idAt,
    landings,
    cancel,
    moveTo,
    from,
    to,
    toWithin,
  };
}

type Spaces = Awaited<ReturnType<typeof twoSpaces>>;

/** The folder is whole at its source, and the tool's calls still reach it there. */
async function expectWholeAtSource({ files, kept, source, folderId }: Spaces) {
  expect(source.textAt(`${FROM}/a.md`)).toBe("a");
  expect(source.textAt(`${FROM}/deep/b.md`)).toBe("bb");
  expect(await kept.locate(folderId)).toMatchObject({ filesSpaceName: "NAS", path: FROM });
  expect(files.published.some((event) => event instanceof FilesSpaceEntryMoved)).toBe(false);
}

function failing(kind: StorageFailure["kind"] = "refused-by-the-storage") {
  return () => Promise.reject(new StorageFailure(kind, "no more"));
}

describe("KeptFolders.moveWhole to another Files space", () => {
  it("copies, places it with every id, records the move, then deletes the source", async () => {
    const spaces = await twoSpaces();
    const { files, kept, source, target, folderId, landings, from, to, nas, cloud } = spaces;
    const deepId = spaces.idAt(nas.id, `${FROM}/deep/b.md`);

    const moved = await spaces.moveTo(cloud.id, () => {
      expect([...target.things.keys()].filter((path) => path.startsWith("apps/"))).toEqual([]);
      return Promise.resolve();
    });

    expect(landings).toEqual([[from, to]]);
    expect(moved).toEqual({
      state: "moved",
      leftBehind: null,
      folder: await kept.locate(folderId),
    });
    expect(await kept.locate(folderId)).toMatchObject({ filesSpaceName: "Cloud", path: TO });
    expect(target.textAt(`${TO}/deep/b.md`)).toBe("bb");
    expect(target.things.get(`${TO}/empty`)?.kind).toBe("folder");
    expect(files.index.atPath(cloud.id, `${TO}/deep/b.md`)?.id).toBe(deepId);
    expect(source.things.has(FROM)).toBe(false);
    expect(files.index.atPath(nas.id, FROM)).toBeUndefined();
    expect(files.published).toContainEqual(
      eventLike(new FilesSpaceEntryMoved(nas.id, folderId, FROM, cloud.id, TO, TOOL)),
    );
    expect(files.history.entries.at(-1)).toMatchObject({ change: "move", path: FROM, toPath: TO });
  });

  it("lands at a free name, and does nothing for the folder it is in", async () => {
    const spaces = await twoSpaces();
    spaces.target.putFile(`${TO}/someone.md`, "theirs");

    expect(await spaces.moveTo(spaces.cloud.id)).toMatchObject({
      state: "moved",
      folder: { path: `${TO} (2)` },
    });
    expect(await spaces.moveTo(spaces.cloud.id)).toMatchObject({ state: "moved" });
    expect(spaces.landings).toHaveLength(1);
    expect([...spaces.target.things.keys()].filter((path) => path.startsWith(`${TO}/`))).toEqual([
      `${TO}/someone.md`,
    ]);
  });

  it("stays whole when the copy fails, removing what was copied", async () => {
    const spaces = await twoSpaces();
    const { target } = spaces;
    const write = target.writePart.bind(target);
    const parts = vi.spyOn(target, "writePart").mockImplementationOnce(write);
    parts.mockImplementation(failing());

    const stayed = await spaces.moveTo(spaces.cloud.id);

    expect(stayed).toEqual({
      state: "stayed",
      why: "Cloud: no more",
      unreachable: false,
      leftBehind: null,
    });
    expect(target.things.has(TO)).toBe(false);
    await expectWholeAtSource(spaces);
  });

  it("says what it couldn't remove once the new storage is away, which is removed later", async () => {
    const spaces = await twoSpaces();
    const { files, kept, target, cloud, to } = spaces;
    vi.spyOn(target, "completeWrite").mockImplementationOnce(() => {
      target.fail = new StorageFailure("unreachable", "timed out");
      return Promise.reject(target.fail);
    });

    const stayed = await spaces.moveTo(cloud.id);

    expect(stayed).toMatchObject({
      state: "stayed",
      why: "Cloud can't be reached.",
      unreachable: true,
      leftBehind: { ...to },
    });
    expect((await files.filesSpaces.get(cloud.id)).unreachable).not.toBeNull();
    await expectWholeAtSource(spaces);

    expect(await kept.removeLeftBehind(to, TOOL)).toMatchObject({
      ...to,
      error: "Cloud can't be reached.",
    });
    target.fail = undefined;
    expect(await kept.removeLeftBehind(to, TOOL)).toBeNull();
    expect(target.things.has(TO)).toBe(false);
    expect([...files.bin.items.values()]).toMatchObject([{ wasAt: TO, filesSpaceId: cloud.id }]);
    expect(await kept.removeLeftBehind(to, TOOL)).toBeNull();
  });

  it("is moved when only the source's delete fails, naming what is left", async () => {
    const spaces = await twoSpaces();
    vi.spyOn(spaces.source, "delete").mockImplementation(failing("not-allowed"));

    const moved = await spaces.moveTo(spaces.cloud.id);

    expect(moved).toMatchObject({
      state: "moved",
      folder: { path: TO, filesSpaceName: "Cloud" },
      leftBehind: { ...spaces.from, error: "NAS: no more" },
    });
    expect(spaces.target.textAt(`${TO}/a.md`)).toBe("a");
  });

  it("stays when cancelled between two files, and before anything is written", async () => {
    const spaces = await twoSpaces();
    const { target, cancel } = spaces;
    const complete = target.completeWrite.bind(target);
    vi.spyOn(target, "completeWrite").mockImplementation(async (token) => {
      await complete(token);
      cancel.abort();
    });
    const cancelled = {
      state: "stayed",
      why: "Cancelled.",
      unreachable: false,
      leftBehind: null,
    };

    expect(await spaces.moveTo(spaces.cloud.id)).toEqual(cancelled);
    expect(target.things.has(TO)).toBe(false);
    expect(await spaces.moveTo(spaces.cloud.id)).toEqual(cancelled);
    expect(await spaces.moveTo(spaces.nas.id)).toEqual(cancelled);
    expect(spaces.landings).toHaveLength(1);
    await expectWholeAtSource(spaces);
  });

  it("stays when the folder changed as it was copied, so the change isn't deleted", async () => {
    const spaces = await twoSpaces();
    const complete = spaces.target.completeWrite.bind(spaces.target);
    vi.spyOn(spaces.target, "completeWrite").mockImplementation(async (token) => {
      await complete(token);
      spaces.source.putFile(`${FROM}/late.md`, "late");
    });

    expect(await spaces.moveTo(spaces.cloud.id)).toMatchObject({
      state: "stayed",
      why: `${FROM} changed while it was moved. Move it again.`,
      leftBehind: null,
    });
    expect(spaces.source.textAt(`${FROM}/late.md`)).toBe("late");
    expect(spaces.target.things.has(TO)).toBe(false);
  });

  it("stays while a Files space is being copied, or where it would nest in a Project space", async () => {
    const spaces = await twoSpaces();
    const { files, cloud } = spaces;
    await files.copyGate.beginCopy(cloud.id, "Cloud", 3);
    expect(await spaces.moveTo(cloud.id)).toMatchObject({
      state: "stayed",
      why: expect.stringContaining("Cloud is being copied to its new storage") as string,
    });
    files.copyGate.endCopy(cloud.id);

    files.projectNames.names.set("website", "Website");
    await files.projectSpaces.set(
      "website",
      { filesSpaceId: cloud.id, folderId: spaces.idAt(cloud.id, "apps") },
      ANN,
    );
    files.projectSpaceRepository.toolsFolder = {
      filesSpaceId: spaces.nas.id,
      folderEntryId: spaces.folderId,
      setBy: ANN.author,
      setAt: files.schedule.now(),
    };
    expect(await spaces.moveTo(cloud.id)).toMatchObject({
      state: "stayed",
      why: expect.stringContaining("Website's Project space") as string,
    });
    expect(spaces.landings).toEqual([]);
    await expectWholeAtSource(spaces);
  });

  it("stays while the old storage's disk isn't mounted, which is no fault of the new one", async () => {
    const spaces = await twoSpaces();
    const { files, nas, cloud, source } = spaces;
    source.drop("tools");
    source.drop(".office");

    expect(await spaces.moveTo(cloud.id)).toMatchObject({
      state: "stayed",
      why: "NAS can't be reached.",
      unreachable: true,
      leftBehind: null,
    });
    expect((await files.filesSpaces.get(nas.id)).unreachable).not.toBeNull();
    expect((await files.filesSpaces.get(cloud.id)).unreachable).toBeNull();
  });

  it("throws for a folder that is gone", async () => {
    const spaces = await twoSpaces();
    spaces.source.drop(FROM);
    await expect(spaces.moveTo(spaces.cloud.id)).rejects.toBeInstanceOf(KeptFolderGone);
    await expect(spaces.moveTo(spaces.nas.id)).rejects.toBeInstanceOf(KeptFolderGone);
  });
});

describe("KeptFolders.moveWhole within one Files space", () => {
  it("moves it on the storage, telling its landing first", async () => {
    const spaces = await twoSpaces();
    const moved = await spaces.moveTo(spaces.nas.id, () => {
      expect(spaces.source.things.has(FROM)).toBe(true);
      return Promise.resolve();
    });

    expect(moved).toMatchObject({ state: "moved", folder: { path: TO }, leftBehind: null });
    expect(spaces.landings).toEqual([[spaces.from, spaces.toWithin]]);
    expect(spaces.source.textAt(`${TO}/deep/b.md`)).toBe("bb");
  });

  it("deletes nothing when the storage's move fails, naming a part of a copy", async () => {
    const spaces = await twoSpaces();
    const { source, toWithin } = spaces;
    vi.spyOn(source, "move").mockImplementationOnce(() => {
      source.putFile(`${TO}/a.md`, "a");
      return failing()();
    });

    expect(await spaces.moveTo(spaces.nas.id)).toEqual({
      state: "stayed",
      why: "NAS: no more",
      unreachable: false,
      leftBehind: { ...toWithin, error: "NAS: no more" },
    });
    expect(source.textAt(`${TO}/a.md`)).toBe("a");
    await expectWholeAtSource(spaces);
  });

  it("is moved when the storage copied all of it and failed only deleting the source", async () => {
    const spaces = await twoSpaces();
    const { files, kept, source, folderId } = spaces;
    vi.spyOn(source, "move").mockImplementationOnce(async (from, to) => {
      await source.copy(from, to);
      source.drop(`${FROM}/a.md`);
      return failing()();
    });

    expect(await spaces.moveTo(spaces.nas.id)).toMatchObject({
      state: "moved",
      folder: { folderId, path: TO },
      leftBehind: spaces.from,
    });
    expect(await kept.list(folderId, "", undefined)).toMatchObject({
      entries: [{ path: "deep" }, { path: "empty" }, { path: "a.md" }],
    });
    expect(files.published.filter((event) => event instanceof FilesSpaceEntryMoved)).toHaveLength(
      1,
    );
  });

  it("isn't taken in by a folder another writer put at its landing", async () => {
    const spaces = await twoSpaces();
    const { source, nas } = spaces;
    source.drop(`${FROM}/deep`);
    source.drop(`${FROM}/a.md`);
    source.drop(`${FROM}/empty`);

    const stayed = await spaces.moveTo(nas.id, () => {
      source.putFolder(TO);
      return Promise.resolve();
    });

    expect(stayed).toMatchObject({ state: "stayed", leftBehind: null });
    expect(source.things.has(FROM)).toBe(true);
  });
});

describe("KeptFolders.settleMove", () => {
  it("leaves a folder placed at the new place there, naming a source not deleted yet", async () => {
    const spaces = await twoSpaces();
    const { kept, from, to, folderId, source } = spaces;
    vi.spyOn(source, "delete").mockImplementationOnce(failing());
    await spaces.moveTo(spaces.cloud.id);

    expect(await kept.settleMove(folderId, from, to, TOOL)).toMatchObject({
      state: "moved",
      folder: { path: TO },
      leftBehind: { ...from, error: "The Office restarted." },
    });
    expect(await kept.removeLeftBehind(from, TOOL)).toBeNull();
    expect(source.things.has(FROM)).toBe(false);
    expect(await kept.settleMove(folderId, from, to, TOOL)).toMatchObject({
      state: "moved",
      leftBehind: null,
    });
  });

  it("keeps a folder half copied at its source, and removes the part copied", async () => {
    const spaces = await twoSpaces();
    const { kept, from, to, folderId, target } = spaces;
    target.putFile(`${TO}/a.md`, "a");

    expect(await kept.settleMove(folderId, from, to, TOOL)).toEqual({
      state: "stayed",
      why: "The Office restarted.",
      unreachable: false,
      leftBehind: null,
    });
    expect(target.things.has(TO)).toBe(false);
    await expectWholeAtSource(spaces);

    target.putFile(`${TO}/a.md`, "a");
    target.fail = new StorageFailure("unreachable", "timed out");
    expect(await kept.settleMove(folderId, from, to, TOOL)).toMatchObject({
      state: "stayed",
      leftBehind: { ...to, error: "Cloud can't be reached." },
    });
  });

  it("never takes a copy for the folder once the source isn't there: it is left, and listed", async () => {
    const spaces = await twoSpaces();
    const { kept, from, to, folderId, source, target } = spaces;
    target.putFile(`${TO}/a.md`, "a");
    source.drop(FROM);

    expect(await kept.settleMove(folderId, from, to, TOOL)).toEqual({
      state: "stayed",
      why: "The Office restarted.",
      unreachable: false,
      leftBehind: { ...to, error: "The Office restarted." },
    });
    expect(target.textAt(`${TO}/a.md`)).toBe("a");
    expect(await kept.locate(folderId)).toMatchObject(from);
  });

  it("deletes no copy while the source can't be seen", async () => {
    const spaces = await twoSpaces();
    const { kept, from, to, folderId, source, target } = spaces;
    target.putFile(`${TO}/a.md`, "a");
    source.fail = new StorageFailure("unreachable", "timed out");

    expect(await kept.settleMove(folderId, from, to, TOOL)).toMatchObject({
      state: "stayed",
      why: "NAS can't be reached.",
      unreachable: true,
      leftBehind: to,
    });
    expect(target.textAt(`${TO}/a.md`)).toBe("a");
  });

  it("places a folder renamed on its storage that the index never heard of", async () => {
    const spaces = await twoSpaces();
    const { files, kept, nas, from, toWithin, folderId, source } = spaces;
    const deepId = spaces.idAt(nas.id, `${FROM}/deep/b.md`);
    await source.move(FROM, TO);

    expect(await kept.settleMove(folderId, from, toWithin, TOOL)).toMatchObject({
      state: "moved",
      folder: { folderId, path: TO },
      leftBehind: null,
    });
    expect(files.index.atPath(nas.id, `${TO}/deep/b.md`)?.id).toBe(deepId);
    expect(files.index.atPath(nas.id, FROM)).toBeUndefined();
  });

  it("sends a part copied within one Files space to the bin, never deleting it for good", async () => {
    const spaces = await twoSpaces();
    const { files, kept, from, toWithin, folderId, source } = spaces;
    source.putFile(`${TO}/a.md`, "a");

    expect(await kept.settleMove(folderId, from, toWithin, TOOL)).toMatchObject({
      state: "stayed",
      leftBehind: null,
    });
    const [item] = [...files.bin.items.values()];
    expect(source.textAt(`${item?.binPath}/a.md`)).toBe("a");
    await expectWholeAtSource(spaces);
  });

  it("keeps where a user moved the folder since, and says when it is nowhere", async () => {
    const spaces = await twoSpaces();
    const { files, kept, nas, from, to, folderId } = spaces;
    await files.index.place({
      id: folderId,
      filesSpaceId: nas.id,
      parentId: spaces.idAt(nas.id, "apps"),
      name: "Mine",
      path: "apps/Mine",
      pathKey: pathKey("apps/Mine"),
      kind: "folder",
    });
    expect(await kept.settleMove(folderId, from, to, TOOL)).toMatchObject({
      state: "moved",
      folder: { path: "apps/Mine" },
    });

    const other = await twoSpaces();
    other.source.drop(FROM);
    await expect(
      other.kept.settleMove(other.folderId, other.from, other.to, TOOL),
    ).rejects.toBeInstanceOf(KeptFolderGone);
  });
});

/** A storage that moves by copying, as S3 does, and fails with one path still to delete. */
function stoppingPartway({ source }: Spaces, stillAtSource: string) {
  vi.spyOn(source, "move").mockImplementationOnce(async (from, to) => {
    await source.copy(from, to);
    const left = source.things.get(stillAtSource);
    source.drop(from);
    source.putFolder(from);
    if (left) source.things.set(stillAtSource, left);
    return failing()();
  });
}

function rename({ kept, folderId, landings }: Spaces, name = "Radar") {
  return kept.rename(
    { folderId, name, landing: async (from, to) => void landings.push([from, to]) },
    TOOL,
  );
}

describe("KeptFolders.rename", () => {
  const RENAMED = "tools/Radar";

  it("is done when the storage copied all of it and failed deleting the rest", async () => {
    const spaces = await twoSpaces();
    stoppingPartway(spaces, `${FROM}/a.md`);

    expect(await rename(spaces)).toMatchObject({
      state: "moved",
      folder: { path: RENAMED },
      leftBehind: spaces.from,
    });
    expect(spaces.landings).toEqual([[spaces.from, { ...spaces.from, path: RENAMED }]]);
    expect(spaces.source.textAt(`${RENAMED}/deep/b.md`)).toBe("bb");
    expect(spaces.files.history.entries.at(-1)).toMatchObject({
      change: "rename",
      path: FROM,
      toPath: RENAMED,
    });
  });

  it("is settled after a restart, whichever end holds all of it", async () => {
    const done = await twoSpaces();
    await done.source.copy(FROM, RENAMED);
    done.source.drop(`${FROM}/a.md`);
    const to = { ...done.from, path: RENAMED };
    expect(await done.kept.settleMove(done.folderId, done.from, to, TOOL)).toMatchObject({
      state: "moved",
      folder: { folderId: done.folderId, path: RENAMED },
      leftBehind: done.from,
    });

    const begun = await twoSpaces();
    begun.source.putFile(`${RENAMED}/a.md`, "a");
    const landing = { ...begun.from, path: RENAMED };
    expect(await begun.kept.settleMove(begun.folderId, begun.from, landing, TOOL)).toMatchObject({
      state: "stayed",
      leftBehind: null,
    });
    await expectWholeAtSource(begun);
  });

  it("to a new case alone stays, whole, when a storage blind to case refuses it", async () => {
    const spaces = await twoSpaces();
    const { source } = spaces;
    const stat = source.stat.bind(source);
    source.stat = (path) => stat(path.replace("tools/release radar", FROM));
    vi.spyOn(source, "move").mockImplementationOnce(failing());

    expect(await rename(spaces, "release radar")).toMatchObject({
      state: "stayed",
      leftBehind: null,
    });
    await expectWholeAtSource(spaces);
  });
});
