import { describe, expect, it } from "vitest";
import { ProjectSpaceSet, ProjectSpaceUnset } from "../domain/files-space-events.js";
import { FilesSpaceNotFound, FilesSpaceRefused } from "../domain/files-space-refused.js";
import { ANN, eventLike, filesTestbed, type FilesTestbed } from "./files-application.fixtures.js";

const TRANSFER_ID = "0c6b2a3e-1f4d-4e5a-9b8c-7d6e5f4a3b2c";

async function teamSpace(files: FilesTestbed) {
  files.projectNames.names.set("admin-panel", "Admin panel");
  files.projectNames.names.set("shop", "Shop");
  return files.addLocal("Team files", "/data/team", (disk) => {
    disk.putFile("projects/admin/readme.md", "# Admin");
    disk.putFolder("projects/admin/designs");
    disk.putFolder("projects/shop");
    disk.putFolder("archive");
  });
}

function idAt(files: FilesTestbed, filesSpaceId: string, path: string): string {
  const entry = files.index.atPath(filesSpaceId, path);
  if (entry === undefined) throw new Error(`Nothing indexed at ${path}.`);
  return entry.id;
}

/** A Project space set on a folder already out of the index, as an earlier release could leave it. */
function setAlready(
  files: FilesTestbed,
  projectId: string,
  filesSpaceId: string,
  folderId: string,
) {
  files.projectSpaceRepository.spaces.set(projectId, {
    projectId,
    filesSpaceId,
    folderEntryId: folderId,
    setBy: ANN.author,
    setAt: files.schedule.now(),
  });
}

async function refusal(work: Promise<unknown>): Promise<readonly string[]> {
  const error = await work.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  if (!(error instanceof FilesSpaceRefused)) throw new Error("It wasn't refused.");
  return error.reasons;
}

describe("ProjectSpaces.set on a folder that exists", () => {
  it("sets the Project space by the folder's id and shows where it is", async () => {
    const files = filesTestbed();
    const { filesSpace } = await teamSpace(files);
    const admin = idAt(files, filesSpace.id, "projects/admin");

    const shown = await files.projectSpaces.set(
      "admin-panel",
      { filesSpaceId: filesSpace.id, folderId: admin },
      ANN,
    );

    expect(shown).toEqual({
      projectId: "admin-panel",
      filesSpaceId: filesSpace.id,
      filesSpaceName: "Team files",
      folderId: admin,
      path: "projects/admin",
      state: "there",
    });
    expect(await files.projectSpaces.of("admin-panel")).toEqual(shown);
    expect(files.published).toContainEqual(
      eventLike(new ProjectSpaceSet("admin-panel", filesSpace.id, admin, ANN)),
    );
    expect(await files.projectSpaces.namedIn(filesSpace.id)).toEqual([
      { projectId: "admin-panel", projectName: "Admin panel", folderId: admin },
    ]);
  });

  it.each([
    ["the same folder", "projects/admin"],
    ["a folder inside it", "projects/admin/designs"],
    ["a folder above it", "projects"],
    ["the root folder", ""],
  ])("refuses %s as another Project's space, naming that Project", async (_case, path) => {
    const files = filesTestbed();
    const { filesSpace } = await teamSpace(files);
    await files.projectSpaces.set(
      "admin-panel",
      { filesSpaceId: filesSpace.id, folderId: idAt(files, filesSpace.id, "projects/admin") },
      ANN,
    );

    const reasons = await refusal(
      files.projectSpaces.set(
        "shop",
        { filesSpaceId: filesSpace.id, folderId: idAt(files, filesSpace.id, path) },
        ANN,
      ),
    );

    expect(reasons).toEqual([
      `${path === "" ? "Team files" : path} overlaps Admin panel's Project space.`,
    ]);
    expect(await files.projectSpaces.of("shop")).toBeUndefined();
  });

  it("allows a folder beside another Project's space, and the same path in another Files space", async () => {
    const files = filesTestbed();
    const { filesSpace } = await teamSpace(files);
    const { filesSpace: other } = await files.addLocal("Other", "/data/other", (disk) => {
      disk.putFolder("projects/admin");
    });
    await files.projectSpaces.set(
      "admin-panel",
      { filesSpaceId: filesSpace.id, folderId: idAt(files, filesSpace.id, "projects/admin") },
      ANN,
    );

    await files.projectSpaces.set(
      "shop",
      { filesSpaceId: filesSpace.id, folderId: idAt(files, filesSpace.id, "projects/shop") },
      ANN,
    );
    const elsewhere = await files.projectSpaces.set(
      "shop",
      { filesSpaceId: other.id, folderId: idAt(files, other.id, "projects/admin") },
      ANN,
    );

    expect(elsewhere).toMatchObject({ filesSpaceId: other.id, path: "projects/admin" });
  });

  it("moves a Project's own space inside or above where it was", async () => {
    const files = filesTestbed();
    const { filesSpace } = await teamSpace(files);
    await files.projectSpaces.set(
      "admin-panel",
      { filesSpaceId: filesSpace.id, folderId: idAt(files, filesSpace.id, "projects/admin") },
      ANN,
    );

    const shown = await files.projectSpaces.set(
      "admin-panel",
      { filesSpaceId: filesSpace.id, folderId: idAt(files, filesSpace.id, "projects") },
      ANN,
    );

    expect(shown.path).toBe("projects");
  });

  it("refuses a file and a Project The Office doesn't have", async () => {
    const files = filesTestbed();
    const { filesSpace } = await teamSpace(files);
    const readme = idAt(files, filesSpace.id, "projects/admin/readme.md");

    expect(
      await refusal(
        files.projectSpaces.set("shop", { filesSpaceId: filesSpace.id, folderId: readme }, ANN),
      ),
    ).toEqual(["projects/admin/readme.md is a file; a Project space is a folder."]);
    await expect(
      files.projectSpaces.set("gone", { filesSpaceId: filesSpace.id, folderId: readme }, ANN),
    ).rejects.toBeInstanceOf(FilesSpaceNotFound);
  });
});

