import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import { lineReader, type LineReading, type LinesPart } from "./text-lines.js";

/**
 * Reads a text by its lines, as UTF-8, within `budget` characters. The text is streamed line by
 * line, as it can be far larger than any answer, and every line is counted.
 */
export async function linesPartOf(
  content: Readable,
  reading: LineReading,
  budget: number,
): Promise<LinesPart> {
  const reader = lineReader(reading, budget);
  const lines = createInterface({ input: content, crlfDelay: Infinity });
  try {
    for await (const line of lines) reader.take(line);
  } finally {
    lines.close();
    content.destroy();
  }
  return reader.part();
}

/** A stream's bytes, whole, the stream destroyed once read. */
export async function wholeOf(content: Readable): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  try {
    for await (const chunk of content) chunks.push(chunk as Uint8Array);
  } finally {
    content.destroy();
  }
  return Buffer.concat(chunks);
}
