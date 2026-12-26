import type { BinItem } from "../domain/bin-item.js";
import type { HistoryEntry, HistoryEntryToKeep } from "../domain/history-entry.js";
import {
  FilesSpaceBinRepository,
  type BinNarrowing,
  type BinPageCursor,
} from "./files-space-bin-repository.js";
import {
  FilesSpaceHistoryRepository,
  type HistoryNarrowing,
} from "./files-space-history-repository.js";

/** Each Files space's bin in memory, rows deleted for good kept, as the table keeps them. */
export class FilesSpaceBinRepositoryForTests extends FilesSpaceBinRepository {
  readonly items = new Map<string, BinItem>();

  add(item: BinItem): Promise<void> {
    this.items.set(item.id, item);
    return Promise.resolve();
  }

  get(filesSpaceId: string, id: string): Promise<BinItem | undefined> {
    const item = this.items.get(id);
    return Promise.resolve(item?.filesSpaceId === filesSpaceId ? item : undefined);
  }

  page(
    filesSpaceId: string,
    narrowing: BinNarrowing,
    after: BinPageCursor | undefined,
    limit: number,
    name?: string,
  ): Promise<readonly BinItem[]> {
    const sorted = this.inBinNow(filesSpaceId)
      .filter((item) => narrowed(item, narrowing) && named(item, name))
      .toSorted(newestFirst);
    const start =
      after === undefined ? 0 : sorted.filter((item) => newestFirst(item, after) <= 0).length;
    return Promise.resolve(sorted.slice(start, start + limit));
  }

  count(filesSpaceId: string, narrowing: BinNarrowing, name?: string): Promise<number> {
    return Promise.resolve(
      this.inBinNow(filesSpaceId).filter((item) => narrowed(item, narrowing) && named(item, name))
        .length,
    );
  }

  bytesBelow(filesSpaceId: string, path: string): Promise<number> {
    return Promise.resolve(
      this.inBinNow(filesSpaceId)
        .filter(({ wasAt }) => wasAt.startsWith(`${path}/`))
        .flatMap(({ size, entriesBelow }) => [
          size,
          ...entriesBelow.map((below) => below.size ?? 0),
        ])
        .reduce((sum, size) => sum + size, 0),
    );
  }

  newestHolding(entryId: string): Promise<BinItem | undefined> {
    const holding = [...this.items.values()]
      .filter(
        (item) =>
          item.deletedForGoodAt === null &&
          (item.entryId === entryId || item.entriesBelow.some(({ id }) => id === entryId)),
      )
      .toSorted(newestFirst);
    return Promise.resolve(holding[0]);
  }

  newestDeletedForGood(entryId: string): Promise<BinItem | undefined> {
    const held = [...this.items.values()]
      .filter(
        (item) =>
          item.deletedForGoodAt !== null &&
          (item.entryId === entryId || item.entriesBelow.some(({ id }) => id === entryId)),
      )
      .toSorted(newestFirst);
    return Promise.resolve(held[0]);
  }

  inBin(filesSpaceId: string): Promise<readonly BinItem[]> {
    return Promise.resolve(this.inBinNow(filesSpaceId).toSorted(newestFirst));
  }

  due(now: Date, limit: number): Promise<readonly BinItem[]> {
    return Promise.resolve(
      [...this.items.values()]
        .filter((item) => item.deletedForGoodAt === null && item.deleteForGoodAt <= now)
        .toSorted((one, other) => one.deleteForGoodAt.getTime() - other.deleteForGoodAt.getTime())
        .slice(0, limit),
    );
  }

  markDeletedForGood(filesSpaceId: string, ids: readonly string[], at: Date): Promise<void> {
    for (const id of ids) {
      const item = this.items.get(id);
      if (item?.filesSpaceId === filesSpaceId)
        this.items.set(id, { ...item, deletedForGoodAt: at });
    }
    return Promise.resolve();
  }

  remove(filesSpaceId: string, id: string): Promise<void> {
    if (this.items.get(id)?.filesSpaceId === filesSpaceId) this.items.delete(id);
    return Promise.resolve();
  }

  latestOfEntries(filesSpaceId: string, entryIds: readonly string[]): Promise<BinItem[]> {
    const latest = new Map<string, BinItem>();
    for (const item of this.items.values()) {
      if (item.filesSpaceId !== filesSpaceId || !entryIds.includes(item.entryId)) continue;
      const held = latest.get(item.entryId);
      if (held === undefined || newestFirst(item, held) < 0) latest.set(item.entryId, item);
    }
    return Promise.resolve([...latest.values()]);
  }

  private inBinNow(filesSpaceId: string): BinItem[] {
    return [...this.items.values()].filter(
      (item) => item.filesSpaceId === filesSpaceId && item.deletedForGoodAt === null,
    );
  }
}

function narrowed(item: BinItem, narrowing: BinNarrowing): boolean {
  switch (narrowing.kind) {
    case "all":
      return true;
    case "below":
      return item.wasAt === narrowing.path || item.wasAt.startsWith(`${narrowing.path}/`);
    case "entry":
      return item.entryId === narrowing.entryId;
    case "versions":
      return item.entryId === narrowing.entryId && item.reason === "replaced";
  }
}

function named(item: BinItem, name: string | undefined): boolean {
  return name === undefined || item.name.toLowerCase().includes(name.toLowerCase());
}

function newestFirst(one: BinPageCursor, other: BinPageCursor): number {
  const byTime = other.deletedAt.getTime() - one.deletedAt.getTime();
  if (byTime !== 0) return byTime;
  if (one.id === other.id) return 0;
  return one.id < other.id ? -1 : 1;
}

/** Each Files space's History in memory, ids counting up as the table's identity does. */
export class FilesSpaceHistoryRepositoryForTests extends FilesSpaceHistoryRepository {
  readonly entries: HistoryEntry[] = [];

  add(entry: HistoryEntryToKeep): Promise<HistoryEntry> {
    const kept = { ...entry, id: this.entries.length + 1 };
    this.entries.push(kept);
    return Promise.resolve(kept);
  }

  page(
    filesSpaceId: string,
    narrowing: HistoryNarrowing,
    after: number | undefined,
    limit: number,
  ): Promise<readonly HistoryEntry[]> {
    return Promise.resolve(
      this.entries
        .filter((entry) => entry.filesSpaceId === filesSpaceId)
        .filter((entry) => after === undefined || entry.id < after)
        .filter((entry) => inHistoryOf(entry, narrowing))
        .toSorted((one, other) => other.id - one.id)
        .slice(0, limit),
    );
  }

  count(filesSpaceId: string, narrowing: HistoryNarrowing): Promise<number> {
    return Promise.resolve(
      this.entries.filter(
        (entry) => entry.filesSpaceId === filesSpaceId && inHistoryOf(entry, narrowing),
      ).length,
    );
  }

  /** Forgets a Files space's History, as removing it does. */
  forget(filesSpaceId: string): void {
    for (let at = this.entries.length - 1; at >= 0; at -= 1) {
      if (this.entries[at]?.filesSpaceId === filesSpaceId) this.entries.splice(at, 1);
    }
  }
}

function inHistoryOf(entry: HistoryEntry, narrowing: HistoryNarrowing): boolean {
  switch (narrowing.kind) {
    case "all":
      return true;
    case "entry":
      return entry.entryId === narrowing.entryId;
    case "below":
      return (
        (entry.entryId !== null && narrowing.entryIds.includes(entry.entryId)) ||
        [entry.path, entry.toPath].some(
          (path) =>
            path !== null && (path === narrowing.path || path.startsWith(`${narrowing.path}/`)),
        )
      );
  }
}
