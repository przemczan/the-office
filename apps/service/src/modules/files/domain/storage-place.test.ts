import { describe, expect, it } from "vitest";
import {
  overlaps,
  storagePlaceProblems,
  type PlaceSurroundings,
  type PlaceToJudge,
} from "./storage-place.js";

const around: PlaceSurroundings = {
  others: [],
  officeDataDirectory: "/var/lib/the-office",
  projectFolders: [{ name: "Site", folder: "/srv/projects/site" }],
};

function namedFolder(folder: string, resolved = folder): PlaceToJudge {
  return {
    kind: "local-disk",
    namedFolder: folder,
    identity: { storage: "local-disk", root: resolved },
  };
}

describe("overlaps", () => {
  it("finds the same folder, one inside the other, on one storage only", () => {
    const shared = { storage: "local-disk", root: "/data/shared" };
    expect(overlaps(shared, { storage: "local-disk", root: "/data/shared" })).toBe(true);
    expect(overlaps(shared, { storage: "local-disk", root: "/data/shared/team" })).toBe(true);
    expect(overlaps(shared, { storage: "local-disk", root: "/data" })).toBe(true);
    expect(overlaps(shared, { storage: "local-disk", root: "/data/shared-team" })).toBe(false);
    expect(overlaps(shared, { storage: "s3 minio:9000 bucket", root: "/data/shared" })).toBe(false);
  });

  it("finds a whole bucket overlapping every prefix in it", () => {
    const bucket = { storage: "s3 minio:9000 files", root: "" };
    expect(overlaps(bucket, { storage: "s3 minio:9000 files", root: "team" })).toBe(true);
  });
});

describe("storagePlaceProblems", () => {
  it("passes the default folder and a free named folder", () => {
    expect(
      storagePlaceProblems(
        {
          kind: "local-disk",
          namedFolder: null,
          identity: { storage: "local-disk", root: "/var/lib/the-office/files/1" },
        },
        around,
      ),
    ).toEqual([]);
    expect(storagePlaceProblems(namedFolder("/data/shared"), around)).toEqual([]);
  });

  it("refuses a folder not named from the root", () => {
    expect(storagePlaceProblems(namedFolder("data/shared"), around)).toEqual([
      `The folder is named from the computer's root, starting with "/".`,
    ]);
  });

  it("refuses a folder inside the Office data directory but under its files/", () => {
    expect(storagePlaceProblems(namedFolder("/var/lib/the-office/worktrees"), around)).toHaveLength(
      1,
    );
    expect(storagePlaceProblems(namedFolder("/var/lib/the-office/files"), around)).toHaveLength(1);
    expect(storagePlaceProblems(namedFolder("/var/lib/the-office/files/team"), around)).toEqual([]);
  });

  it("refuses a folder holding the Office data directory or a Project's folder", () => {
    expect(storagePlaceProblems(namedFolder("/var"), around)).toEqual([
      "The folder holds the Office data directory.",
    ]);
    expect(storagePlaceProblems(namedFolder("/srv"), around)).toEqual([
      "The folder holds Site's folder.",
    ]);
    expect(storagePlaceProblems(namedFolder("/srv/projects/site/docs"), around)).toEqual([
      "The folder is inside Site's folder.",
    ]);
  });

  it("judges the folder as resolved through its symbolic links", () => {
    expect(storagePlaceProblems(namedFolder("/data/link", "/srv/projects/site"), around)).toEqual([
      "The folder is inside Site's folder.",
    ]);
  });

  it("refuses with every reason, overlap with another Files space's root among them", () => {
    const problems = storagePlaceProblems(namedFolder("/"), {
      ...around,
      others: [
        { filesSpaceName: "Shared", identity: { storage: "local-disk", root: "/data/shared" } },
      ],
    });
    expect(problems).toEqual([
      "The folder holds the Office data directory.",
      "The folder holds Site's folder.",
      "The root folder overlaps Shared's: two Files spaces' root folders are never the same folder, nor one inside the other.",
    ]);
  });
});
