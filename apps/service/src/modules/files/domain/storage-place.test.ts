import { describe, expect, it } from "vitest";
import {
  overlaps,
  s3StorageIdentity,
  smbStorageIdentity,
  storagePlaceProblems,
  type PlaceSurroundings,
  type PlaceToJudge,
} from "./storage-place.js";

const around: PlaceSurroundings = {
  others: [],
  officeDataDirectory: "/var/lib/the-office",
  projectFolders: [{ name: "Site", folder: "/srv/projects/site" }],
  secretFolders: [],
  inTestInstance: false,
};

describe("a final check's data folder", () => {
  it("can't be a Files space's, nor inside or above one", () => {
    const kept = { ...around, secretFolders: ["/srv/kept-back"] };
    const problems = (folder: string) => storagePlaceProblems(namedFolder(folder), kept);

    for (const folder of ["/srv/kept-back", "/srv/kept-back/cases", "/srv"]) {
      expect(problems(folder)).toContainEqual(expect.stringContaining("final check"));
    }
    expect(problems("/srv/kept-back-not")).toEqual([]);
  });
});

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

describe("s3StorageIdentity", () => {
  const bucket = { endpoint: "https://MinIO.example:9000/", bucket: "files" };

  it("names the endpoint and bucket as one storage, however the endpoint is written", () => {
    expect(s3StorageIdentity(bucket, "/team/")).toEqual({
      storage: "s3:https://minio.example:9000/files",
      root: "team",
    });
    expect(s3StorageIdentity({ endpoint: null, bucket: "files" }, null)).toEqual({
      storage: "s3:aws/files",
      root: "",
    });
  });

  it("finds two Files spaces in one bucket overlapping by their prefixes", () => {
    const team = s3StorageIdentity(bucket, "team");
    expect(overlaps(team, s3StorageIdentity(bucket, "team/designs/"))).toBe(true);
    expect(overlaps(team, s3StorageIdentity(bucket, ""))).toBe(true);
    expect(overlaps(team, s3StorageIdentity(bucket, "team-two"))).toBe(false);
    expect(overlaps(team, s3StorageIdentity({ ...bucket, bucket: "other" }, "team"))).toBe(false);
  });
});

describe("smbStorageIdentity", () => {
  const share = { server: "NAS.example", share: "Team" };

  it("names the server and share as one storage, however they are written", () => {
    expect(smbStorageIdentity(share, "\\Designs\\2026\\")).toEqual({
      storage: "smb:nas.example/team",
      root: "designs/2026",
    });
    expect(smbStorageIdentity({ server: " nas.example:445 ", share: "TEAM" }, null)).toEqual({
      storage: "smb:nas.example/team",
      root: "",
    });
    expect(smbStorageIdentity({ server: "nas.example:1445", share: "team" }, "").storage).toBe(
      "smb:nas.example:1445/team",
    );
  });

  it("finds two Files spaces in one share overlapping by their paths, without case", () => {
    const designs = smbStorageIdentity(share, "designs");
    expect(overlaps(designs, smbStorageIdentity(share, "DESIGNS/old"))).toBe(true);
    expect(overlaps(designs, smbStorageIdentity(share, ""))).toBe(true);
    expect(overlaps(designs, smbStorageIdentity(share, "designs-two"))).toBe(false);
    expect(overlaps(designs, smbStorageIdentity({ ...share, share: "other" }, "designs"))).toBe(
      false,
    );
    expect(
      overlaps(designs, smbStorageIdentity({ ...share, server: "nas.example:1445" }, "designs")),
    ).toBe(false);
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

  describe("in a test instance of The Office", () => {
    const inTestInstance: PlaceSurroundings = { ...around, inTestInstance: true };
    const refusal =
      "A test instance of The Office (OFFICE_TEST_INSTANCE) doesn't save a local-disk Files space outside its own data directory.";

    it("refuses a folder outside its data directory, naming OFFICE_TEST_INSTANCE", () => {
      expect(storagePlaceProblems(namedFolder("/data/shared"), inTestInstance)).toEqual([refusal]);
    });

    it("judges the folder as resolved through its symbolic links", () => {
      expect(
        storagePlaceProblems(
          namedFolder("/var/lib/the-office/files/link", "/data/shared"),
          inTestInstance,
        ),
      ).toEqual([refusal]);
    });

    it("accepts the default folder and a named folder under its files/", () => {
      expect(
        storagePlaceProblems(
          {
            kind: "local-disk",
            namedFolder: null,
            identity: { storage: "local-disk", root: "/var/lib/the-office/files/1" },
          },
          inTestInstance,
        ),
      ).toEqual([]);
      expect(
        storagePlaceProblems(namedFolder("/var/lib/the-office/files/team"), inTestInstance),
      ).toEqual([]);
    });

    it("accepts the same folder outside it when not a test instance", () => {
      expect(storagePlaceProblems(namedFolder("/data/shared"), around)).toEqual([]);
    });
  });
});
