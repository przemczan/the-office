import { Controller, Get, Param, Query, UseFilters } from "@nestjs/common";
import {
  anyFilesSpaceEntryIdSchema,
  filesSpaceSearchQuerySchema,
  type AnyFilesSpaceEntryId,
  type FilesSpaceEntryWhereabouts,
  type FilesSpaceSearchQuery,
  type FilesSpaceSearchResults,
} from "@the-office/contracts";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { FilesSpaceSearch } from "../../application/files-space-search.js";
import { FilesSpaceWhereabouts } from "../../application/files-space-whereabouts.js";
import { FilesSpaceRefusalsFilter } from "./files-space-refusals.filter.js";
import { toEntryResponse } from "./files-space-responses.js";

/**
 * Files and folders in any Files space, apart from `/files-spaces/:id`: search by name (spec §2.17,
 * "Search"), which reads the index alone, and where an entry is now, by its id alone.
 */
@Controller("files-space-entries")
@UseFilters(FilesSpaceRefusalsFilter)
export class FilesSpaceEntriesController {
  constructor(
    private readonly search: FilesSpaceSearch,
    private readonly whereabouts: FilesSpaceWhereabouts,
  ) {}

  @Get("search")
  async find(
    @Query(new ContractPipe(filesSpaceSearchQuerySchema))
    { q, filesSpaceId }: FilesSpaceSearchQuery,
  ): Promise<FilesSpaceSearchResults> {
    return (await this.search.search(q, filesSpaceId)).map(({ filesSpaceName, entry }) => ({
      filesSpaceName,
      entry: toEntryResponse(entry),
    }));
  }

  /**
   * Where a file or folder is now: in a Files space, in a bin, or gone. Declared after `search`,
   * so `search` is never read as an entry's id.
   */
  @Get(":entryId")
  async where(
    @Param(new ContractPipe(anyFilesSpaceEntryIdSchema)) { entryId }: AnyFilesSpaceEntryId,
  ): Promise<FilesSpaceEntryWhereabouts> {
    const found = await this.whereabouts.of(entryId);
    switch (found.state) {
      case "there":
        return {
          state: "there",
          filesSpaceId: found.entry.filesSpaceId,
          entry: toEntryResponse(found.entry),
        };
      case "in-bin":
        return {
          state: "in-bin",
          filesSpaceId: found.item.filesSpaceId,
          binItemId: found.item.id,
          kind: found.kind,
          name: found.name,
          wasAt: found.wasAt,
          deleteForGoodAt: found.item.deleteForGoodAt.toISOString(),
        };
      case "gone":
        return { state: "gone" };
    }
  }
}
