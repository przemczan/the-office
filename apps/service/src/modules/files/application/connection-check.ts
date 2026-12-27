import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { Injectable } from "@nestjs/common";
import type { FilesSpace } from "../domain/files-space.js";
import { FilesSpaceStorageFailure } from "../domain/files-space-storage-failure.js";
import { OFFICE_FOLDER } from "../domain/office-folder.js";
import { StorageFailure } from "../domain/storage-failure.js";
import type { FilesSpaceStorage } from "../ports/files-space-storage.js";

/**
 * The connection check (spec §2.17, "Connection check"): lists the root folder, then writes a
 * small test file in `.office/` (made first when it is missing), reads it back and deletes it for
 * good, never into the bin. A failure is the storage's `StorageFailure`.
 */
@Injectable()
export class ConnectionCheck {
  async run(storage: FilesSpaceStorage): Promise<void> {
    await storage.list("");
    await makeOfficeFolder(storage);
    const path = `${OFFICE_FOLDER}/connection-check-${randomUUID()}`;
    const written = new TextEncoder().encode(`The Office's connection check, ${path}\n`);
    const token = await storage.beginWrite(path, {
      mode: "replace",
      size: written.length,
      partSize: written.length,
    });
    try {
      const sent = await storage.writePart(token, 1, Readable.from([Buffer.from(written)]));
      await storage.completeWrite(sent);
    } catch (error) {
      await storage.abortWrite(token).catch(() => undefined);
      throw error;
    }
    let read: Buffer;
    try {
      read = await bytesOf(await storage.read(path));
    } catch (error) {
      await storage.delete(path).catch(() => undefined);
      throw error;
    }
    if (!Buffer.from(written).equals(read)) {
      await storage.delete(path).catch(() => undefined);
      throw new StorageFailure(
        "refused-by-the-storage",
        "The test file read back isn't what was written.",
      );
    }
    await storage.delete(path);
  }
}

/** Makes `.office/` at the root unless it is there; a file there is the storage's refusal. */
export async function makeOfficeFolder(storage: FilesSpaceStorage): Promise<void> {
  const held = await storage.stat(OFFICE_FOLDER);
  if (held?.kind === "folder") return;
  if (held?.kind === "file") {
    throw new StorageFailure(
      "refused-by-the-storage",
      `A file named ${OFFICE_FOLDER} is at the root, where The Office keeps its own folder.`,
    );
  }
  await storage.makeFolder(OFFICE_FOLDER);
}

/**
 * Fails as unreachable when the root folder isn't there or holds no `.office/`, which every Files
 * space's does once it is added: the disk below it may not be mounted, so what the index names and
 * the storage doesn't show is no sign that it was deleted.
 */
export async function refuseUnmounted(
  { id, name }: Pick<FilesSpace, "id" | "name">,
  storage: FilesSpaceStorage,
): Promise<void> {
  if ((await storage.stat(OFFICE_FOLDER))?.kind === "folder") return;
  const failure = new StorageFailure(
    "unreachable",
    `The root folder has no ${OFFICE_FOLDER} folder, as when its disk isn't mounted. Mount it, or press Try again if only that folder was deleted.`,
  );
  // Named here, as in a write across two Files spaces it would be taken for the other's.
  throw new FilesSpaceStorageFailure(id, name, failure);
}

async function bytesOf(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk as Uint8Array));
  return Buffer.concat(chunks);
}
