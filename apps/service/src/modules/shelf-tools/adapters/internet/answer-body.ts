import type { IncomingMessage } from "node:http";
import { Transform, Writable, type Duplex } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createBrotliDecompress, createGunzip, createInflate, createInflateRaw } from "node:zlib";
import { ToolCallRefused } from "../../domain/tool-call.js";

/** An answer names one as a rule; many would only cost memory. */
const MOST_ENCODINGS = 3;

export interface AnswerBody {
  readonly bytes: Uint8Array;
  readonly wasDecompressed: boolean;
}

/**
 * Reads the answer's body, decompressed, and stops at once when more than `limitBytes` arrive or
 * come out of any decompression. Rejects for a body cut short or not compressed as it says.
 */
export async function readAnswerBody(
  answer: IncomingMessage,
  limitBytes: number,
  signal: AbortSignal,
): Promise<AnswerBody> {
  const firstByte = await peekFirstByte(answer);
  // No body, as after HEAD, whatever encoding the headers name.
  if (firstByte === undefined) return { bytes: new Uint8Array(), wasDecompressed: false };

  const decompressions = decompressionsFor(answer.headers["content-encoding"], firstByte);
  const chunks: Buffer[] = [];
  await pipeline(
    [
      answer,
      limitedTo(limitBytes),
      ...decompressions.flatMap((decompression) => [decompression, limitedTo(limitBytes)]),
      new Writable({
        write(chunk: Buffer, _encoding, done) {
          chunks.push(chunk);
          done();
        },
      }),
    ],
    { signal },
  );
  return { bytes: Buffer.concat(chunks), wasDecompressed: decompressions.length > 0 };
}

/** The body's first byte, left to be read again; undefined when the whole answer has no body. */
async function peekFirstByte(answer: IncomingMessage): Promise<number | undefined> {
  if (!answer.destroyed) {
    // An empty body may end without ever being readable, and a broken connection only closes.
    await new Promise<void>((resolve) => {
      for (const event of ["readable", "end", "close"]) answer.once(event, () => resolve());
    });
  }
  const chunk = answer.read() as Buffer | null;
  if (chunk === null) {
    if (!answer.complete) throw new Error("The answer was cut short.");
    return undefined;
  }
  answer.unshift(chunk);
  return chunk[0];
}

/** What undoes the encodings, the one applied last first. */
function decompressionsFor(contentEncoding: string | undefined, firstByte: number): Duplex[] {
  const encodings = (contentEncoding ?? "")
    .split(",")
    .map((encoding) => encoding.trim().toLowerCase())
    .filter((encoding) => encoding !== "" && encoding !== "identity")
    .toReversed();
  if (encodings.length > MOST_ENCODINGS) throw new Error("The answer has too many encodings.");
  return encodings.map((encoding, index) => {
    switch (encoding) {
      case "gzip":
      case "x-gzip":
        return createGunzip();
      case "br":
        return createBrotliDecompress();
      case "deflate":
        // Some servers leave out the zlib header, whose first byte ends in 8.
        return index > 0 || (firstByte & 0x0f) === 8 ? createInflate() : createInflateRaw();
      default:
        throw new Error("The answer has an unknown encoding.");
    }
  });
}

function limitedTo(limitBytes: number): Transform {
  let passed = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      passed += chunk.byteLength;
      if (passed <= limitBytes) return done(null, chunk);
      const megabytes = Math.round((limitBytes / 1024 / 1024) * 10) / 10;
      done(
        new ToolCallRefused("limit", `The answer is larger than the ${megabytes} MB it may be.`),
      );
    },
  });
}
