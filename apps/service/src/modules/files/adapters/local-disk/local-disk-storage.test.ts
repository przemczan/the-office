import { mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { describeStoragePort, failureKind } from "../../ports/files-space-storage.contract.js";
import type { LocalDiskStorage } from "./local-disk-storage.js";
import { temporaryLocalDisk } from "./local-disk-storage.fixtures.js";

describeStoragePort("the local disk", (options) => temporaryLocalDisk(options));

describe("LocalDiskStorage", () => {
  let storage: LocalDiskStorage;
  let root: string;
  let outside: string;
  let cleanup: () => Promise<void>;

  beforeEach(async () => {
    ({ storage, root, cleanup } = await temporaryLocalDisk());
    outside = await mkdtemp(join(tmpdir(), "office-local-disk-outside-"));
    await writeFile(join(outside, "secret.txt"), "outside the root");
  });

  afterEach(async () => {
    await cleanup();
    await rm(outside, { recursive: true, force: true });
  });

  describe("a symbolic link out of the root", () => {
    beforeEach(async () => {
      await symlink(outside, join(root, "linked folder"));
      await symlink(join(outside, "secret.txt"), join(root, "linked.txt"));
      await writeFile(join(root, "own.txt"), "own");
    });

    it("is left out of listings and isn't there for stat", async () => {
      const page = await storage.list("");

      expect(page.entries.map((entry) => entry.name)).toEqual(["own.txt"]);
      expect(await storage.stat("linked.txt")).toBeUndefined();
      expect(await storage.stat("linked folder")).toBeUndefined();
      expect(await storage.stat("linked folder/secret.txt")).toBeUndefined();
    });

    it("is never followed: reads, listings, writes, moves and deletes through it fail as not found", async () => {
      expect(await failureKind(storage.read("linked.txt"))).toBe("not-found");
      expect(await failureKind(storage.read("linked folder/secret.txt"))).toBe("not-found");
      expect(await failureKind(storage.list("linked folder"))).toBe("not-found");
      expect(
        await failureKind(
          storage.beginWrite("linked folder/new.txt", { mode: "replace", size: 1, partSize: 1 }),
        ),
      ).toBe("not-found");
      expect(await failureKind(storage.makeFolder("linked folder/new"))).toBe("not-found");
      expect(await failureKind(storage.move("linked folder/secret.txt", "taken.txt"))).toBe(
        "not-found",
      );
      expect(await failureKind(storage.move("own.txt", "linked folder/own.txt"))).toBe("not-found");
      expect(await failureKind(storage.copy("linked.txt", "copy.txt"))).toBe("not-found");
      expect(await failureKind(storage.delete("linked folder/secret.txt"))).toBe("not-found");

      expect(await readdir(outside)).toEqual(["secret.txt"]);
    });

    it("can't be reached by a write already begun when the folder becomes a link", async () => {
      await mkdir(join(root, "inbox"));
      const token = await storage.beginWrite("inbox/new.txt", {
        mode: "if-free",
        size: 3,
        partSize: 3,
      });
      await storage.writePart(token, 1, Readable.from([Buffer.from("new")]));
      await rm(join(root, "inbox"), { recursive: true });
      await symlink(outside, join(root, "inbox"));

      expect(await failureKind(storage.completeWrite(token))).toBe("not-found");
      expect(await readdir(outside)).toEqual(["secret.txt"]);
    });
  });

  it("lists a name that isn't UTF-8 as near as it reads, and reaches it by that name", async () => {
    const name = Buffer.concat([Buffer.from("caf"), Buffer.of(0xe9), Buffer.from(".txt")]);
    await writeFile(Buffer.concat([Buffer.from(`${root}/`), name]), "latin-1");

    const [entry] = (await storage.list("")).entries;

    expect(entry).toEqual(expect.objectContaining({ notUtf8: true, kind: "file", size: 7 }));
    const mapped = entry?.name ?? "";
    expect(mapped).toBe("caf\uf7e9.txt");
    expect(await storage.stat(mapped)).toEqual(expect.objectContaining({ kind: "file" }));
    const chunks: Buffer[] = [];
    for await (const chunk of await storage.read(mapped)) chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).toString()).toBe("latin-1");

    await storage.delete(mapped);
    expect(await readdir(root)).toEqual([]);
  });

  it("lets exactly one of two if-free writes racing for one name complete", async () => {
    const tokens = await Promise.all(
      ["one", "two"].map(async (text) => {
        const token = await storage.beginWrite("race.txt", {
          mode: "if-free",
          size: 3,
          partSize: 3,
        });
        return storage.writePart(token, 1, Readable.from([Buffer.from(text)]));
      }),
    );

    const outcomes = await Promise.allSettled(tokens.map((token) => storage.completeWrite(token)));

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    const [refused] = outcomes.filter((outcome) => outcome.status === "rejected");
    expect(await failureKind(Promise.reject(refused?.reason))).toBe("already-there");
  });

  it("leaves .office out of the root's listing yet reaches it by path", async () => {
    await mkdir(join(root, ".office", "bin"), { recursive: true });
    await writeFile(join(root, ".office", "bin", "old.txt"), "binned");
    await mkdir(join(root, "folder", ".office"), { recursive: true });

    expect((await storage.list("")).entries.map((entry) => entry.name)).toEqual(["folder"]);
    expect((await storage.list("folder")).entries.map((entry) => entry.name)).toEqual([".office"]);
    expect((await storage.list(".office/bin")).entries.map((entry) => entry.name)).toEqual([
      "old.txt",
    ]);
    expect(await storage.stat(".office/bin/old.txt")).toEqual(
      expect.objectContaining({ kind: "file", size: 6 }),
    );
  });
});
