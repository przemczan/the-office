import { Injectable } from "@nestjs/common";
import type { BinItem } from "../domain/bin-item.js";
import type { EntryKind } from "../domain/files-space-records.js";
import { FilesSpaceBinRepository } from "../ports/files-space-bin-repository.js";
import {
  FilesSpaceIndexRepository,
  type IndexedEntry,
} from "../ports/files-space-index-repository.js";
import { childPath } from "./files-space-writes.js";

/**
 * Where a file or folder is now, by its id alone: in a Files space's index, in a bin (its own item,
 * or a deleted folder's that held it, with the path it was at), or gone.
 */
export type Whereabouts =
  | { readonly state: "there"; readonly entry: IndexedEntry }
  | {
      readonly state: "in-bin";
      readonly item: BinItem;
      readonly kind: EntryKind;
      readonly name: string;
      readonly wasAt: string;
    }
  | { readonly state: "gone" };

/**
 * Finds a file or folder a link names (spec §2.17, "A link follows its file", "What a link shows"):
 * a move keeps its id, across Files spaces too, so every Files space's index is read first, then
 * every bin.
 */
@Injectable()
export class FilesSpaceWhereabouts {
  constructor(
    private readonly index: FilesSpaceIndexRepository,
    private readonly bin: FilesSpaceBinRepository,
  ) {}

  async of(entryId: string): Promise<Whereabouts> {
    const entry = await this.index.entryAnywhere(entryId);
    if (entry !== undefined) return { state: "there", entry };
    return this.inBin(entryId);
  }

  /** Where a file or folder the index doesn't hold is: in a bin, or gone. */
  async inBin(entryId: string): Promise<Exclude<Whereabouts, { readonly state: "there" }>> {
    const item = await this.bin.newestHolding(entryId);
    const held = item === undefined ? undefined : heldIn(item, entryId);
    if (item === undefined || held === undefined) return { state: "gone" };
    return { state: "in-bin", item, ...held };
  }
}

/** What a bin item holds of an entry: the item's own, or one of a deleted folder's below it. */
export function heldIn(
  item: BinItem,
  entryId: string,
): { readonly kind: EntryKind; readonly name: string; readonly wasAt: string } | undefined {
  if (item.entryId === entryId) return { kind: item.kind, name: item.name, wasAt: item.wasAt };
  const below = item.entriesBelow.find(({ id }) => id === entryId);
  if (below === undefined) return undefined;
  return {
    kind: below.kind,
    name: below.path.slice(below.path.lastIndexOf("/") + 1),
    wasAt: childPath(item.wasAt, below.path),
  };
}
