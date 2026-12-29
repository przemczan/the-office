/**
 * The two messages of the emulator's `streamScreenshot` (`emulator_controller.proto` in the SDK's
 * `emulator/lib`), and gRPC's framing of them: one byte that says whether it is compressed, never
 * here, and the length in four.
 */

const FRAME_HEAD_BYTES = 5;
/** More than a picture of the whole screen, 1080 × 2400, takes, even uncompressed. */
const MESSAGE_MAX_BYTES = 16 * 1024 * 1024;

const WIDTH_FIELD = 3;
const HEIGHT_FIELD = 4;
/** `Image.image`, the picture's bytes. */
const IMAGE_FIELD = 4;

const VARINT = 0;
const FIXED_64 = 1;
const LENGTH_DELIMITED = 2;
const FIXED_32 = 5;

/**
 * `ImageFormat`, framed: a PNG, the format's zero, with both sides (spec §2.13.1) of the box the
 * picture fits in, whichever way the phone is turned.
 */
export function screenshotRequest(boxPixels: number): Buffer {
  return framed(
    Buffer.from([
      (WIDTH_FIELD << 3) | VARINT,
      ...varint(boxPixels),
      (HEIGHT_FIELD << 3) | VARINT,
      ...varint(boxPixels),
    ]),
  );
}

export function framed(message: Buffer): Buffer {
  const head = Buffer.alloc(FRAME_HEAD_BYTES);
  head.writeUInt32BE(message.length, 1);
  return Buffer.concat([head, message]);
}

/** Puts the framed messages back together from the chunks they arrive in. */
export class MessageReader {
  private chunks: Buffer[] = [];
  private held = 0;
  private needed = FRAME_HEAD_BYTES;

  /** The messages this chunk completed, in order. */
  push(chunk: Buffer): Buffer[] {
    this.chunks.push(chunk);
    this.held += chunk.length;
    if (this.held < this.needed) return [];
    let bytes = Buffer.concat(this.chunks);
    const messages: Buffer[] = [];
    this.needed = FRAME_HEAD_BYTES;
    while (bytes.length >= FRAME_HEAD_BYTES) {
      const length = bytes.readUInt32BE(1);
      if (bytes[0] !== 0 || length > MESSAGE_MAX_BYTES) throw new Error("Not a picture's message.");
      this.needed = FRAME_HEAD_BYTES + length;
      if (bytes.length < this.needed) break;
      messages.push(bytes.subarray(FRAME_HEAD_BYTES, this.needed));
      bytes = bytes.subarray(this.needed);
      this.needed = FRAME_HEAD_BYTES;
    }
    this.chunks = [bytes];
    this.held = bytes.length;
    return messages;
  }
}

/** The PNG of an `Image`; undefined when it has none, as with the phone's screen off. */
export function pngOfImage(message: Buffer): Buffer | undefined {
  let at = 0;
  const readVarint = () => {
    let value = 0;
    for (let scale = 1; ; scale *= 128) {
      const byte = message[at++];
      if (byte === undefined) throw new Error("The picture's message is cut short.");
      value += (byte % 128) * scale;
      if (byte < 128) return value;
    }
  };
  while (at < message.length) {
    const tag = readVarint();
    const kind = tag % 8;
    if (kind === VARINT) readVarint();
    else if (kind === FIXED_64) at += 8;
    else if (kind === FIXED_32) at += 4;
    else if (kind === LENGTH_DELIMITED) {
      const length = readVarint();
      const bytes = message.subarray(at, at + length);
      if (bytes.length < length) throw new Error("The picture's message is cut short.");
      at += length;
      if (Math.floor(tag / 8) === IMAGE_FIELD && length > 0) return bytes;
    } else throw new Error("The picture's message can't be read.");
  }
  return undefined;
}

function varint(value: number): number[] {
  const bytes: number[] = [];
  let left = value;
  for (; left >= 128; left = Math.floor(left / 128)) bytes.push((left % 128) | 128);
  return [...bytes, left];
}
