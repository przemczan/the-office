import { Readable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { StorageFailure } from "../domain/storage-failure.js";
import type {
  FilesSpaceStorage,
  StorageListing,
  TransferProgress,
  WriteMode,
  WriteToken,
} from "./files-space-storage.js";

/** A fresh, empty storage for one test, and what removes it after. */
export interface StorageUnderTest {
  readonly storage: FilesSpaceStorage;
  readonly cleanup: () => Promise<void>;
}

export interface StorageTestOptions {
  /**
   * The most entries one page of a listing holds, so a test pages through a few files; the
   * adapter's own default when left out.
   */
  readonly pageSize?: number;
}

export type MakeStorage = (options: StorageTestOptions) => Promise<StorageUnderTest>;

/** How the suite runs on one adapter. */
export interface StoragePortSuiteOptions {
  /**
   * The part size of the tests that write in several parts: the adapter's smallest, such as S3's
   * 5 MiB; 4 bytes when left out.
   */
  readonly partSize?: number;
}

/**
 * What every adapter of the storage port does (spec §2.17, "The storage port"), as tests each
 * adapter runs against itself on a storage of its kind. The failures no storage can be made to
 * answer alike (not allowed, unreachable, full) are each adapter's own tests'.
 */
export function describeStoragePort(
  name: string,
  makeStorage: MakeStorage,
  { partSize = 4 }: StoragePortSuiteOptions = {},
): void {
  describe(`the storage port on ${name}`, () => {
    let made: StorageUnderTest[] = [];

    afterEach(async () => {
      await Promise.all(made.map(({ cleanup }) => cleanup()));
      made = [];
    });

    async function fresh(options: StorageTestOptions = {}): Promise<FilesSpaceStorage> {
      const underTest = await makeStorage(options);
      made.push(underTest);
      return underTest.storage;
    }

    describe("list", () => {
      it("lists a folder's files and folders, with their kind, size and modified time", async () => {
        const storage = await fresh();
        await writeWhole(storage, "notes.txt", "seven b");
        await storage.makeFolder("photos");
        await writeWhole(storage, "photos/inside.txt", "below");

        const entries = await listAll(storage, "");

        expect(byName(entries)).toEqual([
          expect.objectContaining({ name: "notes.txt", kind: "file", size: 7, notUtf8: false }),
          expect.objectContaining({ name: "photos", kind: "folder", size: 0, notUtf8: false }),
        ]);
        for (const entry of entries) {
          expect(entry.modifiedAt === null || entry.modifiedAt instanceof Date).toBe(true);
        }
        expect(byName(await listAll(storage, "photos")).map((entry) => entry.name)).toEqual([
          "inside.txt",
        ]);
      });

      it("lists an empty folder as one last page", async () => {
        const storage = await fresh();
        expect(await storage.list("")).toEqual({ entries: [], cursor: null });
        await storage.makeFolder("empty");

        expect(await storage.list("empty")).toEqual({ entries: [], cursor: null });
      });

      it("pages through a folder by its cursor, each name once", async () => {
        const storage = await fresh({ pageSize: 2 });
        const names = ["a.txt", "b.txt", "c.txt", "d.txt", "e.txt"];
        for (const fileName of names) await writeWhole(storage, fileName, fileName);

        const pages = [];
        let cursor: string | undefined;
        do {
          const page = await storage.list("", cursor);
          pages.push(page);
          cursor = page.cursor ?? undefined;
        } while (cursor !== undefined && pages.length < 20);

        expect(pages.length).toBeGreaterThanOrEqual(3);
        expect(pages.at(-1)?.cursor).toBeNull();
        expect(pages.flatMap((page) => page.entries.map((entry) => entry.name)).toSorted()).toEqual(
          names,
        );
      });

      it("leaves The Office's own folder out of the root's listing", async () => {
        const storage = await fresh();
        const token = await storage.beginWrite("waiting.txt", start(4, "if-free"));
        await storage.writePart(token, 1, partOf("half"));
        await writeWhole(storage, "done.txt", "done");

        expect((await listAll(storage, "")).map((entry) => entry.name)).toEqual(["done.txt"]);
      });

      it("fails as not found for a folder that isn't there", async () => {
        const storage = await fresh();

        expect(await failureKind(storage.list("missing"))).toBe("not-found");
      });
    });

    describe("stat", () => {
      it("answers a file's size and change tag, and a folder's kind", async () => {
        const storage = await fresh();
        await writeWhole(storage, "notes.txt", "hello");
        await storage.makeFolder("photos");

        const file = await storage.stat("notes.txt");
        expect(file).toEqual(expect.objectContaining({ kind: "file", size: 5 }));
        expect(typeof file?.changeTag).toBe("string");
        expect(file?.modifiedAt === null || file?.modifiedAt instanceof Date).toBe(true);
        expect(await storage.stat("photos")).toEqual(
          expect.objectContaining({ kind: "folder", size: 0, changeTag: null }),
        );
      });

      it("answers undefined where nothing is, its folder too", async () => {
        const storage = await fresh();

        expect(await storage.stat("missing.txt")).toBeUndefined();
        expect(await storage.stat("missing/inside.txt")).toBeUndefined();
      });

      it("answers another change tag once the file changes", async () => {
        const storage = await fresh();
        await writeWhole(storage, "notes.txt", "first");
        const before = await storage.stat("notes.txt");

        await writeWhole(storage, "notes.txt", "the second, longer", "replace");

        const after = await storage.stat("notes.txt");
        expect(after?.size).toBe(18);
        expect(after?.changeTag).not.toBe(before?.changeTag);
      });
    });

    describe("read", () => {
      it("reads a file whole, or one byte range with both ends included", async () => {
        const storage = await fresh();
        await writeWhole(storage, "folder-less.txt", "0123456789");

        expect(await textOf(await storage.read("folder-less.txt"))).toBe("0123456789");
        expect(await textOf(await storage.read("folder-less.txt", { start: 2, end: 5 }))).toBe(
          "2345",
        );
        expect(await textOf(await storage.read("folder-less.txt", { start: 9, end: 9 }))).toBe("9");
      });

      it("fails as not found for a file that isn't there", async () => {
        const storage = await fresh();

        expect(await failureKind(storage.read("missing.txt"))).toBe("not-found");
      });
    });

    describe("write in parts", () => {
      it("puts the parts in place, sent in any order, a part sent again replacing it", async () => {
        const storage = await fresh();
        const whole = digits(2 * partSize + 2);
        const part = (number: number) => partAt(whole, partSize, number);
        let token = await storage.beginWrite("parts.txt", start(whole.length, "if-free", partSize));
        token = roundTripped(await storage.writePart(roundTripped(token), 3, partOf(part(3))));
        token = roundTripped(await storage.writePart(token, 1, partOf("x".repeat(partSize))));
        token = roundTripped(await storage.writePart(token, 2, partOf(part(2))));
        token = roundTripped(await storage.writePart(token, 1, partOf(part(1))));
        await storage.completeWrite(token);

        expect(await textOf(await storage.read("parts.txt"))).toBe(whole);
        expect(await storage.stat("parts.txt")).toEqual(
          expect.objectContaining({ kind: "file", size: whole.length }),
        );
      });

      it("writes an empty file", async () => {
        const storage = await fresh();
        await storage.completeWrite(await storage.beginWrite("empty.txt", start(0, "if-free")));

        expect(await storage.stat("empty.txt")).toEqual(
          expect.objectContaining({ kind: "file", size: 0 }),
        );
      });

      it("shows nothing at the name until the write completes", async () => {
        const storage = await fresh();
        await storage.makeFolder("inbox");
        const token = await storage.beginWrite("inbox/new.txt", start(4, "if-free"));
        await storage.writePart(token, 1, partOf("abcd"));

        expect(await storage.stat("inbox/new.txt")).toBeUndefined();
        expect(await listAll(storage, "inbox")).toEqual([]);

        await storage.completeWrite(token);
        expect((await listAll(storage, "inbox")).map((entry) => entry.name)).toEqual(["new.txt"]);
      });

      it("puts the write at the path completing names, rather than the one it began at", async () => {
        const storage = await fresh();
        const token = await storage.beginWrite("asked.txt", start(4, "if-free"));
        await storage.writePart(token, 1, partOf("abcd"));
        await writeWhole(storage, "asked.txt", "other writer");

        await storage.completeWrite(roundTripped(token), "asked (2).txt");

        expect(await textOf(await storage.read("asked (2).txt"))).toBe("abcd");
        expect(await textOf(await storage.read("asked.txt"))).toBe("other writer");
      });

      it("drops an aborted write, leaving nothing", async () => {
        const storage = await fresh();
        const token = await storage.beginWrite("dropped.txt", start(4, "if-free"));
        await storage.writePart(token, 1, partOf("abcd"));

        await storage.abortWrite(roundTripped(token));

        expect(await storage.stat("dropped.txt")).toBeUndefined();
        expect(await listAll(storage, "")).toEqual([]);
        expect(await failureKind(storage.completeWrite(token))).toBe("not-found");
      });

      it("refuses an if-free write onto a name taken, also when taken after it began", async () => {
        const storage = await fresh();
        await writeWhole(storage, "taken.txt", "first");
        expect(await failureKind(writeWhole(storage, "taken.txt", "second"))).toBe("already-there");

        const token = await storage.beginWrite("late.txt", start(3, "if-free"));
        await storage.writePart(token, 1, partOf("new"));
        await writeWhole(storage, "late.txt", "other writer");
        expect(await failureKind(storage.completeWrite(token))).toBe("already-there");
        await storage.abortWrite(token);

        expect(await textOf(await storage.read("taken.txt"))).toBe("first");
        expect(await textOf(await storage.read("late.txt"))).toBe("other writer");
      });

      it("replaces the file there with a replacing write", async () => {
        const storage = await fresh();
        await writeWhole(storage, "notes.txt", "the old text");

        await writeWhole(storage, "notes.txt", "new", "replace");

        expect(await textOf(await storage.read("notes.txt"))).toBe("new");
      });

      it("refuses to complete a write whose parts don't make its size", async () => {
        const storage = await fresh();
        const first = partAt(digits(2 * partSize), partSize, 1);
        const token = await storage.beginWrite(
          "short.txt",
          start(2 * partSize, "if-free", partSize),
        );
        await storage.writePart(token, 1, partOf(first));

        expect(await failureKind(storage.completeWrite(token))).toBe("refused-by-the-storage");
        await storage.abortWrite(token);
        expect(await storage.stat("short.txt")).toBeUndefined();
      });

      it("refuses a part holding fewer bytes than its size, and takes it whole when sent again", async () => {
        const storage = await fresh();
        const whole = digits(2 * partSize);
        const first = partAt(whole, partSize, 1);
        const token = await storage.beginWrite("cut.txt", start(whole.length, "if-free", partSize));
        await storage.writePart(token, 2, partOf(partAt(whole, partSize, 2)));

        expect(await failureKind(storage.writePart(token, 1, partOf(first.slice(0, 2))))).toBe(
          "refused-by-the-storage",
        );
        await storage.writePart(token, 1, partOf(first));
        await storage.completeWrite(token);
        expect(await textOf(await storage.read("cut.txt"))).toBe(whole);
      });

      it("fails as not found for a write into a folder that isn't there", async () => {
        const storage = await fresh();

        expect(await failureKind(writeWhole(storage, "missing/new.txt", "abc"))).toBe("not-found");
      });
    });

    describe("make a folder", () => {
      it("makes one folder in a folder that is there", async () => {
        const storage = await fresh();
        await storage.makeFolder("one");
        await storage.makeFolder("one/two");

        expect(await storage.stat("one/two")).toEqual(expect.objectContaining({ kind: "folder" }));
      });

      it("fails as already there for a name taken, and as not found without its parent", async () => {
        const storage = await fresh();
        await storage.makeFolder("one");
        await writeWhole(storage, "file.txt", "abc");

        expect(await failureKind(storage.makeFolder("one"))).toBe("already-there");
        expect(await failureKind(storage.makeFolder("file.txt"))).toBe("already-there");
        expect(await failureKind(storage.makeFolder("missing/two"))).toBe("not-found");
      });
    });

    describe("move", () => {
      it("moves a file, reporting its progress to the end", async () => {
        const storage = await fresh();
        await storage.makeFolder("to");
        await writeWhole(storage, "from.txt", "moving");
        const progress: TransferProgress[] = [];

        await storage.move("from.txt", "to/moved.txt", (step) => progress.push(step));

        expect(await storage.stat("from.txt")).toBeUndefined();
        expect(await textOf(await storage.read("to/moved.txt"))).toBe("moving");
        expectFinished(progress);
      });

      it("moves a folder whole", async () => {
        const storage = await fresh();
        await storage.makeFolder("album");
        await storage.makeFolder("album/inner");
        await writeWhole(storage, "album/inner/photo.jpg", "pixels");
        const progress: TransferProgress[] = [];

        await storage.move("album", "renamed", (step) => progress.push(step));

        expect(await storage.stat("album")).toBeUndefined();
        expect(await textOf(await storage.read("renamed/inner/photo.jpg"))).toBe("pixels");
        expectFinished(progress);
      });

      it("fails as already there onto a name taken, moving nothing", async () => {
        const storage = await fresh();
        await writeWhole(storage, "one.txt", "one");
        await writeWhole(storage, "two.txt", "two");
        await storage.makeFolder("folder");
        await storage.makeFolder("other");

        expect(await failureKind(storage.move("one.txt", "two.txt"))).toBe("already-there");
        expect(await failureKind(storage.move("folder", "other"))).toBe("already-there");
        expect(await failureKind(storage.move("folder", "two.txt"))).toBe("already-there");

        expect(await textOf(await storage.read("one.txt"))).toBe("one");
        expect(await textOf(await storage.read("two.txt"))).toBe("two");
        expect(await storage.stat("folder")).toEqual(expect.objectContaining({ kind: "folder" }));
      });

      it("fails as not found for what isn't there", async () => {
        const storage = await fresh();

        expect(await failureKind(storage.move("missing.txt", "moved.txt"))).toBe("not-found");
      });
    });

    describe("copy", () => {
      it("copies a file, keeping the original, reporting its progress to the end", async () => {
        const storage = await fresh();
        await writeWhole(storage, "original.txt", "copied");
        const progress: TransferProgress[] = [];

        await storage.copy("original.txt", "copy.txt", (step) => progress.push(step));

        expect(await textOf(await storage.read("original.txt"))).toBe("copied");
        expect(await textOf(await storage.read("copy.txt"))).toBe("copied");
        expectFinished(progress);
        expect(progress.at(-1)).toEqual({
          files: { done: 1, total: 1 },
          bytes: { done: 6, total: 6 },
        });
      });

      it("copies a folder whole, counting its files and bytes", async () => {
        const storage = await fresh();
        await storage.makeFolder("album");
        await storage.makeFolder("album/inner");
        await writeWhole(storage, "album/one.txt", "one");
        await writeWhole(storage, "album/inner/two.txt", "second");
        const progress: TransferProgress[] = [];

        await storage.copy("album", "album copy", (step) => progress.push(step));

        expect(await textOf(await storage.read("album/inner/two.txt"))).toBe("second");
        expect(await textOf(await storage.read("album copy/one.txt"))).toBe("one");
        expect(await textOf(await storage.read("album copy/inner/two.txt"))).toBe("second");
        expectFinished(progress);
        expect(progress.at(-1)).toEqual({
          files: { done: 2, total: 2 },
          bytes: { done: 9, total: 9 },
        });
      });

      it("fails as already there onto a name taken, and as not found for what isn't there", async () => {
        const storage = await fresh();
        await writeWhole(storage, "one.txt", "one");
        await writeWhole(storage, "two.txt", "two");
        await storage.makeFolder("folder");

        expect(await failureKind(storage.copy("one.txt", "two.txt"))).toBe("already-there");
        expect(await failureKind(storage.copy("folder", "one.txt"))).toBe("already-there");
        expect(await failureKind(storage.copy("missing.txt", "three.txt"))).toBe("not-found");
        expect(await textOf(await storage.read("two.txt"))).toBe("two");
      });
    });

    describe("delete", () => {
      it("deletes a file, and a folder whole", async () => {
        const storage = await fresh();
        await writeWhole(storage, "file.txt", "gone");
        await storage.makeFolder("folder");
        await storage.makeFolder("folder/inner");
        await writeWhole(storage, "folder/inner/file.txt", "gone too");

        await storage.delete("file.txt");
        await storage.delete("folder");

        expect(await storage.stat("file.txt")).toBeUndefined();
        expect(await storage.stat("folder")).toBeUndefined();
        expect(await listAll(storage, "")).toEqual([]);
      });

      it("fails as not found for what isn't there", async () => {
        const storage = await fresh();

        expect(await failureKind(storage.delete("missing.txt"))).toBe("not-found");
      });
    });

    it("answers the space left as bytes, or as not reported", async () => {
      const storage = await fresh();

      const spaceLeft = await storage.spaceLeft();

      expect(spaceLeft === "not-reported" || (Number.isFinite(spaceLeft) && spaceLeft >= 0)).toBe(
        true,
      );
    });

    describe("paths outside the root", () => {
      for (const path of ["..", "../outside.txt", "folder/../../outside.txt", "/etc/passwd"]) {
        it(`refuses ${path} in every operation, as refused by the storage`, async () => {
          const storage = await fresh();
          await storage.makeFolder("folder");
          await writeWhole(storage, "inside.txt", "inside");
          const refused = "refused-by-the-storage";

          expect(await failureKind(storage.list(path))).toBe(refused);
          expect(await failureKind(storage.stat(path))).toBe(refused);
          expect(await failureKind(storage.read(path))).toBe(refused);
          expect(await failureKind(storage.beginWrite(path, start(1, "replace")))).toBe(refused);
          expect(await failureKind(storage.makeFolder(path))).toBe(refused);
          expect(await failureKind(storage.move("inside.txt", path))).toBe(refused);
          expect(await failureKind(storage.move(path, "moved.txt"))).toBe(refused);
          expect(await failureKind(storage.copy("inside.txt", path))).toBe(refused);
          expect(await failureKind(storage.copy(path, "copied.txt"))).toBe(refused);
          expect(await failureKind(storage.delete(path))).toBe(refused);
          expect(await textOf(await storage.read("inside.txt"))).toBe("inside");
        });
      }
    });
  });
}

function start(size: number, mode: WriteMode, partSize = Math.max(size, 1)) {
  return { size, mode, partSize };
}

/** `0123456789…`, repeated to a length. */
function digits(length: number): string {
  return Array.from({ length }, (_, index) => String(index % 10)).join("");
}

/** One part of a text cut into parts of one size, counting from 1, the last holding the rest. */
function partAt(text: string, partSize: number, partNumber: number): string {
  return text.slice((partNumber - 1) * partSize, partNumber * partSize);
}

function partOf(text: string): Readable {
  return Readable.from([Buffer.from(text)]);
}

/** A token as the unfinished upload's row keeps it, between calls. */
function roundTripped(token: WriteToken): WriteToken {
  return JSON.parse(JSON.stringify(token)) as WriteToken;
}

/** Writes a file in one part. */
async function writeWhole(
  storage: FilesSpaceStorage,
  path: string,
  text: string,
  mode: WriteMode = "if-free",
): Promise<void> {
  const size = Buffer.byteLength(text);
  const token = await storage.beginWrite(path, start(size, mode));
  await storage.writePart(token, 1, partOf(text));
  await storage.completeWrite(token);
}

async function listAll(storage: FilesSpaceStorage, path: string): Promise<StorageListing[]> {
  const entries: StorageListing[] = [];
  let cursor: string | undefined;
  do {
    const page = await storage.list(path, cursor);
    entries.push(...page.entries);
    cursor = page.cursor ?? undefined;
  } while (cursor !== undefined);
  return entries;
}

function byName(entries: readonly StorageListing[]): StorageListing[] {
  return entries.toSorted((one, other) => (one.name < other.name ? -1 : 1));
}

async function textOf(stream: Readable): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer));
  }
  return Buffer.concat(chunks).toString();
}

function expectFinished(progress: readonly TransferProgress[]): void {
  const last = progress.at(-1);
  expect(last).toBeDefined();
  expect(last?.files.done).toBe(last?.files.total);
  expect(last?.bytes.done).toBe(last?.bytes.total);
}

/**
 * How a call failed: its `StorageFailure`'s kind, else what it did instead, for a test to compare
 * with the kind it expects.
 */
export async function failureKind(call: Promise<unknown>): Promise<string> {
  try {
    await call;
    return "no failure";
  } catch (error) {
    return error instanceof StorageFailure ? error.kind : `not a StorageFailure: ${String(error)}`;
  }
}
