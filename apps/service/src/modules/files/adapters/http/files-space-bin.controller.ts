import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseFilters,
} from "@nestjs/common";
import {
  filesSpaceBinDeletionsSchema,
  filesSpaceBinLinkedCountsQuerySchema,
  filesSpaceBinQuerySchema,
  filesSpaceEntryIdSchema,
  filesSpaceIdSchema,
  filesSpaceLinkedCountsQuerySchema,
  type FilesSpaceBinDeletions,
  type FilesSpaceBinLinkedCounts,
  type FilesSpaceBinLinkedCountsQuery,
  type FilesSpaceBinPage,
  type FilesSpaceBinQuery,
  type FilesSpaceEntryId,
  type FilesSpaceEntryPage,
  type FilesSpaceId,
  type FilesSpaceLinkedCounts,
  type FilesSpaceLinkedCountsQuery,
  type FilesSpaceLinkedFrom,
} from "@the-office/contracts";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { SignedIn } from "../../../../platform/http/signed-in-requests.js";
import { FilesSpaceBin } from "../../application/files-space-bin.js";
import { FilesSpaceLinkedCounts as FilesSpaceLinkedCountsService } from "../../application/files-space-linked-counts.js";
import { FilesSpaceLinkedFrom as FilesSpaceLinkedFromRegistry } from "../../application/files-space-linked-from.js";
import { toBinPageResponse, toVersionResponse } from "./files-space-bin-responses.js";
import { FilesSpaceRefusalsFilter } from "./files-space-refusals.filter.js";
import { toEntryResponse } from "./files-space-responses.js";
import { byTheUser } from "./files-spaces.controller.js";

/**
 * The bin (spec §2.17, "The bin", "Versions"): reading it and a file's page with its versions, and
 * emptying it and deleting from it for good, the users' alone (the write-route register). Delete
 * into it and restore from it are Office actions (`FilesSpaceOfficeActionsController`).
 */
@Controller("files-spaces/:id")
@UseFilters(FilesSpaceRefusalsFilter)
export class FilesSpaceBinController {
  constructor(
    private readonly bin: FilesSpaceBin,
    private readonly links: FilesSpaceLinkedFromRegistry,
    private readonly linkedCounts: FilesSpaceLinkedCountsService,
  ) {}

  /** Newest deleted first, narrowed to a folder or a file, and to the names holding `name`. */
  @Get("bin")
  async page(
    @Param(new ContractPipe(filesSpaceIdSchema)) { id }: FilesSpaceId,
    @Query(new ContractPipe(filesSpaceBinQuerySchema))
    { folderId, entryId, name, after }: FilesSpaceBinQuery,
  ): Promise<FilesSpaceBinPage> {
    return toBinPageResponse(
      await this.bin.page(
        id,
        {
          ...(folderId !== undefined && { folderId }),
          ...(entryId !== undefined && { entryId }),
          ...(name !== undefined && { name }),
        },
        after,
      ),
    );
  }

  /**
   * The places that link what these bin items keep, the whole bin's without any, for Delete for
   * good and Empty the bin. Declared before any `bin/:binItemId` route.
   */
  @Get("bin/linked-counts")
  async binLinkedCounts(
    @Param(new ContractPipe(filesSpaceIdSchema)) { id }: FilesSpaceId,
    @Query(new ContractPipe(filesSpaceBinLinkedCountsQuerySchema))
    { binItems }: FilesSpaceBinLinkedCountsQuery,
  ): Promise<FilesSpaceBinLinkedCounts> {
    return { total: await this.linkedCounts.ofBinItems(id, binItems) };
  }

  /** Emptying the bin, the users' alone (spec §2.17, "Who may do what"). */
  @Delete("bin")
  @HttpCode(HttpStatus.NO_CONTENT)
  async empty(
    @Param(new ContractPipe(filesSpaceIdSchema)) { id }: FilesSpaceId,
    @SignedIn() signedIn: SignedIn,
  ): Promise<void> {
    await this.bin.empty(id, byTheUser(signedIn));
  }

  /** Deleting chosen items from the bin for good, the users' alone. */
  @Post("bin/deletions")
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteForGood(
    @Param(new ContractPipe(filesSpaceIdSchema)) { id }: FilesSpaceId,
    @Body(new ContractPipe(filesSpaceBinDeletionsSchema)) { binItemIds }: FilesSpaceBinDeletions,
    @SignedIn() signedIn: SignedIn,
  ): Promise<void> {
    await this.bin.deleteForGood(id, binItemIds, byTheUser(signedIn));
  }

  /**
   * How many places link each of these entries, in the order asked, and how many link any of them,
   * or anything below them with `below`; an entry the Files space doesn't hold is a 404, as its
   * page is.
   */
  @Get("linked-counts")
  async entryLinkedCounts(
    @Param(new ContractPipe(filesSpaceIdSchema)) { id }: FilesSpaceId,
    @Query(new ContractPipe(filesSpaceLinkedCountsQuerySchema))
    { entries, below }: FilesSpaceLinkedCountsQuery,
  ): Promise<FilesSpaceLinkedCounts> {
    const { entries: counted, total } = await this.linkedCounts.ofEntries(id, entries, {
      below: below === true,
    });
    return { entries: counted.map((entry) => ({ ...entry })), total };
  }

  /** A file's or folder's page, with a file's versions newest first. */
  @Get("entries/:entryId")
  async entry(
    @Param(new ContractPipe(filesSpaceEntryIdSchema)) { id, entryId }: FilesSpaceEntryId,
  ): Promise<FilesSpaceEntryPage> {
    const { entry, ancestors, versions } = await this.bin.entryPage(id, entryId);
    return {
      entry: toEntryResponse(entry),
      ancestors: ancestors.map(toEntryResponse),
      versions: versions.map(toVersionResponse),
    };
  }

  /** The places that link a file or folder, as Work and the other modules that link it answer. */
  @Get("entries/:entryId/linked-from")
  async linkedFrom(
    @Param(new ContractPipe(filesSpaceEntryIdSchema)) { id, entryId }: FilesSpaceEntryId,
  ): Promise<FilesSpaceLinkedFrom> {
    // Refuses as the entry's page does: a Files space or an entry that isn't there is a 404.
    await this.bin.entryPage(id, entryId);
    const { places, total } = await this.links.linkedFrom(id, entryId);
    return { places: places.map((place) => ({ ...place, at: place.at.toISOString() })), total };
  }
}
