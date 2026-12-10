import { Injectable } from "@nestjs/common";
import type {
  FilesSpaceEntriesFoundSource,
  FilesSpaceEntryFound,
} from "../ports/files-space-entries-found.js";

/**
 * Work's `FilesSpaceEntriesFound` (the module template's registry): Files registers its search by
 * name as The Office starts, through `src/files-space-work-registration.ts`, since Files reads
 * Work's Tasks through ports bound to Work and so Work can't ask it directly. Until then it finds
 * nothing.
 */
@Injectable()
export class FilesSpaceEntriesFound {
  private registered: FilesSpaceEntriesFoundSource | undefined;

  register(source: FilesSpaceEntriesFoundSource): void {
    this.registered = source;
  }

  async byName(query: string): Promise<readonly FilesSpaceEntryFound[]> {
    return this.registered === undefined ? [] : this.registered.byName(query);
  }
}
