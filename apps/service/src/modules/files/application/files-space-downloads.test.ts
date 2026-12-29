import { Readable } from "node:stream";
import yauzl from "yauzl";
import { describe, expect, it } from "vitest";
import { RangeNotSatisfiable } from "../../../platform/files/byte-ranges.js";
import { filesTestbed } from "./files-application.fixtures.js";
import { FilesSpaceDownloads } from "./files-space-downloads.js";

async function bytesOf(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk as Uint8Array));
  return Buffer.concat(chunks);
}

function contentOf(file: yauzl.ZipFile, entry: yauzl.Entry): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    file.openReadStream(entry, (error, stream) => {
      if (error) reject(error);
      else resolve(bytesOf(stream));
    });
  });
}

/** Every entry of a zip by its name, folders with a null content. */
async function unzipped(zip: Buffer): Promise<Map<string, string | null>> {
  const file = await new Promise<yauzl.ZipFile>((resolve, reject) => {
    yauzl.fromBuffer(zip, { lazyEntries: true }, (error, opened) => {
      if (error) reject(error);
      else resolve(opened);
    });
  });
  const found = new Map<string, string | null>();
  await new Promise<void>((resolve, reject) => {
    file.on("error", reject);
    file.on("end", resolve);
    file.on("entry", (entry: yauzl.Entry) => {
      if (entry.fileName.endsWith("/")) {
        found.set(entry.fileName.slice(0, -1), null);
        file.readEntry();
        return;
      }
      contentOf(file, entry).then((bytes) => {
        found.set(entry.fileName, bytes.toString());
        return file.readEntry();
      }, reject);
    });
    file.readEntry();
  });
  return found;
}

async function setup() {
  const files = filesTestbed();
  const { filesSpace } = await files.addLocal("Docs", "/data/docs", (disk) => {
    disk.putFile("guides/setup.md", "# Setup");
    disk.putFile("guides/deep/more.txt", "more");
    disk.putFolder("guides/empty");
    disk.putFile("notes.txt", "0123456789");
    disk.putFile(".office/bin/x", "binned");
  });
  const downloads = new FilesSpaceDownloads(files.writes, files.storages, files.fileKinds);
  const idOf = (path: string): string => files.index.atPath(filesSpace.id, path)?.id ?? "";
  return { filesSpace, downloads, idOf, files };
}

describe("FilesSpaceDownloads.content", () => {
  it("sends the whole file", async () => {
    const { filesSpace, downloads, idOf } = await setup();

    const content = await downloads.content(filesSpace.id, idOf("notes.txt"));

    expect(content.range).toBeUndefined();
    expect(content.size).toBe(10);
    expect((await bytesOf(content.stream)).toString()).toBe("0123456789");
  });

  it.each([
    [{ start: 2, end: 4 }, { start: 2, end: 4 }, "234"],
    [{ start: 7, end: null }, { start: 7, end: 9 }, "789"],
    [{ start: null, end: 3 }, { start: 7, end: 9 }, "789"],
    [{ start: 5, end: 99 }, { start: 5, end: 9 }, "56789"],
  ])("sends the bytes of one range %j", async (asked, range, body) => {
    const { filesSpace, downloads, idOf } = await setup();

    const content = await downloads.content(filesSpace.id, idOf("notes.txt"), asked);

    expect(content.range).toEqual(range);
    expect((await bytesOf(content.stream)).toString()).toBe(body);
  });

  it("refuses a range past the end, naming the size", async () => {
    const { filesSpace, downloads, idOf } = await setup();

    await expect(
      downloads.content(filesSpace.id, idOf("notes.txt"), { start: 10, end: null }),
    ).rejects.toEqual(new RangeNotSatisfiable(10));
  });

  it("refuses a folder", async () => {
    const { filesSpace, downloads, idOf } = await setup();

    await expect(downloads.content(filesSpace.id, idOf("guides"))).rejects.toThrow(/zip/);
  });
});

describe("FilesSpaceDownloads.zip", () => {
  it("zips a folder with its paths inside, empty folders kept", async () => {
    const { filesSpace, downloads, idOf } = await setup();

    const { name, stream } = await downloads.zip(filesSpace.id, [idOf("guides")]);

    expect(name).toBe("guides.zip");
    expect(await unzipped(await bytesOf(stream))).toEqual(
      new Map([
        ["guides/empty", null],
        ["guides/setup.md", "# Setup"],
        ["guides/deep/more.txt", "more"],
      ]),
    );
  });

  it("zips several entries, named by the Files space, and never the .office/ folder", async () => {
    const { filesSpace, downloads, idOf } = await setup();

    const { name, stream } = await downloads.zip(filesSpace.id, [
      idOf("notes.txt"),
      idOf("guides/deep"),
    ]);

    expect(name).toBe("Docs.zip");
    expect(await unzipped(await bytesOf(stream))).toEqual(
      new Map([
        ["notes.txt", "0123456789"],
        ["deep/more.txt", "more"],
      ]),
    );
  });

  it("refuses the root folder", async () => {
    const { filesSpace, downloads, idOf } = await setup();

    await expect(downloads.zip(filesSpace.id, [idOf("")])).rejects.toThrow(/root folder/);
  });
});