describe("ProjectSpaces.set on a new folder", () => {
  it("makes a folder named after the Project and sets it", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await teamSpace(files);

    const shown = await files.projectSpaces.set(
      "shop",
      { filesSpaceId: filesSpace.id, newFolderIn: idAt(files, filesSpace.id, "archive") },
      ANN,
    );

    expect(shown).toMatchObject({ path: "archive/Shop", state: "there" });
    expect(storage.things.has("archive/Shop")).toBe(true);
    expect(shown.folderId).toBe(idAt(files, filesSpace.id, "archive/Shop"));
  });

  it("refuses a name already in the folder with the screen's words", async () => {
    const files = filesTestbed();
    const { filesSpace } = await teamSpace(files);
    files.projectNames.names.set("shop", "shop");

    expect(
      await refusal(
        files.projectSpaces.set(
          "shop",
          { filesSpaceId: filesSpace.id, newFolderIn: idAt(files, filesSpace.id, "projects") },
          ANN,
        ),
      ),
    ).toEqual(["projects already holds shop. Open it and pick The folder below to use it."]);
  });

  it("refuses a Project's name that breaks the name rule, naming the rule, and makes nothing", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await teamSpace(files);
    files.projectNames.names.set("shop", "Shop: web");

    expect(
      await refusal(
        files.projectSpaces.set(
          "shop",
          { filesSpaceId: filesSpace.id, newFolderIn: idAt(files, filesSpace.id, "archive") },
          ANN,
        ),
      ),
    ).toEqual([
      "A folder can't be named Shop: web:",
      "A name can't hold any of / \\ : * ? \" < > |.",
    ]);
    expect([...storage.things.keys()].filter((path) => path.startsWith("archive/"))).toEqual([]);
  });

  it("refuses a new folder inside another Project's space before making it", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await teamSpace(files);
    await files.projectSpaces.set(
      "admin-panel",
      { filesSpaceId: filesSpace.id, folderId: idAt(files, filesSpace.id, "archive") },
      ANN,
    );

    expect(
      await refusal(
        files.projectSpaces.set(
          "shop",
          { filesSpaceId: filesSpace.id, newFolderIn: idAt(files, filesSpace.id, "archive") },
          ANN,
        ),
      ),
    ).toEqual(["archive/Shop overlaps Admin panel's Project space."]);
    expect(storage.things.has("archive/Shop")).toBe(false);
  });
});

