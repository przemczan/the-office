import { Injectable } from "@nestjs/common";
import { FilesSpaceNotFound } from "../domain/files-space-refused.js";
import { NAME_SEARCH_RESULT_LIMIT, nameSearchWords } from "../domain/name-search-words.js";
import {
  FilesSpaceIndexRepository,
  type IndexedEntry,
} from "../ports/files-space-index-repository.js";
import { FilesSpaceRepository } from "../ports/files-space-repository.js";

/** A file or folder search found, with its Files space's name. */
export interface FilesSpaceSearchHit {
  readonly filesSpaceName: string;
  readonly entry: IndexedEntry;
}

/**
 * Search by name (spec §2.17, "Search"): every word of the query as the start of a word of the
 * name, in one Files space or all of them. It reads the index alone, never the storage, so it makes
 * no call a provider bills and answers while a Files space is Unreachable.
 */
@Injectable()
export class FilesSpaceSearch {
  constructor(
    private readonly index: FilesSpaceIndexRepository,
    private readonly repository: FilesSpaceRepository,
  ) {}

  /** Best match first, `NAME_SEARCH_RESULT_LIMIT` at most; none for a query with no word. */
  async search(query: string, filesSpaceId?: string): Promise<FilesSpaceSearchHit[]> {
    if (filesSpaceId !== undefined && (await this.repository.get(filesSpaceId)) === undefined) {
      throw FilesSpaceNotFound.filesSpace(filesSpaceId);
    }
    const words = nameSearchWords(query);
    if (words.length === 0) return [];
    const [entries, filesSpaces] = await Promise.all([
      this.index.search(words, filesSpaceId, NAME_SEARCH_RESULT_LIMIT),
      this.repository.list(),
    ]);
    const names = new Map(filesSpaces.map(({ id, name }) => [id, name]));
    return entries.flatMap((entry) => {
      const filesSpaceName = names.get(entry.filesSpaceId);
      return filesSpaceName === undefined ? [] : [{ filesSpaceName, entry }];
    });
  }
}
