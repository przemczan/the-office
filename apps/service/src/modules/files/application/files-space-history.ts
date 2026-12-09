import { Injectable } from "@nestjs/common";
import type { HistoryEntry } from "../domain/history-entry.js";
import { FilesSpaceNotFound } from "../domain/files-space-refused.js";
import {
  FilesSpaceHistoryRepository,
  type HistoryNarrowing,
} from "../ports/files-space-history-repository.js";
import { FilesSpaceIndexRepository } from "../ports/files-space-index-repository.js";
import { FilesSpaceRepository } from "../ports/files-space-repository.js";

/** What a History page is narrowed to: a folder and all below it, or one file, by its id. */
export type HistoryOf =
  | { readonly kind: "all" }
  | { readonly kind: "folder"; readonly folderId: string }
  | { readonly kind: "entry"; readonly entryId: string };

export interface HistoryPage {
  readonly entries: readonly HistoryEntry[];
  /** The id of the page's last entry when more follow it. */
  readonly next: number | undefined;
  readonly total: number;
}

/**
 * A Files space's History (spec §2.17, "A Files space's History"), newest first, narrowed to a
 * folder and all below it or to one file, which keeps its History through a move or a rename as it
 * keeps its id.
 */
@Injectable()
export class FilesSpaceHistory {
  constructor(
    private readonly repository: FilesSpaceRepository,
    private readonly index: FilesSpaceIndexRepository,
    private readonly history: FilesSpaceHistoryRepository,
  ) {}

  async page(
    filesSpaceId: string,
    of: HistoryOf,
    after: number | undefined,
    limit: number,
  ): Promise<HistoryPage> {
    const filesSpace = await this.repository.get(filesSpaceId);
    if (filesSpace === undefined) throw FilesSpaceNotFound.filesSpace(filesSpaceId);
    const narrowing = await this.narrowing(filesSpace.id, filesSpace.name, of);
    const [entries, total] = await Promise.all([
      this.history.page(filesSpace.id, narrowing, after, limit + 1),
      this.history.count(filesSpace.id, narrowing),
    ]);
    const shown = entries.slice(0, limit);
    return {
      entries: shown,
      next: entries.length > limit ? shown.at(-1)?.id : undefined,
      total,
    };
  }

  /**
   * A folder's narrowing holds its path now and the ids of everything below it now; the root's is
   * the whole History. A file or folder no longer in the index still answers its own History by id.
   */
  private async narrowing(
    filesSpaceId: string,
    filesSpaceName: string,
    of: HistoryOf,
  ): Promise<HistoryNarrowing> {
    if (of.kind === "all") return { kind: "all" };
    if (of.kind === "entry") return { kind: "entry", entryId: of.entryId };
    const folder = await this.index.entry(filesSpaceId, of.folderId);
    if (folder === undefined) throw FilesSpaceNotFound.entry(filesSpaceName, of.folderId);
    if (folder.kind !== "folder") return { kind: "entry", entryId: folder.id };
    if (folder.path === "") return { kind: "all" };
    const entryIds = [folder.id];
    const folders = [folder.id];
    for (let next = folders.shift(); next !== undefined; next = folders.shift()) {
      for (const child of await this.index.children(filesSpaceId, next)) {
        entryIds.push(child.id);
        if (child.kind === "folder") folders.push(child.id);
      }
    }
    return { kind: "below", path: folder.path, entryIds };
  }
}
