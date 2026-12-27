import { describe, expect, it } from "vitest";
import { ToolsFolderSet } from "../domain/files-space-events.js";
import { FilesSpaceNotFound, FilesSpaceRefused } from "../domain/files-space-refused.js";
import { ANN, eventLike, filesTestbed, type FilesTestbed } from "./files-application.fixtures.js";

const REFUSED_NESTING =
  "Not done: the tools' folder and Website's Project space can't be one inside the other.";

async function nas(files: FilesTestbed) {
  files.projectNames.names.set("website", "Website");
  const { filesSpace, storage } = await files.addLocal("NAS", "/data/nas", (disk) => {
    disk.putFolder("work/tools/Release radar");
    disk.putFolder("projects/website/designs");
    disk.putFolder("archive");
    disk.putFile("readme.md", "# NAS");
  });
  const id = (path: string) => idAt(files, filesSpace.id, path);
  return { filesSpace, storage, id };
}

function idAt(files: FilesTestbed, filesSpaceId: string, path: string): string {
  const entry = files.index.atPath(filesSpaceId, path);
  if (entry === undefined) throw new Error(`Nothing indexed at ${path}.`);
  return entry.id;
}

/** The tools' folder on `work/tools` and Website's Project space on `projects/website`. */
async function bothSet(files: FilesTestbed) {
  const space = await nas(files);
  const filesSpaceId = space.filesSpace.id;
  await files.toolsFolder.set({ filesSpaceId, folderId: space.id("work/tools") }, ANN);
  await files.projectSpaces.set(
    "website",
    { filesSpaceId, folderId: space.id("projects/website") },
    ANN,
  );
  return { ...space, filesSpaceId };
}

describe("ToolsFolder.set", () => {
  it("keeps the folder by its id, shows where it is and tells of it", async () => {
    const files = filesTestbed();
    const { filesSpace, id } = await nas(files);
    expect(await files.toolsFolder.current()).toBeUndefined();

    const choice = { filesSpaceId: filesSpace.id, folderId: id("work/tools") };
    const shown = await files.toolsFolder.set(choice, ANN);

    expect(shown).toEqual({
      ...choice,
      filesSpaceName: "NAS",
      path: "work/tools",
      unreachable: null,
      lastAnsweredAt: expect.any(Date) as Date,
    });
    expect(await files.toolsFolder.current()).toEqual(shown);
    expect(files.published).toContainEqual(
      eventLike(new ToolsFolderSet(filesSpace.id, choice.folderId, ANN)),
    );
  });

  it.each([
    ["the same folder", "projects/website"],
    ["a folder inside it", "projects/website/designs"],
    ["a folder above it", "projects"],
  ])("refuses %s as a Project space, naming the Project", async (_case, path) => {
    const files = filesTestbed();
    const { filesSpaceId, id } = await bothSet(files);
    const choice = { filesSpaceId, folderId: id(path) };
    const refused = new FilesSpaceRefused([`${path} overlaps Website's Project space.`]);

    await expect(files.toolsFolder.check(choice)).rejects.toEqual(refused);
    await expect(files.toolsFolder.set(choice, ANN)).rejects.toEqual(refused);
    expect(await files.toolsFolder.current()).toMatchObject({ path: "work/tools" });
  });

  it("refuses a file, the root folder and a folder not in the index", async () => {
    const files = filesTestbed();
    const { filesSpace, id } = await nas(files);
    const check = (folderId: string) =>
      files.toolsFolder.check({ filesSpaceId: filesSpace.id, folderId });

    await expect(check(id("readme.md"))).rejects.toThrow("readme.md is a file");
    await expect(check(id(""))).rejects.toThrow("never its root folder");
    await expect(check("nowhere")).rejects.toBeInstanceOf(FilesSpaceNotFound);
  });
});

