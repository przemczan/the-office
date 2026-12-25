import type { Readable } from "node:stream";
import { StorageFailure } from "../domain/storage-failure.js";

/**
 * A part's bytes, read whole before they are sent, so the time and the failures of where they come
 * from aren't the storage's, and a client can send them again; refused unless it holds exactly its
 * size, reading no more than one chunk past it.
 */
export async function partBytes(
  part: Readable,
  partNumber: number,
  expected: number,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let held = 0;
  for await (const chunk of part) {
    const bytes = asBuffer(chunk);
    held += bytes.length;
    if (held > expected) {
      throw new StorageFailure(
        "refused-by-the-storage",
        `Part ${partNumber} holds more than its ${expected} bytes; send it again.`,
      );
    }
    chunks.push(bytes);
  }
  if (held !== expected) {
    throw new StorageFailure(
      "refused-by-the-storage",
      `Part ${partNumber} holds ${held} bytes, not its ${expected}; send it again.`,
    );
  }
  return Buffer.concat(chunks, held);
}

export function asBuffer(chunk: unknown): Buffer {
  if (Buffer.isBuffer(chunk)) return chunk;
  return typeof chunk === "string" ? Buffer.from(chunk) : Buffer.from(chunk as Uint8Array);
}
