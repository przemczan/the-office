import { stripVTControlCharacters } from "node:util";

/** A number a command printed after its label, with what stood straight after it. */
export interface Score {
  readonly value: number;
  /** Such as `s` or `%`; empty for none. */
  readonly unit: string;
}

/** Not followed by more digits, so that `1,234` or `1.2.3` is never read as 1 or 1.2. */
const NUMBER_AND_UNIT = String.raw`([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(?![.,]?\d)([\p{L}%°][\p{L}%°/]*)?`;

/**
 * The score on the last line that has the label, then an optional `:` or `=`, then a number (spec
 * 2.21, "Reading a score"); undefined when no line has one.
 */
export function readScore(output: string, label: string): Score | undefined {
  const pattern = new RegExp(
    String.raw`(?<![\p{L}\p{N}_])${escaped(label)}(?:\s*[:=]\s*|\s+)${NUMBER_AND_UNIT}`,
    "iu",
  );
  const lines = stripVTControlCharacters(output).split(/\r\n|\n|\r/);
  for (const line of lines.toReversed()) {
    const found = pattern.exec(line);
    if (!found) continue;
    const value = Number(found[1]);
    if (Number.isFinite(value)) return { value, unit: found[2] ?? "" };
  }
  return undefined;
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
