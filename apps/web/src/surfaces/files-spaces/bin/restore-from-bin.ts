import type {
  FilesSpace,
  FilesSpaceOnClash,
  FilesSpaceWriteRefusal,
  FilesSpaceWritten,
} from "@the-office/contracts";
import { RefusedAs } from "../../../api/api-client.ts";
import { restoreFromBin } from "../../../api/files.ts";
import {
  onClashOf,
  type FilesSpaceProgress,
} from "../../../shell/files-spaces/files-space-progress-context.ts";
import { nameOfPath, parentNameOf } from "../files-spaces-words.ts";

/** A write's refusal the web answers itself (a name already there, a change since read, full), or none. */
export function writeRefusalOf(error: unknown): FilesSpaceWriteRefusal | undefined {
  if (!(error instanceof RefusedAs)) return undefined;
  const refusal: unknown = error.refusal;
  if (typeof refusal !== "object" || refusal === null || !("kind" in refusal)) return undefined;
  return refusal as FilesSpaceWriteRefusal;
}

/** What one restore asks: the bin item, and what a version's restore sends with it. */
export interface RestoreAsked {
  readonly binItemId: string;
  /** What is restored, as Keep both names a folder; a file when left out. */
  readonly entryKind?: "file" | "folder";
  readonly onClash?: FilesSpaceOnClash;
  readonly changeTag?: string;
}

/**
 * What restoring several came to: each written, whether the user closed a clash's window, and the
 * failure that stopped the rest, if one did.
 */
export interface Restored {
  readonly written: readonly FilesSpaceWritten[];
  readonly cancelled: boolean;
  readonly failed?: unknown;
}

/**
 * Restores each in turn; a name already there asks in "A name already there" (spec
 * screens/files-spaces.md), the answer holding for the rest when the user says so, and closing it
 * stops what is still to go. Any other refusal stops what is still to go, answered with what was
 * restored before it.
 */
export async function restoreEach(
  filesSpace: Pick<FilesSpace, "id" | "name">,
  asked: readonly RestoreAsked[],
  askClash: FilesSpaceProgress["askClash"],
  restore: typeof restoreFromBin = restoreFromBin,
): Promise<Restored> {
  const written: FilesSpaceWritten[] = [];
  let forTheRest: Exclude<FilesSpaceOnClash, "ask"> | undefined;
  for (const [index, item] of asked.entries()) {
    let onClash: FilesSpaceOnClash = item.onClash ?? forTheRest ?? "ask";
    let answered = forTheRest !== undefined;
    for (;;) {
      try {
        written.push(
          await restore(filesSpace.id, item.binItemId, {
            onClash,
            ...(item.changeTag !== undefined && { changeTag: item.changeTag }),
          }),
        );
        break;
      } catch (error) {
        const refusal = writeRefusalOf(error);
        if (refusal?.kind !== "name-already-there" || answered) {
          return { written, cancelled: false, failed: error };
        }
        answered = true;
        const answer = await askClash({
          name: nameOfPath(refusal.path),
          ...(item.entryKind !== undefined && { entryKind: item.entryKind }),
          folderName: parentNameOf(refusal.path, filesSpace.name),
          write: "restore",
          moreCount: asked.length - index - 1,
        });
        if (answer === null) return { written, cancelled: true };
        onClash = onClashOf(answer.choice);
        if (answer.forTheRest) forTheRest = onClash;
      }
    }
  }
  return { written, cancelled: false };
}
