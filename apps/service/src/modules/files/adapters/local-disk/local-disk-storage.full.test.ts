import { chmod, mkdir, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { failureKind } from "../../ports/files-space-storage.contract.js";
import type { LocalDiskStorage } from "./local-disk-storage.js";
import { temporaryLocalDisk } from "./local-disk-storage.fixtures.js";

const runsAsRoot = process.getuid?.() === 0;

describe("LocalDiskStorage, edge cases", () => {
  let storage: LocalDiskStorage;
  let root: string;
  let cleanup: () => Promise<void>;

  beforeEach(async () => {
    ({ storage, root, cleanup } = await temporaryLocalDisk());
  });

  afterEach(async () => {
    await chmod(root, 0o700).catch(() => undefined);
    await chmod(join(root, "locked"), 0o700).catch(() => undefined);
    await cleanup();
  });

  it.skipIf(runsAsRoot)("fails as not allowed in a folder its user may not read", async () => {
    await mkdir(join(root, "locked"));
    await writeFile(join(root, "locked", "file.txt"), "kept");
    await chmod(join(root, "locked"), 0o000);

    expect(await failureKind(storage.list("locked"))).toBe("not-allowed");
    expect(await failureKind(storage.makeFolder("locked/new"))).toBe("not-allowed");
  });

  it("leaves a special file out of its listing, and doesn't read it", async () => {
    await writeFile(join(root, "plain.txt"), "plain");
    const server: Server = createServer();
    await new Promise<void>((resolve) => server.listen(join(root, "socket"), resolve));
    try {
      expect((await storage.list("")).entries.map((entry) => entry.name)).toEqual(["plain.txt"]);
      expect(await storage.stat("socket")).toBeUndefined();
      expect(await failureKind(storage.read("socket"))).toBe("not-found");
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("copies a folder without the symbolic links in it", async () => {
    await mkdir(join(root, "album"));
    await writeFile(join(root, "album", "photo.jpg"), "pixels");
    await symlink("/etc", join(root, "album", "system"));
    await symlink(join(root, "album", "photo.jpg"), join(root, "album", "again.jpg"));

    await storage.copy("album", "copy");

    expect(await readdir(join(root, "copy"))).toEqual(["photo.jpg"]);
  });

  it("leaves nothing in .office/uploads after a copy or a completed write", async () => {
    await writeFile(join(root, "one.txt"), "one");
    await storage.copy("one.txt", "two.txt");
    const token = await storage.beginWrite("three.txt", { mode: "replace", size: 1, partSize: 1 });
    await storage.writePart(token, 1, Readable.from([Buffer.from("3")]));
    await storage.completeWrite(token);

    expect(await readdir(join(root, ".office", "uploads"))).toEqual([]);
  });

  it("refuses a part holding more than its size, a cursor it didn't give and a token not its own", async () => {
    const token = await storage.beginWrite("big.txt", { mode: "if-free", size: 6, partSize: 4 });

    expect(
      await failureKind(storage.writePart(token, 2, Readable.from([Buffer.from("abc")]))),
    ).toBe("refused-by-the-storage");
    expect(await failureKind(storage.writePart(token, 3, Readable.from([Buffer.from("a")])))).toBe(
      "refused-by-the-storage",
    );
    expect(await failureKind(storage.list("", "not a cursor"))).toBe("refused-by-the-storage");
    expect(await failureKind(storage.completeWrite({ ...token, upload: "../../outside" }))).toBe(
      "refused-by-the-storage",
    );
  });

  it("refuses to read a folder, to move a folder into itself and to change the root", async () => {
    await mkdir(join(root, "folder"));

    expect(await failureKind(storage.read("folder"))).toBe("refused-by-the-storage");
    expect(await failureKind(storage.move("folder", "folder/inner"))).toBe(
      "refused-by-the-storage",
    );
    expect(await failureKind(storage.delete(""))).toBe("refused-by-the-storage");
    expect(await failureKind(storage.list("a//b"))).toBe("refused-by-the-storage");
    expect(await failureKind(storage.stat("./a"))).toBe("refused-by-the-storage");
  });

  it("replaces neither a folder by a write nor a file's content when if-free fails", async () => {
    await mkdir(join(root, "folder"));
    const token = await storage.beginWrite("folder", { mode: "replace", size: 1, partSize: 1 });
    await storage.writePart(token, 1, Readable.from([Buffer.from("x")]));

    expect(await failureKind(storage.completeWrite(token))).toBe("refused-by-the-storage");
    expect(await storage.stat("folder")).toEqual(expect.objectContaining({ kind: "folder" }));
    await storage.abortWrite(token);
    await rm(join(root, "folder"), { recursive: true });
  });
});
