import { mkdir, mkdtemp, realpath, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OfficeDataDirectory } from "../../../../platform/office-data/office-data-directory.js";
import type { StorageSettings } from "../../domain/files-space-records.js";
import { FilesSpaceRefused } from "../../domain/files-space-refused.js";
import type { StoragePlace } from "../../ports/storage-adapters.js";
import { LocalDiskStorage } from "../local-disk/local-disk-storage.js";
import { StorageAdaptersByKind } from "./storage-adapters-by-kind.js";

const LOCAL_DISK: StorageSettings = { kind: "local-disk" };

function place(rootFolder: string | null, settings: StorageSettings = LOCAL_DISK): StoragePlace {
  return { filesSpaceId: "11111111-2222-4333-8444-555555555555", settings, rootFolder };
}

describe("StorageAdaptersByKind", () => {
  let temporary: string;
  let adapters: StorageAdaptersByKind;

  beforeEach(async () => {
    temporary = await realpath(await mkdtemp(join(tmpdir(), "office-storage-adapters-")));
    adapters = new StorageAdaptersByKind(new OfficeDataDirectory(join(temporary, "data")));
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
      new FilesSpaceRefused([`The folder ${join(temporary, "missing")} isn't there.`]),
    );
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

  it("refuses the kinds not offered yet", async () => {
    const s3 = place(null, {
      kind: "s3-compatible",
      endpoint: null,
      region: "eu-central-1",
      bucket: "files",
      pathStyle: false,
      accessKeyId: "key",
    });
    const smb = place(null, {
      kind: "smb",
      server: "nas",
      share: "files",
      domain: "",
      userName: "office",
    });

    await expect(adapters.locate(s3)).rejects.toEqual(
      new FilesSpaceRefused(["S3-compatible Files spaces aren't offered yet."]),
    );
    await expect(adapters.open(smb, {})).rejects.toEqual(
      new FilesSpaceRefused(["SMB Files spaces aren't offered yet."]),
    );
  });
});
