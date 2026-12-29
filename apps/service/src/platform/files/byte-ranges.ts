/** Bytes `start` to `end`, both included. */
export interface ByteRange {
  readonly start: number;
  readonly end: number;
}

/** What a `Range: bytes=` header asked for: `bytes=a-b`, `bytes=a-` (end null) or `bytes=-n` (start null). */
export interface RangeAsked {
  readonly start: number | null;
  readonly end: number | null;
}

/** A range that starts past the file's last byte, or asks for no byte at all (HTTP 416). */
export class RangeNotSatisfiable extends Error {
  constructor(readonly size: number) {
    super(`The range lies outside the file's ${String(size)} bytes.`);
    this.name = "RangeNotSatisfiable";
  }
}

/**
 * The bytes a range names in a file of `size` bytes, an end past the last byte cut back to it
 * (RFC 9110 §14.1.2).
 */
export function resolveRange(asked: RangeAsked, size: number): ByteRange {
  const { start, end } = asked;
  if (start === null) {
    if (end === null || end === 0 || size === 0) throw new RangeNotSatisfiable(size);
    return { start: Math.max(0, size - end), end: size - 1 };
  }
  if (start >= size || (end !== null && end < start)) throw new RangeNotSatisfiable(size);
  return { start, end: end === null ? size - 1 : Math.min(end, size - 1) };
}

const SINGLE_RANGE = /^bytes=(\d*)-(\d*)$/;

/**
 * The one range a `Range` header asks for. Anything else (another unit, several ranges, a
 * malformed one) is none, so the whole file is sent, as RFC 9110 §14.2 lets a server do.
 */
export function parseRangeHeader(header: string | undefined): RangeAsked | undefined {
  const match = header === undefined ? null : SINGLE_RANGE.exec(header.trim());
  if (match === null) return undefined;
  const [, first = "", last = ""] = match;
  if (first === "" && last === "") return undefined;
  const start = first === "" ? null : Number(first);
  const end = last === "" ? null : Number(last);
  if (
    (start !== null && !Number.isSafeInteger(start)) ||
    (end !== null && !Number.isSafeInteger(end))
  ) {
    return undefined;
  }
  return { start, end };
}
