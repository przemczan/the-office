import { filesSpaceNameKey, type FilesSpaceEntry } from "@the-office/contracts";

// The listing's sort (spec screens/files-spaces.md, "Listing"): by a column, folders always first,
// kept in this browser. Until the user sorts it otherwise, by name.

export type SortColumn = "name" | "size" | "modified";
export type SortDirection = "ascending" | "descending";

export interface ListingSort {
  readonly column: SortColumn;
  readonly direction: SortDirection;
}

export const DEFAULT_SORT: ListingSort = { column: "name", direction: "ascending" };

export const LISTING_SORT_STORAGE_KEY = "the-office.files-space-sort";

type SortedEntry = Pick<FilesSpaceEntry, "kind" | "name" | "size" | "itemCount" | "modifiedAt">;

/** Folders first, then files, each part by the column; equal ones by name. */
export function sortedEntries<Entry extends SortedEntry>(
  entries: readonly Entry[],
  sort: ListingSort,
): Entry[] {
  const sign = sort.direction === "ascending" ? 1 : -1;
  const keyed = entries.map((entry) => ({ entry, name: filesSpaceNameKey(entry.name) }));
  keyed.sort((one, other) => {
    if (one.entry.kind !== other.entry.kind) return one.entry.kind === "folder" ? -1 : 1;
    const byColumn = compareBy(sort.column, one.entry, other.entry);
    if (byColumn !== 0) return byColumn * sign;
    return compareText(one.name, other.name) * (sort.column === "name" ? sign : 1);
  });
  return keyed.map(({ entry }) => entry);
}

function compareBy(column: SortColumn, one: SortedEntry, other: SortedEntry): number {
  if (column === "size") return sizeOf(one) - sizeOf(other);
  if (column === "modified") return timeOf(one) - timeOf(other);
  return 0;
}

/** A file's bytes, a folder's number of items, as the Size column shows them. */
function sizeOf(entry: SortedEntry): number {
  return entry.kind === "folder" ? (entry.itemCount ?? 0) : entry.size;
}

/** No time kept sorts as the oldest. */
function timeOf(entry: SortedEntry): number {
  return entry.modifiedAt === null ? Number.NEGATIVE_INFINITY : Date.parse(entry.modifiedAt);
}

function compareText(one: string, other: string): number {
  if (one === other) return 0;
  return one < other ? -1 : 1;
}

/** A press on a column's head: sorts by it, and a second press reverses it. */
export function sortPressed(sort: ListingSort, column: SortColumn): ListingSort {
  if (sort.column !== column) return { column, direction: "ascending" };
  return { column, direction: sort.direction === "ascending" ? "descending" : "ascending" };
}

/** The sort kept in this browser, or the default when none is kept or it can't be read. */
export function readSort(storage: Pick<Storage, "getItem">): ListingSort {
  try {
    const kept: unknown = JSON.parse(storage.getItem(LISTING_SORT_STORAGE_KEY) ?? "null");
    if (typeof kept !== "object" || kept === null) return DEFAULT_SORT;
    const { column, direction } = kept as Record<string, unknown>;
    if (column !== "name" && column !== "size" && column !== "modified") return DEFAULT_SORT;
    if (direction !== "ascending" && direction !== "descending") return DEFAULT_SORT;
    return { column, direction };
  } catch {
    return DEFAULT_SORT;
  }
}

export function keepSort(storage: Pick<Storage, "setItem">, sort: ListingSort): void {
  try {
    storage.setItem(LISTING_SORT_STORAGE_KEY, JSON.stringify(sort));
  } catch {
    // A browser that keeps nothing, as in private browsing, sorts by name next time.
  }
}
