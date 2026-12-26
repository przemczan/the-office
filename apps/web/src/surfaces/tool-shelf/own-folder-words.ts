import type { ShelfToolFilesTrouble, ShelfToolFolder } from "@the-office/contracts";
import { sizeWords } from "../../shell/files-spaces/files-space-words.ts";
import { momentWords } from "../../shell/time.ts";

/**
 * "84 files, 87 MB, and 9 MB more in the bin. There is no limit on it."; while its storage is
 * Unreachable as it was when that last answered.
 */
export function folderSizeWords(
  { files, bytes, binBytes, asOf }: ShelfToolFolder,
  unreachable: boolean,
): string {
  const kept = `${files === 1 ? "1 file" : `${files} files`}, ${sizeWords(bytes)}`;
  if (unreachable) return `${kept}${asOf === null ? "" : `, at ${momentWords(asOf)}`}.`;
  return `${kept}${binBytes === 0 ? "" : `, and ${sizeWords(binBytes)} more in the bin`}. There is no limit on it.`;
}

/** What keeps the tool from its files, as an alert's or a sentence's words. */
export function filesTroubleTitle(trouble: ShelfToolFilesTrouble): string {
  switch (trouble.kind) {
    case "not-set":
      return "No folder is chosen for tools yet";
    case "unreachable":
      return `${trouble.filesSpaceName} can't be reached`;
    case "gone":
      return "Its folder is gone";
    case "being-moved":
      return "Its folder is being moved";
    case "being-copied":
      return `${trouble.filesSpaceName} is being copied`;
    case "full":
      return `${trouble.filesSpaceName} is full`;
  }
}
