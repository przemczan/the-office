import { stripVTControlCharacters } from "node:util";

/** A number a command printed after its label, with what stood straight after it. */
export interface Score {
  readonly value: number;
  /** Such as `s` or `%`; empty for none. */
  readonly unit: string;
}

/**
 * Not followed by more digits, so that `1,234`, `1.2.3`, `1:23` or `1_000` is never read as its first
 * part.
 */
const NUMBER_AND_UNIT =
  /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(?![.,:_'’\u00a0\u202f]?\d)([\p{L}%°][\p{L}%°/]*)?/iu;

/** Such as `1m 23.4s`, whose first number alone would hide how the rest changes. */
const TIME_IN_PARTS =
  /^\d+(?:\.\d+)?\s*(?:d|h|hr|m|min)\s*\d+(?:\.\d+)?\s*(?:h|hr|m|min|s|sec|ms)\b/iu;

/**
 * The score on the last line that has the label, then an optional `:` or `=`, then a number (spec
 * 2.21, "Reading a score"); undefined when no line has one, or when that number can't be read whole,
 * as an earlier line may be of something else.
 */
export function readScore(output: string, label: string): Score | undefined {
  // A label such as `score=` or `$` stands apart from the number by itself.
  const separator = /[\p{L}\p{N}]$/u.test(label)
    ? String.raw`(?:\s*[:=]\s*|\s+)`
    : String.raw`\s*[:=]?\s*`;
  const upToNumber = new RegExp(
    String.raw`(?<![\p{L}\p{N}_])${escaped(label)}${separator}(?=[+-]?\.?\d)`,
    "iu",
  );
  const lines = stripVTControlCharacters(output).split(/\r\n|\n|\r/);
  for (const line of lines.toReversed()) {
    const found = upToNumber.exec(line);
    if (found) return scoreAtStartOf(line.slice(found.index + found[0].length));
  }
  return undefined;
}

function scoreAtStartOf(text: string): Score | undefined {
  if (TIME_IN_PARTS.test(text)) return undefined;
  const found = NUMBER_AND_UNIT.exec(text);
  const value = Number(found?.[1]);
  return found && Number.isFinite(value) ? { value, unit: found[2] ?? "" } : undefined;
}

/** Rounded, as a score that stands beside the start is worked out, though never its whole part. */
export function scoreWords({ value, unit }: Score): string {
  return `${Math.abs(value) >= 1e5 ? Math.round(value) : Number(value.toPrecision(6))}${unit}`;
}

/** The middle value, or the mean of the middle two of an even number; throws for none. */
export function medianOf(values: readonly number[]): number {
  const sorted = values.toSorted((one, other) => one - other);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle];
  if (upper === undefined) throw new Error("There is no median of no runs.");
  const lower = sorted[middle - 1];
  return sorted.length % 2 === 1 || lower === undefined ? upper : (lower + upper) / 2;
}

function escaped(label: string): string {
  return label.replace(/[\\^$.*+?()[\]{}|/]/g, String.raw`\$&`);
}
