import { z } from "zod";
import {
  DEFAULT_CONTEXT_LINES,
  DEFAULT_LINE_COUNT,
  lineCountWords,
  MAX_CONTEXT_LINES,
  MAX_LINE_COUNT,
  type LineReading,
  type LinesPart,
} from "./text-lines.js";
import { zipEntryLine, type ZipEntry } from "./zip-reading.js";

// How an Office tool answers a file it reads (spec §6, "Reading records"): `read_attachment` an
// Attachment, `read_files_space_file` a Files space's file, the same way.

/**
 * The most characters a reading tool answers a text file or a PDF's text with, its header
 * included. Claude Code keeps a tool's answer in the session only up to 50,000 characters; a
 * longer one is saved to a file in the engine's own folder, which Agents may not read, and the
 * session sees a 2 KB preview.
 * Measured on 2026-11-10 with Claude Code 2.1.310 (Agent SDK 0.3.310), on claude-haiku-5-5: an
 * Office-style SDK MCP tool answered 10,000 to 80,000 characters, and the model reported which
 * answers it saw whole. 50,000 came back inline and 50,001 was saved to a file; 45,000 two-byte
 * characters (90,000 bytes) came back inline, so the limit counts characters. Half of it leaves
 * a clear margin for a later engine lowering it.
 */
export const TOOL_ANSWER_BUDGET = 25_000;

/**
 * Room for the words after the heading, a PDF's the longest: a 50 MB file has fewer than 100
 * million lines.
 */
export const LINES_HEADING_ROOM =
  ", its text in 99,999,999 lines, a marker line before each page:\n\n".length;

/** Room for the words naming a file in a zip, besides its path: a 50 MB file's size the longest. */
export const ZIP_ENTRY_HEADING_ROOM = ", a zip.\n\nIn it,  (99999999 bytes)".length;

/** A reading the tool can't act on, such as fromCharacter in a search, in the Agent's words. */
export class ReadingRefused extends Error {}

/** The fields a reading tool takes to read a file by its lines, a slice or a search, or in a zip. */
export const READING_INPUT_SHAPE = {
  entry: z
    .string()
    .min(1)
    .optional()
    .describe(
      "For a zip: the path of one file in it, as its list gives it, to read that file instead of the list. The other fields then read that file.",
    ),
  fromLine: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      "For a text file or a PDF: the line the slice or the search starts at, counting from 1. The first line when left out.",
    ),
  fromCharacter: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      "For a slice: the character of its first line to start at, counting from 1, to read on in a line too long for one answer, as its cut note says. The line's start when left out.",
    ),
  lineCount: z
    .number()
    .int()
    .min(1)
    .max(MAX_LINE_COUNT)
    .optional()
    .describe(
      `For a slice: how many lines it gives, ${DEFAULT_LINE_COUNT} when left out. An answer that would grow too long stops sooner and says where to read on.`,
    ),
  search: z
    .string()
    .min(1)
    .optional()
    .describe(
      "For a text file or a PDF: a phrase to find, matched literally and whatever the case, one line at a time. Answers the lines that hold it instead of a slice.",
    ),
  contextLines: z
    .number()
    .int()
    .min(0)
    .max(MAX_CONTEXT_LINES)
    .optional()
    .describe(
      `For a search: how many lines to show before and after each match, ${DEFAULT_CONTEXT_LINES} when left out.`,
    ),
};

/** How the Agent asked to read a file's lines. */
export interface ReadingAsked {
  readonly fromLine?: number | undefined;
  readonly fromCharacter?: number | undefined;
  readonly lineCount?: number | undefined;
  readonly search?: string | undefined;
  readonly contextLines?: number | undefined;
}

/**
 * A search when a phrase is given, else a slice; a file read with neither is its start. A search
 * reads whole lines, so it takes no fromCharacter (`ReadingRefused`).
 */
export function lineReading({
  fromLine,
  fromCharacter,
  lineCount,
  search,
  contextLines,
}: ReadingAsked): LineReading {
  if (search !== undefined && fromCharacter !== undefined) {
    throw new ReadingRefused(
      "fromCharacter reads on in one line of a slice; leave it out of a search, or leave out search to read the line on.",
    );
  }
  return search === undefined
    ? {
        kind: "slice",
        fromLine: fromLine ?? 1,
        fromCharacter: fromCharacter ?? 1,
        lineCount: lineCount ?? DEFAULT_LINE_COUNT,
      }
    : {
        kind: "search",
        phrase: search,
        fromLine: fromLine ?? 1,
        contextLines: contextLines ?? DEFAULT_CONTEXT_LINES,
      };
}

/** The budget left for a text file's or a PDF's lines after `opening`. */
export function linesBudget(opening: string): number {
  return TOOL_ANSWER_BUDGET - opening.length - LINES_HEADING_ROOM;
}

/** The budget left for the lines of the file at `path` in a zip after `opening`. */
export function zipEntryLinesBudget(opening: string, path: string): number {
  return (
    TOOL_ANSWER_BUDGET - opening.length - path.length - ZIP_ENTRY_HEADING_ROOM - LINES_HEADING_ROOM
  );
}

/** A text file's lines, after the words naming it. */
export function linesWords(opening: string, { lineCount, text }: LinesPart): string {
  return `${opening}, ${lineCountWords(lineCount)}:\n\n${text}`;
}

/** A PDF's text by its lines, or `noText` (after the opening) when it has none, as a scan. */
export function pdfTextWords(
  opening: string,
  { lineCount, text }: LinesPart,
  noText: string,
): string {
  if (lineCount === 0) return `${opening}. ${noText}`;
  return `${opening}, its text in ${lineCountWords(lineCount)}, a marker line before each page:\n\n${text}`;
}

/** A zip's files, one per line by its path and size. */
export function zipEntriesWords(opening: string, { lineCount, text }: LinesPart): string {
  if (lineCount === 0) return `${opening}. This zip holds no file.`;
  return `${opening}, a zip of ${fileCountWords(lineCount)}, each by its path and size; read one with entry:\n\n${text}`;
}

/** The words naming one file of a zip, after the zip's. */
export function zipEntryOpening(opening: string, entry: ZipEntry): string {
  return `${opening}, a zip.\n\nIn it, ${zipEntryLine(entry)}`;
}

/** The words for a PDF with no text, as a scan, and a file read neither as text nor a picture. */
export const NO_PDF_TEXT = "This PDF has no text to read, as a scanned one has none.";
export const UNREADABLE_FILE = "It is neither text, a PDF nor an image, so it can't be read.";

/** "1 file", "1,312 files". */
export function fileCountWords(count: number): string {
  return count === 1 ? "1 file" : `${count.toLocaleString("en-US")} files`;
}

/** A path's last part, as a picture is named. */
export function baseNameOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** The image types a model reads as a picture; any other image is a file it can't read. */
export const MODEL_PICTURE_MEDIA_TYPES: ReadonlySet<string> = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
]);
