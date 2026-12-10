import { describe, expect, it } from "vitest";
import {
  DEFAULT_SORT,
  keepSort,
  LISTING_SORT_STORAGE_KEY,
  readSort,
  sortedEntries,
  sortPressed,
} from "./sort.ts";

type Entry = Parameters<typeof sortedEntries>[0][number];

function file(name: string, size: number, modifiedAt: string | null): Entry {
  return { kind: "file", name, size, itemCount: null, modifiedAt };
}

function folder(name: string, itemCount: number): Entry {
  return { kind: "folder", name, size: 0, itemCount, modifiedAt: "2026-12-01T10:00:00.000Z" };
}

const ENTRIES = [
  file("b.md", 300, "2026-12-03T10:00:00.000Z"),
  folder("Zeta", 1),
  file("A.txt", 100, null),
  folder("alpha", 9),
  file("c.png", 200, "2026-12-02T10:00:00.000Z"),
];

function names(entries: readonly Entry[]): string[] {
  return entries.map(({ name }) => name);
}

class MemoryStorage {
  readonly kept = new Map<string, string>();
  getItem(key: string): string | null {
    return this.kept.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.kept.set(key, value);
  }
}

describe("the listing's sort", () => {
  it("lists folders first, each part by name without case", () => {
    expect(names(sortedEntries(ENTRIES, DEFAULT_SORT))).toEqual([
      "alpha",
      "Zeta",
      "A.txt",
      "b.md",
      "c.png",
    ]);
  });

  it("keeps folders first when reversed", () => {
    expect(names(sortedEntries(ENTRIES, { column: "name", direction: "descending" }))).toEqual([
      "Zeta",
      "alpha",
      "c.png",
      "b.md",
      "A.txt",
    ]);
  });

  it("sorts by size, a folder by its number of items", () => {
    expect(names(sortedEntries(ENTRIES, { column: "size", direction: "ascending" }))).toEqual([
      "Zeta",
      "alpha",
      "A.txt",
      "c.png",
      "b.md",
    ]);
  });

  it("sorts by modified time, a file with no time as the oldest", () => {
    expect(names(sortedEntries(ENTRIES, { column: "modified", direction: "descending" }))).toEqual([
      "alpha",
      "Zeta",
      "b.md",
      "c.png",
      "A.txt",
    ]);
  });

  it("sorts by a pressed column, and reverses it on a second press", () => {
    const bySize = sortPressed(DEFAULT_SORT, "size");
    expect(bySize).toEqual({ column: "size", direction: "ascending" });
    expect(sortPressed(bySize, "size")).toEqual({ column: "size", direction: "descending" });
    expect(sortPressed(DEFAULT_SORT, "name")).toEqual({ column: "name", direction: "descending" });
  });

  it("is kept in this browser, and read back by name when what is kept can't be read", () => {
    const storage = new MemoryStorage();
    expect(readSort(storage)).toEqual(DEFAULT_SORT);
    keepSort(storage, { column: "modified", direction: "descending" });
    expect(readSort(storage)).toEqual({ column: "modified", direction: "descending" });
    storage.setItem(LISTING_SORT_STORAGE_KEY, "not json");
    expect(readSort(storage)).toEqual(DEFAULT_SORT);
    storage.setItem(LISTING_SORT_STORAGE_KEY, '{"column":"colour","direction":"ascending"}');
    expect(readSort(storage)).toEqual(DEFAULT_SORT);
  });
});
