// A local disk's names are bytes, which need not be valid UTF-8 (spec §2.17, "Local disk", "What it
// lacks"). The port's names are text, which Postgres keeps, so each byte that isn't part of valid
// UTF-8 is shown as one private-use character, U+F780 to U+F7FF for the bytes 0x80 to 0xFF, and
// read back as that byte: every name on the disk maps to one name of the port and back.
//
// To keep the mapping one-to-one, a name whose valid UTF-8 holds one of those characters itself is
// read byte by byte too, so each of the port's U+F780 to U+F7FF stands for one byte alone. A name
// The Office writes holding one of them (private use, so rare) is written as that byte.

const FIRST_STAND_IN = 0xf780;
const LAST_STAND_IN = 0xf7ff;
/** The stand-in of byte `b` is `b + STAND_IN_OFFSET`. */
const STAND_IN_OFFSET = 0xf700;

/** A name read from the disk: as text, and whether its bytes weren't valid UTF-8. */
export interface NameFromDisk {
  readonly name: string;
  readonly notUtf8: boolean;
}

/** A name's bytes on the disk read as the port's text. */
export function nameFromBytes(bytes: Uint8Array): NameFromDisk {
  let name = "";
  let notUtf8 = false;
  let at = 0;
  while (at < bytes.length) {
    const decoded = utf8CodePoint(bytes, at);
    if (decoded && !isStandIn(decoded.codePoint)) {
      name += String.fromCodePoint(decoded.codePoint);
      at += decoded.length;
    } else {
      name += String.fromCodePoint(STAND_IN_OFFSET + (bytes[at] as number));
      notUtf8 = true;
      at += 1;
    }
  }
  return { name, notUtf8 };
}

/** The port's name as the bytes the disk holds it by. */
export function bytesFromName(name: string): Buffer {
  const parts: Buffer[] = [];
  let text = "";
  for (const character of name) {
    const codePoint = character.codePointAt(0) as number;
    if (!isStandIn(codePoint)) {
      text += character;
      continue;
    }
    parts.push(Buffer.from(text, "utf8"), Buffer.of(codePoint - STAND_IN_OFFSET));
    text = "";
  }
  parts.push(Buffer.from(text, "utf8"));
  return Buffer.concat(parts);
}

function isStandIn(codePoint: number): boolean {
  return codePoint >= FIRST_STAND_IN && codePoint <= LAST_STAND_IN;
}

/**
 * The code point of the well-formed UTF-8 sequence at `at` (RFC 3629: shortest form, no
 * surrogates, at most U+10FFFF); undefined when the bytes there aren't one.
 */
function utf8CodePoint(
  bytes: Uint8Array,
  at: number,
): { codePoint: number; length: number } | undefined {
  const lead = bytes[at] as number;
  if (lead < 0x80) return { codePoint: lead, length: 1 };
  let length: number;
  let codePoint: number;
  let lowest: number;
  if (lead >= 0xc2 && lead <= 0xdf) {
    [length, codePoint, lowest] = [2, lead & 0x1f, 0x80];
  } else if (lead >= 0xe0 && lead <= 0xef) {
    [length, codePoint, lowest] = [3, lead & 0x0f, 0x800];
  } else if (lead >= 0xf0 && lead <= 0xf4) {
    [length, codePoint, lowest] = [4, lead & 0x07, 0x10000];
  } else {
    return undefined;
  }
  if (at + length > bytes.length) return undefined;
  for (let next = at + 1; next < at + length; next += 1) {
    const byte = bytes[next] as number;
    if ((byte & 0xc0) !== 0x80) return undefined;
    codePoint = (codePoint << 6) | (byte & 0x3f);
  }
  if (codePoint < lowest || codePoint > 0x10ffff) return undefined;
  if (codePoint >= 0xd800 && codePoint <= 0xdfff) return undefined;
  return { codePoint, length };
}
