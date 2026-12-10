import type { CopyEnd, CopyToStart, FilesSpaceCopyRecord } from "../domain/files-space-copy.js";
import type { HistoryEntryToKeep } from "../domain/history-entry.js";
import type { StorageCredentials } from "../domain/storage-credential.js";
import type { FilesSpaceHistoryRepositoryForTests } from "./files-space-bin-and-history.fixtures.js";
import { FilesSpaceCopyRepository, type ChangeTagCopied } from "./files-space-copy-repository.js";
import type {
  FilesSpaceIndexRepositoryForTests,
  FilesSpaceRepositoryForTests,
} from "./files-ports.fixtures.js";

/** The copies in memory, switching on the in-memory Files spaces, index and History. */
export class FilesSpaceCopyRepositoryForTests extends FilesSpaceCopyRepository {
  readonly copies = new Map<string, FilesSpaceCopyRecord>();

  constructor(
    private readonly repository: FilesSpaceRepositoryForTests,
    private readonly index: FilesSpaceIndexRepositoryForTests,
    private readonly history: FilesSpaceHistoryRepositoryForTests,
  ) {
    super();
  }

  async start(copy: CopyToStart, credentials: StorageCredentials): Promise<void> {
    if (
      [...this.copies.values()].some(
        (held) => held.filesSpaceId === copy.filesSpaceId && held.endedAt === null,
      )
    ) {
      throw new Error("files_space_copies_one_running");
    }
    this.copies.set(copy.id, {
      ...copy,
      state: "copying",
      files: { done: 0, total: 0 },
      bytes: { done: 0, total: 0 },
      error: null,
      endedAt: null,
    });
    this.repository.storedCredentials.delete(`${copy.filesSpaceId}/new`);
    await this.repository.storeCredentials(copy.filesSpaceId, "new", credentials);
  }

  progressed(
    id: string,
    files: { readonly done: number; readonly total: number },
    bytes: { readonly done: number; readonly total: number },
  ): Promise<void> {
    const copy = this.copies.get(id);
    if (copy !== undefined) this.copies.set(id, { ...copy, files, bytes });
    return Promise.resolve();
  }

  newest(filesSpaceIds: readonly string[]): Promise<ReadonlyMap<string, FilesSpaceCopyRecord>> {
    const newest = new Map<string, FilesSpaceCopyRecord>();
    for (const copy of this.copies.values()) {
      if (!filesSpaceIds.includes(copy.filesSpaceId)) continue;
      const held = newest.get(copy.filesSpaceId);
      if (held === undefined || held.startedAt <= copy.startedAt)
        newest.set(copy.filesSpaceId, copy);
    }
    return Promise.resolve(newest);
  }

  running(): Promise<readonly FilesSpaceCopyRecord[]> {
    return Promise.resolve([...this.copies.values()].filter(({ endedAt }) => endedAt === null));
  }

  end(id: string, end: CopyEnd): Promise<void> {
    const copy = this.copies.get(id);
    if (copy === undefined || copy.endedAt !== null) return Promise.resolve();
    this.copies.set(id, { ...copy, state: end.state, error: end.error, endedAt: end.at });
    this.repository.storedCredentials.delete(`${copy.filesSpaceId}/new`);
    return Promise.resolve();
  }

  async switchTo(
    copy: FilesSpaceCopyRecord,
    changeTags: readonly ChangeTagCopied[],
    history: HistoryEntryToKeep,
    at: Date,
  ): Promise<void> {
    const { filesSpaceId } = copy;
    await this.repository.update(filesSpaceId, (filesSpace) => ({
      filesSpace: {
        ...filesSpace,
        settings: copy.to.settings,
        rootFolder: copy.to.rootFolder,
        unreachable: null,
        lastAnsweredAt: at,
      },
    }));
    const credentials = this.repository.storedCredentials;
    credentials.set(`${filesSpaceId}/current`, credentials.get(`${filesSpaceId}/new`) ?? {});
    credentials.delete(`${filesSpaceId}/new`);
    for (const { entryId, changeTag, modifiedAt } of changeTags) {
      for (const [key, entry] of this.index.entries) {
        if (entry.id === entryId) this.index.entries.set(key, { ...entry, changeTag, modifiedAt });
      }
    }
    const held = this.copies.get(copy.id) ?? copy;
    this.copies.set(copy.id, { ...held, state: "switched", endedAt: at });
    await this.history.add(history);
  }
}
