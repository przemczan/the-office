import type { Readable } from "node:stream";
import { fromBufferPromise, getFileNameLowLevel, type Entry, type ZipFile } from "yauzl";

/** A file in a zip: its path as the zip names it (`/` between folders) and its size unpacked. */
export interface ZipEntry {
  readonly path: string;
  /** Unpacked, in bytes. */
  readonly size: number;
}

/** A zip The Office can't read, or a file in it it won't unpack, in words an Agent can act on. */
export class ZipUnreadable extends Error {}

/** A zip's file as an Agent reads its list: its path and size, on a line of its own. */
export function zipEntryLine(entry: ZipEntry): string {
  return `${entry.path} (${entry.size} bytes)`;
}

/**
 * Every file a zip holds, in the zip's order; folders are left out. Read in memory, never unpacked
 * to disk, so a path or a link in it can't reach outside. Names are decoded here rather than checked
 * by yauzl: nothing is written out, so a path out of the folder is only a name.
 */
export async function zipEntriesOf(zip: Uint8Array): Promise<readonly ZipEntry[]> {
  return withZip(zip, async (zipFile) => {
    const entries: ZipEntry[] = [];
    for await (const entry of zipFile.eachEntry()) {
      const path = pathOf(entry);
      if (!isFolder(path)) entries.push({ path, size: entry.uncompressedSize });
    }
    return entries;
  });
}

/**
 * One file's bytes, unpacked in memory; undefined when the zip holds no file at that path. Refused
 * (`ZipUnreadable`) when it is encrypted or unpacks to more than `sizeLimit` bytes.
 */
export async function zipEntryOf(
  zip: Uint8Array,
  path: string,
  sizeLimit: number,
): Promise<{ readonly entry: ZipEntry; readonly content: Uint8Array } | undefined> {
  return withZip(zip, async (zipFile) => {
    for await (const entry of zipFile.eachEntry()) {
      if (pathOf(entry) !== path || isFolder(path)) continue;
      if (entry.isEncrypted()) {
        throw new ZipUnreadable(`"${path}" in this zip is encrypted, so it can't be read.`);
      }
      if (entry.uncompressedSize > sizeLimit) {
        throw new ZipUnreadable(
          `"${path}" in this zip unpacks to ${entry.uncompressedSize} bytes, more than the ${sizeLimit} The Office reads.`,
        );
      }
      const content = await contentOf(await zipFile.openReadStreamPromise(entry));
      return { entry: { path, size: entry.uncompressedSize }, content };
    }
    return undefined;
  });
}

async function withZip<T>(zip: Uint8Array, read: (zipFile: ZipFile) => Promise<T>): Promise<T> {
  const zipFile = await fromBufferPromise(Buffer.from(zip), {
    decodeStrings: false,
    validateEntrySizes: true,
  }).catch(() => {
    throw unreadable();
  });
  try {
    return await read(zipFile);
  } catch (error) {
    throw error instanceof ZipUnreadable ? error : unreadable();
  } finally {
    zipFile.close();
  }
}

function unreadable(): ZipUnreadable {
  return new ZipUnreadable("The Office can't open this zip, so it can't be read.");
}

function pathOf(entry: Entry): string {
  return getFileNameLowLevel(
    entry.generalPurposeBitFlag,
    entry.fileNameRaw,
    entry.extraFields,
    false,
  );
}

function isFolder(path: string): boolean {
  return path.endsWith("/");
}

/** yauzl checks the size as it reads, so a file can't unpack to more than it declared. */
async function contentOf(stream: Readable): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return new Uint8Array(Buffer.concat(chunks));
}
