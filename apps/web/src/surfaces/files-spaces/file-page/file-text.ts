import { queryOptions } from "@tanstack/react-query";
import type { FilesSpaceEntry } from "@the-office/contracts";
import { ApiError } from "../../../api/api-client.ts";
import { binItemContentUrl, fileContentUrl, filesSpaceQueries } from "../../../api/files.ts";
import { fileNotReadWords } from "../files-spaces-words.ts";

/** The Preview's read: enough for its first lines. */
export const PREVIEW_READ_BYTES = 64 * 1024;

/**
 * A file as it is read: the file itself, or one of its versions by the bin item that keeps it, with
 * that version's size.
 */
export interface ReadFile extends Pick<
  FilesSpaceEntry,
  "filesSpaceId" | "id" | "changeTag" | "size"
> {
  readonly binItemId?: string;
}

/** Where a file or one of its versions is read. */
export function contentUrlOf(file: ReadFile): string {
  return file.binItemId === undefined
    ? fileContentUrl(file.filesSpaceId, file.id)
    : binItemContentUrl(file.filesSpaceId, file.binItemId);
}

/**
 * A text file's first `bytes`, read by range from its content (spec §2.17, "Preview"). Kept under
 * its entry's key, so a change to the file reads it again, and under its change tag, so a newer
 * file never shows an older text; a version under its bin item, which never changes.
 */
export function fileTextQuery(file: ReadFile, bytes: number) {
  return queryOptions({
    queryKey: [
      ...filesSpaceQueries.entry(file.filesSpaceId, file.id).queryKey,
      "text",
      bytes,
      file.binItemId === undefined ? file.changeTag : `version:${file.binItemId}`,
    ],
    queryFn: async ({ signal }) => {
      // An empty file has no byte 0 for the range to start at: the service answers it 416.
      if (file.size === 0) return "";
      const response = await fetch(contentUrlOf(file), {
        headers: { Range: `bytes=0-${bytes - 1}` },
        signal,
      });
      if (!response.ok) throw new ApiError(response.status, await failureOf(response));
      return response.text();
    },
  });
}

/** The first lines of a text, at most `count`. */
export function firstLinesOf(text: string, count: number): string {
  return text
    .replace(/\r?\n$/, "")
    .split(/\r?\n/)
    .slice(0, count)
    .join("\n");
}

async function failureOf(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null && "message" in body) {
      return String(body.message);
    }
  } catch {
    // Not JSON: the status says it.
  }
  return response.statusText || fileNotReadWords(response.status);
}
