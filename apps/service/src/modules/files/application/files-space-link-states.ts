import { Injectable } from "@nestjs/common";
import type { FilesSpace } from "../domain/files-space.js";
import type { FilesSpaceAddress, LinkState } from "../domain/files-space-link-state.js";
import { FilesSpaceBinRepository } from "../ports/files-space-bin-repository.js";
import {
  FilesSpaceIndexRepository,
  type IndexedEntry,
} from "../ports/files-space-index-repository.js";
import { FilesSpaceRepository } from "../ports/files-space-repository.js";
import { FilesSpaceWhereabouts, heldIn } from "./files-space-whereabouts.js";

/**
 * What each link shows now (spec §2.17, "What a link shows", "A link follows its file"), resolved
 * live by the entry's id: a move keeps it, across Files spaces too. The Files spaces and the index
 * are read once for the whole list; only an entry the index doesn't hold is looked for in the
 * bins, one by one. A Files space Unreachable shows its error rather than what its index holds.
 */
@Injectable()
export class FilesSpaceLinkStates {
  constructor(
    private readonly repository: FilesSpaceRepository,
    private readonly index: FilesSpaceIndexRepository,
    private readonly bin: FilesSpaceBinRepository,
    private readonly whereabouts: FilesSpaceWhereabouts,
  ) {}

  /** Each address's state, in the order asked. */
  async of(addresses: readonly FilesSpaceAddress[]): Promise<LinkState[]> {
    if (addresses.length === 0) return [];
    const [filesSpaces, entries] = await Promise.all([
      this.repository.list(),
      this.index.entriesAnywhere(addresses.map(({ entryId }) => entryId)),
    ]);
    const spaces = new Map(filesSpaces.map((filesSpace) => [filesSpace.id, filesSpace]));
    const held = new Map(entries.map((entry) => [entry.id, entry]));
    return Promise.all(
      addresses.map((address) => this.stateOf(address, spaces, held.get(address.entryId))),
    );
  }

  private async stateOf(
    { filesSpaceId, entryId }: FilesSpaceAddress,
    spaces: ReadonlyMap<string, FilesSpace>,
    entry: IndexedEntry | undefined,
  ): Promise<LinkState> {
    if (entry !== undefined) {
      const filesSpace = spaces.get(entry.filesSpaceId);
      if (filesSpace !== undefined) {
        return (
          unreachableOf(filesSpace) ?? { state: "there", filesSpaceName: filesSpace.name, entry }
        );
      }
    }
    const found = await this.whereabouts.inBin(entryId);
    if (found.state === "in-bin") {
      const filesSpace = spaces.get(found.item.filesSpaceId);
      if (filesSpace !== undefined) {
        return (
          unreachableOf(filesSpace) ?? {
            state: "in-bin",
            filesSpaceName: filesSpace.name,
            kind: found.kind,
            name: found.name,
            wasAt: found.wasAt,
            deleteForGoodAt: found.item.deleteForGoodAt,
          }
        );
      }
    }
    const deleted = await this.bin.newestDeletedForGood(entryId);
    if (deleted !== undefined) {
      return { state: "deleted", name: heldIn(deleted, entryId)?.name ?? null };
    }
    const filesSpace = spaces.get(filesSpaceId);
    if (filesSpace === undefined) return { state: "files-space-removed" };
    return unreachableOf(filesSpace) ?? { state: "gone", name: null };
  }
}

function unreachableOf(filesSpace: FilesSpace): LinkState | undefined {
  return filesSpace.unreachable === null
    ? undefined
    : {
        state: "unreachable",
        filesSpaceName: filesSpace.name,
        unreachable: filesSpace.unreachable,
      };
}
