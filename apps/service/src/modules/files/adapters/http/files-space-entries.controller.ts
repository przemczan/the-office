import { Controller, Get, Query, UseFilters } from "@nestjs/common";
import {
  filesSpaceSearchQuerySchema,
  type FilesSpaceSearchQuery,
  type FilesSpaceSearchResults,
} from "@the-office/contracts";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { FilesSpaceSearch } from "../../application/files-space-search.js";
import { FilesSpaceRefusalsFilter } from "./files-space-refusals.filter.js";
import { toEntryResponse } from "./files-space-responses.js";

/**
 * Search by name (spec §2.17, "Search"), apart from `/files-spaces/:id` so `search` is never read
 * as a Files space's id. It reads the index alone.
 */
@Controller("files-space-entries")
@UseFilters(FilesSpaceRefusalsFilter)
export class FilesSpaceEntriesController {
  constructor(private readonly search: FilesSpaceSearch) {}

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
}
