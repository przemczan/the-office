import { open } from "node:fs/promises";

/** The most of a log one read answers; the reader reads on from the offset it gets. */
const MOST_BYTES_PER_READ = 256 * 1024;

/** A slice of a log and where to read on from. */
export interface LogSlice {
  readonly text: string;
  readonly nextOffset: number;
}

/**
 * The log at `path` from byte `from` on, at most so much at once and never cutting a character in
 * two, and the offset to read on from; nothing yet when there is no log.
 */
export async function readLogFrom(path: string, from: number): Promise<LogSlice> {
  const file = await open(path, "r").catch(() => undefined);
  if (file === undefined) return { text: "", nextOffset: from };
  try {
    const buffer = Buffer.alloc(MOST_BYTES_PER_READ);
    const { bytesRead } = await file.read(buffer, 0, MOST_BYTES_PER_READ, from);
    const whole = wholeCharacters(buffer.subarray(0, bytesRead));
    return { text: whole.toString("utf8"), nextOffset: from + whole.length };
  } finally {
    await file.close();
  }
}

/** The bytes up to the last whole UTF-8 character. */
function wholeCharacters(bytes: Buffer): Buffer {
  // A character is at most 4 bytes: look back at most 3 for a lead byte whose sequence is cut.
  for (let back = 1; back <= Math.min(3, bytes.length); back++) {
    const byte = bytes[bytes.length - back] ?? 0;
    if ((byte & 0xc0) === 0x80) continue;
    const length = byte >= 0xf0 ? 4 : byte >= 0xe0 ? 3 : byte >= 0xc0 ? 2 : 1;
    return length > back ? bytes.subarray(0, bytes.length - back) : bytes;
  }
  return bytes;
}