describe("ProjectSpaces following its folder", () => {
  it("follows a rename and a move within its Files space", async () => {
    const files = filesTestbed();
    const { filesSpace } = await teamSpace(files);
    const admin = idAt(files, filesSpace.id, "projects/admin");
    await files.projectSpaces.set(
      "admin-panel",
      { filesSpaceId: filesSpace.id, folderId: admin },
      ANN,
    );

    await files.transfers.move(
      {
        filesSpaceId: filesSpace.id,
        entryId: admin,
        toFolderId: idAt(files, filesSpace.id, "archive"),
        name: "admin-panel",
        onClash: "ask",
      },
      ANN,
    );

    expect(await files.projectSpaces.of("admin-panel")).toMatchObject({
      folderId: admin,
      path: "archive/admin-panel",
      state: "there",
    });
  });

  it("follows a move of a folder above it to another Files space", async () => {
    const files = filesTestbed();
    const { filesSpace } = await teamSpace(files);
    const { filesSpace: other } = await files.addLocal("Other", "/data/other");
    const admin = idAt(files, filesSpace.id, "projects/admin");
    await files.projectSpaces.set(
      "admin-panel",
      { filesSpaceId: filesSpace.id, folderId: admin },
      ANN,
    );

    await files.transfers.move(
      {
        filesSpaceId: filesSpace.id,
        entryId: idAt(files, filesSpace.id, "projects"),
        toFilesSpaceId: other.id,
        toFolderId: null,
        onClash: "ask",
        transferId: TRANSFER_ID,
      },
      ANN,
    );

    expect(await files.projectSpaces.of("admin-panel")).toMatchObject({
      filesSpaceId: other.id,
      filesSpaceName: "Other",
      folderId: admin,
      path: "projects/admin",
      state: "there",
    });
    expect(await files.projectSpaces.namedIn(filesSpace.id)).toEqual([]);
    expect(await files.projectSpaces.namedIn(other.id)).toEqual([
      { projectId: "admin-panel", projectName: "Admin panel", folderId: admin },
    ]);
  });

  it("refuses deleting its folder or a folder holding it, naming the Project, but deletes what is inside", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await teamSpace(files);
    const admin = idAt(files, filesSpace.id, "projects/admin");
    await files.projectSpaces.set(
      "admin-panel",
      { filesSpaceId: filesSpace.id, folderId: admin },
      ANN,
    );

    expect(
      await refusal(files.binService.delete({ filesSpaceId: filesSpace.id, entryId: admin }, ANN)),
    ).toEqual([
      "projects/admin is the Project space of Admin panel, so it can't be deleted. Delete what is inside it instead.",
    ]);
    expect(
      await refusal(
        files.binService.delete(
          { filesSpaceId: filesSpace.id, entryId: idAt(files, filesSpace.id, "projects") },
          ANN,
        ),
      ),
    ).toEqual(["projects holds the Project space of Admin panel, so it can't be deleted."]);
    expect(storage.things.has("projects/admin")).toBe(true);

    await files.binService.delete(
      {
        filesSpaceId: filesSpace.id,
        entryId: idAt(files, filesSpace.id, "projects/admin/designs"),
      },
      ANN,
    );
    await files.binService.delete(
      {
        filesSpaceId: filesSpace.id,
        entryId: idAt(files, filesSpace.id, "projects/admin/readme.md"),
      },
      ANN,
    );
    await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: idAt(files, filesSpace.id, "projects/shop") },
      ANN,
    );

    expect(files.index.atPath(filesSpace.id, "projects/admin/designs")).toBeUndefined();
    expect(files.index.atPath(filesSpace.id, "projects/admin/readme.md")).toBeUndefined();
    expect(files.index.atPath(filesSpace.id, "projects/shop")).toBeUndefined();
  });

  it("keeps the setting while its folder, or a folder above it, is in the bin, showing so", async () => {
    const files = filesTestbed();
    const { filesSpace } = await teamSpace(files);
    const admin = idAt(files, filesSpace.id, "projects/admin");
    const designs = idAt(files, filesSpace.id, "projects/admin/designs");
    // Deleted before the setting, as a release that let a Project space's folder be deleted left it.
    await files.binService.delete({ filesSpaceId: filesSpace.id, entryId: admin }, ANN);
    setAlready(files, "admin-panel", filesSpace.id, designs);

    expect(await files.projectSpaces.of("admin-panel")).toMatchObject({
      folderId: designs,
      path: "projects/admin/designs",
      state: "in-the-bin",
    });
  });

  it("shows a folder deleted for good as gone, still set", async () => {
    const files = filesTestbed();
    const { filesSpace } = await teamSpace(files);
    const admin = idAt(files, filesSpace.id, "projects/admin");
    const item = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: admin },
      ANN,
    );
    setAlready(files, "admin-panel", filesSpace.id, admin);

    await files.binService.deleteForGood(filesSpace.id, [item.id], ANN);

    expect(await files.projectSpaces.of("admin-panel")).toMatchObject({
      folderId: admin,
      path: null,
      state: "gone",
    });
  });
});

describe("ProjectSpaces.unset and removing a Files space", () => {
  it("unsets a Project space, its folder staying", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await teamSpace(files);
    const admin = idAt(files, filesSpace.id, "projects/admin");
    await files.projectSpaces.set(
      "admin-panel",
      { filesSpaceId: filesSpace.id, folderId: admin },
      ANN,
    );

    await files.projectSpaces.unset("admin-panel", ANN);

    expect(await files.projectSpaces.of("admin-panel")).toBeUndefined();
    expect(storage.things.has("projects/admin")).toBe(true);
    expect(files.published).toContainEqual(
      eventLike(new ProjectSpaceUnset("admin-panel", filesSpace.id, ANN)),
    );
  });

  it("unsets every Project space in a Files space removed", async () => {
    const files = filesTestbed();
    const { filesSpace } = await teamSpace(files);
    const { filesSpace: other } = await files.addLocal("Other", "/data/other", (disk) => {
      disk.putFolder("shop");
    });
    await files.projectSpaces.set(
      "admin-panel",
      { filesSpaceId: filesSpace.id, folderId: idAt(files, filesSpace.id, "projects/admin") },
      ANN,
    );
    await files.projectSpaces.set(
      "shop",
      { filesSpaceId: other.id, folderId: idAt(files, other.id, "shop") },
      ANN,
    );

    await files.filesSpaces.remove(filesSpace.id, ANN);

    expect([...(await files.projectSpaces.all()).keys()]).toEqual(["shop"]);
    expect(files.published).toContainEqual(
      eventLike(new ProjectSpaceUnset("admin-panel", filesSpace.id, ANN)),
    );
  });
});