describe("The tools' folder and the Project spaces", () => {
  it.each(["work/tools", "work/tools/Release radar", "work", ""])(
    "refuses a Project space on %j",
    async (path) => {
      const files = filesTestbed();
      const { filesSpaceId, id } = await bothSet(files);
      await expect(
        files.projectSpaces.set("website", { filesSpaceId, folderId: id(path) }, ANN),
      ).rejects.toThrow(`${path === "" ? "NAS" : path} overlaps the tools' folder.`);
    },
  );

  it("refuses a new folder for a Project space in it, before making it", async () => {
    const files = filesTestbed();
    const { filesSpaceId, storage, id } = await bothSet(files);
    await expect(
      files.projectSpaces.set("website", { filesSpaceId, newFolderIn: id("work/tools") }, ANN),
    ).rejects.toThrow("work/tools/Website overlaps the tools' folder.");
    expect(storage.things.has("work/tools/Website")).toBe(false);
  });

  it.each([
    ["the tools' folder into a Project space", "work/tools", "projects/website"],
    ["a folder holding the tools' folder into one", "work", "projects/website/designs"],
    ["a Project space into the tools' folder", "projects/website", "work/tools"],
    ["a folder holding a Project space into a tool's", "projects", "work/tools/Release radar"],
  ])("refuses moving %s", async (_case, from, into) => {
    const files = filesTestbed();
    const { filesSpaceId, storage, id } = await bothSet(files);
    const move = { filesSpaceId, entryId: id(from), toFolderId: id(into), onClash: "ask" } as const;

    await expect(files.transfers.move(move, ANN)).rejects.toThrow(REFUSED_NESTING);

    expect(storage.things.has(from)).toBe(true);
    expect(files.index.atPath(filesSpaceId, from)).toBeDefined();
  });

  it("refuses the same from another Files space, copying nothing", async () => {
    const files = filesTestbed();
    const { filesSpaceId, id } = await bothSet(files);
    const { filesSpace: cloud, storage } = await files.addLocal("Cloud", "/data/cloud", (disk) => {
      disk.putFolder("site");
    });
    await files.projectSpaces.set(
      "website",
      { filesSpaceId: cloud.id, folderId: idAt(files, cloud.id, "site") },
      ANN,
    );

    await expect(
      files.transfers.move(
        {
          filesSpaceId,
          entryId: id("work"),
          toFilesSpaceId: cloud.id,
          toFolderId: idAt(files, cloud.id, "site"),
          onClash: "ask",
        },
        ANN,
      ),
    ).rejects.toThrow(REFUSED_NESTING);
    expect(storage.things.has("site/work")).toBe(false);
  });

  it("allows a move that nests nothing, one that carries both, and two Project spaces nesting", async () => {
    const files = filesTestbed();
    files.projectNames.names.set("shop", "Shop");
    const { filesSpaceId, id } = await bothSet(files);
    const move = (from: string, into: string) =>
      files.transfers.move(
        { filesSpaceId, entryId: id(from), toFolderId: id(into), onClash: "ask" },
        ANN,
      );
    await files.projectSpaces.set("shop", { filesSpaceId, folderId: id("archive") }, ANN);

    await move("projects/website", "archive");
    await files.files.makeFolder(
      { filesSpaceId, folderId: null, name: "all", onClash: "ask" },
      ANN,
    );
    await move("work", "all");
    await move("projects", "all");
    await files.files.makeFolder(
      { filesSpaceId, folderId: null, name: "deeper", onClash: "ask" },
      ANN,
    );
    await move("all", "deeper");

    expect(await files.toolsFolder.current()).toMatchObject({ path: "deeper/all/work/tools" });
    expect(await files.projectSpaces.of("website")).toMatchObject({ path: "archive/website" });
  });

  it("refuses restoring a folder whose Project space would lie in the tools' folder", async () => {
    const files = filesTestbed();
    const { filesSpace, storage, id } = await nas(files);
    const filesSpaceId = filesSpace.id;
    const designs = id("projects/website/designs");
    const projects = id("projects");
    const item = await files.binService.delete(
      { filesSpaceId, entryId: id("projects/website") },
      ANN,
    );
    // Set on a folder in the bin, as a release before the delete was refused could leave it.
    files.projectSpaceRepository.spaces.set("website", {
      projectId: "website",
      filesSpaceId,
      folderEntryId: designs,
      setBy: ANN.author,
      setAt: files.schedule.now(),
    });
    await files.toolsFolder.set({ filesSpaceId, folderId: projects }, ANN);

    await expect(
      files.binService.restore({ filesSpaceId, binItemId: item.id, onClash: "ask" }, ANN),
    ).rejects.toThrow(REFUSED_NESTING);

    expect(storage.things.has("projects/website")).toBe(false);
    expect(await files.bin.get(filesSpaceId, item.id)).toEqual(item);
  });
});

