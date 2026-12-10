import { BadRequestException, Controller, Get, Param, Query, UseFilters } from "@nestjs/common";
import {
  filesSpaceIdSchema,
  filesSpaceNarrowingQuerySchema,
  filesSpaceStorageKindSchema,
  FILES_SPACE_HISTORY_PAGE_SIZE,
  type FilesSpaceHistoryEntry,
  type FilesSpaceHistoryPage,
  type FilesSpaceId,
  type FilesSpaceNarrowingQuery,
} from "@the-office/contracts";
import { z } from "zod";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { FilesSpaceHistory, type HistoryOf } from "../../application/files-space-history.js";
import { authorWords } from "../../domain/author-words.js";
import type { HistoryEntry } from "../../domain/history-entry.js";
import { FilesSpaceRefusalsFilter } from "./files-space-refusals.filter.js";
import { askedByResponse } from "./files-space-responses.js";

/** A Files space's History (spec §2.17, "A Files space's History"), read by the web alone. */
@Controller("files-spaces/:id/history")
@UseFilters(FilesSpaceRefusalsFilter)
export class FilesSpaceHistoryController {
  constructor(private readonly history: FilesSpaceHistory) {}

  /** Newest first; `folderId` narrows it to a folder and all below it, `entryId` to one file. */
  @Get()
  async page(
    @Param(new ContractPipe(filesSpaceIdSchema)) { id }: FilesSpaceId,
    @Query(new ContractPipe(filesSpaceNarrowingQuerySchema))
    { folderId, entryId, after }: FilesSpaceNarrowingQuery,
  ): Promise<FilesSpaceHistoryPage> {
    const of: HistoryOf =
      folderId !== undefined
        ? { kind: "folder", folderId }
        : entryId !== undefined
          ? { kind: "entry", entryId }
          : { kind: "all" };
    const page = await this.history.page(id, of, cursorOf(after), FILES_SPACE_HISTORY_PAGE_SIZE);
    return {
      rows: page.entries.map(toHistoryEntryResponse),
      next: page.next === undefined ? null : String(page.next),
      total: page.total,
    };
  }
}

function cursorOf(after: string | undefined): number | undefined {
  if (after === undefined) return undefined;
  if (!/^[1-9]\d{0,15}$/.test(after)) {
    throw new BadRequestException("after is the next of the page before.");
  }
  return Number(after);
}

function toHistoryEntryResponse(entry: HistoryEntry): FilesSpaceHistoryEntry {
  return {
    id: entry.id,
    change: entry.change,
    entryId: entry.entryId,
    path: entry.path,
    toPath: entry.toPath,
    ...placesOf(entry.detail),
    by: authorWords(entry.madeBy.author),
    askedBy: entry.madeBy.askedBy && askedByResponse(entry.madeBy.askedBy),
    at: entry.at.toISOString(),
  };
}

const uuid = z.uuid();

type PlacesNamed = Pick<
  FilesSpaceHistoryEntry,
  "folderId" | "toFolderId" | "toFilesSpaceId" | "toStorageKind"
>;

/**
 * The places a change names, read from its `detail`, which grew them over time: each is null when
 * a change kept before it was recorded holds none, or holds something else under its key.
 */
function placesOf(detail: HistoryEntry["detail"]): PlacesNamed {
  const idAt = (key: string): string | null => {
    const read = uuid.safeParse(detail?.[key]);
    return read.success ? read.data : null;
  };
  const storageKind = filesSpaceStorageKindSchema.safeParse(detail?.toStorageKind);
  return {
    folderId: idAt("folderId"),
    toFolderId: idAt("toFolderId"),
    toFilesSpaceId: idAt("toFilesSpaceId"),
    toStorageKind: storageKind.success ? storageKind.data : null,
  };
}
