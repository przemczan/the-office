import { BadRequestException, Controller, Get, Param, Query, UseFilters } from "@nestjs/common";
import {
  filesSpaceIdSchema,
  filesSpaceNarrowingQuerySchema,
  PAGE_SIZE,
  type FilesSpaceHistoryEntry,
  type FilesSpaceHistoryPage,
  type FilesSpaceId,
  type FilesSpaceNarrowingQuery,
} from "@the-office/contracts";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { FilesSpaceHistory, type HistoryOf } from "../../application/files-space-history.js";
import { authorWords } from "../../domain/author-words.js";
import type { AskedBy } from "../../domain/files-space-records.js";
import type { HistoryEntry } from "../../domain/history-entry.js";
import { FilesSpaceRefusalsFilter } from "./files-space-refusals.filter.js";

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
    const page = await this.history.page(id, of, cursorOf(after), PAGE_SIZE);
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
    by: authorWords(entry.madeBy.author),
    askedBy: entry.madeBy.askedBy && askedByResponse(entry.madeBy.askedBy),
    at: entry.at.toISOString(),
  };
}

/**
 * The work an Agent's change was made for. Files reaches no Task's, Initiative's or chat's title,
 * so the title is the kind of work until the composition root binds one; the web links it by id.
 */
function askedByResponse(askedBy: AskedBy): NonNullable<FilesSpaceHistoryEntry["askedBy"]> {
  const kindWords = { task: "Task", initiative: "Initiative", chat: "chat" } as const;
  return { kind: askedBy.kind, id: askedBy.id, title: kindWords[askedBy.kind] };
}