/** Release radar's and Bins' folders beside `other/tools`, the tools' folder. */
async function toolFolders(files: FilesTestbed) {
  const { filesSpace } = await files.addLocal("NAS", "/data/nas", (disk) => {
    disk.putFolder("other/tools");
    disk.putFolder("left/Release radar/reports");
    disk.putFolder("held/Bins/in");
    disk.putFolder("plain");
  });
  const filesSpaceId = filesSpace.id;
  const id = (path: string) => idAt(files, filesSpaceId, path);
  const ids = [id("left/Release radar"), id("held/Bins")];
  files.keptFolderHolders.add({ keptFolderIds: () => Promise.resolve(ids) });
  await files.toolsFolder.set({ filesSpaceId, folderId: id("other/tools") }, ANN);
  const move = (from: string, into: string) =>
    files.transfers.move(
      { filesSpaceId, entryId: id(from), toFolderId: id(into), onClash: "ask" },
      ANN,
    );
  return { filesSpaceId, id, move };
}

describe("A tool's own folder", () => {
  const REFUSED = "left/Release radar is a tool's own folder";

  it.each([
    ["the tools' folder", "other/tools"],
    ["a folder holding it", "other"],
    ["another tool's folder", "held/Bins"],
    ["a folder holding that", "held"],
  ])("takes no move of %s into it", async (_case, from) => {
    const files = filesTestbed();
    const { filesSpaceId, move } = await toolFolders(files);
    await expect(move(from, "left/Release radar")).rejects.toThrow(REFUSED);
    await expect(move(from, "left/Release radar/reports")).rejects.toThrow(REFUSED);
    expect(files.index.atPath(filesSpaceId, from)).toBeDefined();
  });

  it("takes any other folder, moves with what is in it, and into the tools' folder", async () => {
    const files = filesTestbed();
    const { filesSpaceId, move } = await toolFolders(files);
    await move("plain", "left/Release radar");
    await move("held/Bins/in", "left/Release radar/plain");
    await move("left/Release radar", "other/tools");
    expect(files.index.atPath(filesSpaceId, "other/tools/Release radar/plain/in")).toBeDefined();
  });

  it("takes no restored folder that holds another tool's", async () => {
    const files = filesTestbed();
    const { filesSpaceId, id } = await toolFolders(files);
    const item = await files.binService.delete({ filesSpaceId, entryId: id("held") }, ANN);
    await files.bin.remove(filesSpaceId, item.id);
    await files.bin.add({ ...item, wasAt: "left/Release radar/held" });

    await expect(
      files.binService.restore({ filesSpaceId, binItemId: item.id, onClash: "ask" }, ANN),
    ).rejects.toThrow(REFUSED);
  });
});

describe("The tools' folder while it is set", () => {
  it.each(["work/tools", "work"])("refuses deleting %s, but not what is inside", async (path) => {
    const files = filesTestbed();
    const { filesSpaceId, storage, id } = await bothSet(files);

    await expect(files.binService.delete({ filesSpaceId, entryId: id(path) }, ANN)).rejects.toEqual(
      new FilesSpaceRefused([
        "NAS › work › tools holds the tools' files. Choose another folder in Settings › Tool shelf first.",
      ]),
    );
    expect(storage.things.has("work/tools")).toBe(true);

    await files.binService.delete({ filesSpaceId, entryId: id("work/tools/Release radar") }, ANN);
    expect(storage.things.has("work/tools/Release radar")).toBe(false);
  });

  it("follows a move of a folder above it to another Files space, and goes with that Files space", async () => {
    const files = filesTestbed();
    const { filesSpaceId, id } = await bothSet(files);
    const { filesSpace: cloud } = await files.addLocal("Cloud", "/data/cloud");
    const folderId = id("work/tools");

    await files.transfers.move(
      {
        filesSpaceId,
        entryId: id("work"),
        toFilesSpaceId: cloud.id,
        toFolderId: null,
        onClash: "ask",
      },
      ANN,
    );
    expect(await files.toolsFolder.current()).toMatchObject({
      filesSpaceId: cloud.id,
      filesSpaceName: "Cloud",
      folderId,
      path: "work/tools",
    });

    await files.filesSpaces.remove(cloud.id, ANN);
    expect(await files.toolsFolder.current()).toBeUndefined();
  });
});
