import { Injectable } from "@nestjs/common";
import type { BinItem } from "../domain/bin-item.js";
import { FilesSpaceBinRepository } from "../ports/files-space-bin-repository.js";
import { FilesSpaceIndexRepository } from "../ports/files-space-index-repository.js";
import {
  FilesSpaceLinkedFrom,
  type EntryToCount,
  type LinkedCounts,
} from "./files-space-linked-from.js";
import { FilesSpaceWrites } from "./files-space-writes.js";

/**
 * How many places link what a user is about to act on (spec §2.17, "What a link shows"): the rows
 * a listing marks, what a Delete sends to the bin, and what Delete for good or Empty the bin
 * deletes. The places come from the registry's fillers, each counted once.
 */
@Injectable()
export class FilesSpaceLinkedCounts {
  constructor(
    private readonly writes: FilesSpaceWrites,
    private readonly index: FilesSpaceIndexRepository,
    private readonly bin: FilesSpaceBinRepository,
    private readonly links: FilesSpaceLinkedFrom,
  ) {}

  /**
   * Each entry's own places, in the order asked, and the places that link any of them, or with
   * `below` what is below a folder among them now too. An id the Files space's index doesn't hold
   * is refused, as its page refuses it.
   */
  async ofEntries(
    filesSpaceId: string,
    entryIds: readonly string[],
    { below }: { readonly below: boolean },
  ): Promise<LinkedCounts> {
    const filesSpace = await this.writes.filesSpaceOf(filesSpaceId);
    const entries: EntryToCount[] = await Promise.all(
      [...new Set(entryIds)].map(async (entryId) => {
        const entry = await this.writes.entryOf(filesSpace, entryId);
        return {
          entryId: entry.id,
          below:
            below && entry.kind === "folder"
              ? await this.index.idsBelow(filesSpace.id, entry.id)
              : [],
        };
      }),
    );
    return this.links.linkedCounts(filesSpace.id, entries);
  }

  /**
   * The places that link what these bin items keep, a deleted folder's entries below it too, each
   * counted once; the whole bin's without ids. An item not in the bin now is refused.
   */
  async ofBinItems(
    filesSpaceId: string,
    binItemIds: readonly string[] | undefined,
  ): Promise<number> {
    const filesSpace = await this.writes.filesSpaceOf(filesSpaceId);
    const items: BinItem[] = [];
    if (binItemIds === undefined) items.push(...(await this.bin.inBin(filesSpace.id)));
    else {
      for (const id of new Set(binItemIds)) items.push(await this.writes.binItemOf(filesSpace, id));
    }
    const { total } = await this.links.linkedCounts(
      filesSpace.id,
      items.map(({ entryId, entriesBelow }) => ({
        entryId,
        below: entriesBelow.map(({ id }) => id),
      })),
    );
    return total;
  }
}
