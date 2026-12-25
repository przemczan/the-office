import { mkdir, mkdtemp, realpath, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OfficeDataDirectory } from "../../../../platform/office-data/office-data-directory.js";
import type { StorageSettings } from "../../domain/files-space-records.js";
import { FilesSpaceRefused } from "../../domain/files-space-refused.js";
import { StorageCredential } from "../../domain/storage-credential.js";
import { StorageFailure } from "../../domain/storage-failure.js";
import { smbStorageIdentity } from "../../domain/storage-place.js";
import type { StoragePlace } from "../../ports/storage-adapters.js";
import { LocalDiskStorage } from "../local-disk/local-disk-storage.js";
import { StorageAdaptersByKind } from "./storage-adapters-by-kind.js";
import { ConnectedStorageMakersForTests } from "./storage-adapters-by-kind.fixtures.js";

const LOCAL_DISK: StorageSettings = { kind: "local-disk" };

function place(rootFolder: string | null, settings: StorageSettings = LOCAL_DISK): StoragePlace {
  return { filesSpaceId: "11111111-2222-4333-8444-555555555555", settings, rootFolder };
}

describe("StorageAdaptersByKind", () => {
  let temporary: string;
  let adapters: StorageAdaptersByKind;

  beforeEach(async () => {
    temporary = await realpath(await mkdtemp(join(tmpdir(), "office-storage-adapters-")));
    adapters = new StorageAdaptersByKind(
      new OfficeDataDirectory(join(temporary, "data")),
      new ConnectedStorageMakersForTests(),
    );
  });

  afterEach(async () => {
    await rm(temporary, { recursive: true, force: true });
  });

  it("makes and opens the default folder under the Office data directory's files/", async () => {
    const folder = join(temporary, "data", "files", place(null).filesSpaceId);

    expect(await adapters.locate(place(null))).toEqual({ storage: "local-disk", root: folder });
    await adapters.makeRoot(place(null));
    const storage = await adapters.open(place(null), {});

    expect(storage).toBeInstanceOf(LocalDiskStorage);
    expect((await stat(folder)).isDirectory()).toBe(true);
    expect(await adapters.locate(place(null))).toEqual({ storage: "local-disk", root: folder });
    expect(await storage.list("")).toEqual({ entries: [], cursor: null });
  });

  it("opens a default folder gone as unreachable, never making it again", async () => {
    const folder = join(temporary, "data", "files", place(null).filesSpaceId);
    await adapters.makeRoot(place(null));
    await rm(folder, { recursive: true });

    await expect(adapters.open(place(null), {})).rejects.toMatchObject({ kind: "unreachable" });
    await expect(stat(folder)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("resolves a named folder through its symbolic links", async () => {
    await mkdir(join(temporary, "real"));
    await symlink(join(temporary, "real"), join(temporary, "linked"));

    expect(await adapters.locate(place(join(temporary, "linked")))).toEqual({
      storage: "local-disk",
      root: join(temporary, "real"),
    });
    expect(await adapters.resolveLocalFolder(join(temporary, "linked"))).toBe(
      join(temporary, "real"),
    );
  });

  it("refuses a named folder that isn't there or is a file, and can't open one gone", async () => {
    await writeFile(join(temporary, "file.txt"), "a file");

    await expect(adapters.locate(place(join(temporary, "missing")))).rejects.toEqual(
      new FilesSpaceRefused([
        `The root folder ${join(temporary, "missing")} doesn't exist on this computer. Create it there first.`,
      ]),
    );
    await expect(stat(join(temporary, "missing"))).rejects.toMatchObject({ code: "ENOENT" });
    await expect(adapters.locate(place(join(temporary, "file.txt")))).rejects.toBeInstanceOf(
      FilesSpaceRefused,
    );
    await expect(adapters.open(place(join(temporary, "missing")), {})).rejects.toMatchObject({
      kind: "unreachable",
    });
    expect(await adapters.resolveLocalFolder(join(temporary, "missing"))).toBe(
      join(temporary, "missing"),
    );
  });
});

const S3: StorageSettings = {
  kind: "s3-compatible",
  endpoint: "https://S3.Example.com/",
  region: "eu-central-1",
  bucket: "files",
  pathStyle: true,
  accessKeyId: "AKIAEXAMPLE",
};

const SMB: StorageSettings = {
  kind: "smb",
  server: "NAS:445",
  share: "Files",
  domain: "OFFICE",
  userName: "office",
};

function credential(value: string): StorageCredential {
  return StorageCredential.of(value)!;
}

describe("StorageAdaptersByKind, S3-compatible and SMB", () => {
  let makers: ConnectedStorageMakersForTests;
  let adapters: StorageAdaptersByKind;

  beforeEach(() => {
    makers = new ConnectedStorageMakersForTests();
    adapters = new StorageAdaptersByKind(new OfficeDataDirectory("/srv/office-data"), makers);
  });

  it("locates an S3-compatible place by its endpoint, bucket and prefix, making nothing", async () => {
    expect(await adapters.locate(place("/team/docs/", S3))).toEqual({
      storage: "s3:https://s3.example.com/files",
      root: "team/docs",
    });
    await adapters.makeRoot(place("team", S3));
    expect(makers.made).toEqual([]);
  });

  it("locates an SMB place by its server and share, making nothing", async () => {
    expect(await adapters.locate(place("team\\docs", SMB))).toEqual(
      smbStorageIdentity({ server: "nas", share: "Files" }, "team/docs"),
    );
    await adapters.makeRoot(place("team", SMB));
    expect(makers.made).toEqual([]);
  });

  it("opens an S3-compatible storage with its secret access key revealed to the adapter alone", async () => {
    const storage = await adapters.open(place("team", S3), {
      secretAccessKey: credential("s3cr3t-key"),
    });

    expect(makers.made).toHaveLength(1);
    expect(makers.made[0]?.storage).toBe(storage);
    expect(makers.made[0]?.options).toEqual({
      endpoint: "https://S3.Example.com/",
      region: "eu-central-1",
      bucket: "files",
      forcePathStyle: true,
      accessKeyId: "AKIAEXAMPLE",
      secretAccessKey: "s3cr3t-key",
      rootPrefix: "team",
    });
  });

  it("opens an SMB storage with its password revealed to the adapter alone", async () => {
    await adapters.open(place(null, SMB), { password: credential("pa55word") });

    expect(makers.made.map(({ kind, options }) => [kind, options])).toEqual([
      [
        "smb",
        {
          server: "NAS:445",
          share: "Files",
          domain: "OFFICE",
          userName: "office",
          password: "pa55word",
          rootPath: "",
        },
      ],
    ]);
  });

  it("keeps one connection per Files space, opening it again when its credentials change", async () => {
    const first = await adapters.open(place(null, S3), { secretAccessKey: credential("one") });
    const again = await adapters.open(place(null, S3), { secretAccessKey: credential("one") });

    expect(again).toBe(first);
    expect(makers.made).toHaveLength(1);

    // Settings read back from the database keep their keys in another order: the same place.
    const reordered = Object.fromEntries(Object.entries(S3).toReversed()) as StorageSettings;
    expect(
      await adapters.open(place(null, reordered), { secretAccessKey: credential("one") }),
    ).toBe(first);

    const changed = await adapters.open(place(null, S3), { secretAccessKey: credential("two") });

    expect(changed).not.toBe(first);
    expect(makers.made.map(({ storage }) => storage.destroyed)).toEqual([true, false]);
    expect(makers.made[1]?.options).toMatchObject({ secretAccessKey: "two" });
  });

  it("shares one connection between two opens at once", async () => {
    const [one, other] = await Promise.all([
      adapters.open(place(null, SMB), { password: credential("pa55word") }),
      adapters.open(place(null, SMB), { password: credential("pa55word") }),
    ]);

    expect(one).toBe(other);
    expect(makers.made).toHaveLength(1);
  });

  it("refuses a storage with no credential set as not allowed, keeping no connection", async () => {
    await expect(adapters.open(place(null, S3), {})).rejects.toEqual(
      StorageFailure.credentialsRefused("No secret access key is set."),
    );
    await expect(adapters.open(place(null, SMB), {})).rejects.toEqual(
      StorageFailure.credentialsRefused("No password is set."),
    );
    expect(makers.made).toEqual([]);

    await adapters.open(place(null, SMB), { password: credential("pa55word") });
    expect(makers.made).toHaveLength(1);
  });

  it("lets go of a Files space's connection on close and as the service stops", async () => {
    await adapters.open(place(null, S3), { secretAccessKey: credential("one") });
    adapters.close(place(null).filesSpaceId);
    await Promise.resolve();

    expect(makers.made[0]?.storage.destroyed).toBe(true);

    await adapters.open(place(null, S3), { secretAccessKey: credential("one") });
    expect(makers.made).toHaveLength(2);
    adapters.close("another-files-space");
    adapters.onModuleDestroy();
    await Promise.resolve();

    expect(makers.made[1]?.storage.destroyed).toBe(true);
  });
});
