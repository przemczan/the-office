import { Injectable } from "@nestjs/common";
import type { FilesSpaceAddress, FilesSpaceLinkState } from "../domain/files-space-links.js";
import type {
  FilesSpaceEntrySource,
  FilesSpaceFileCopy,
  FolderReading,
} from "../ports/files-space-entries.js";

/**
 * Work's `FilesSpaceEntries` (the module template's registry): Files registers its source as The
 * Office starts, through `src/files-space-work-registration.ts`, since Files reads Work's Tasks
 * through ports bound to Work and so Work can't ask it directly.
 */
@Injectable()
export class FilesSpaceEntries {
  private registered: FilesSpaceEntrySource | undefined;

  register(source: FilesSpaceEntrySource): void {
    this.registered = source;
  }

  async statesOf(addresses: readonly FilesSpaceAddress[]): Promise<readonly FilesSpaceLinkState[]> {
    if (addresses.length === 0) return [];
    return this.source().statesOf(addresses);
  }

  async copyOf(address: FilesSpaceAddress): Promise<FilesSpaceFileCopy> {
    return this.source().copyOf(address);
  }

  async readFolder(
    sessionId: string,
    address: FilesSpaceAddress,
    limit: number,
  ): Promise<FolderReading> {
    return this.source().readFolder(sessionId, address, limit);
  }

  private source(): FilesSpaceEntrySource {
    if (this.registered === undefined) throw new Error("No Files space source is registered.");
    return this.registered;
  }
}
