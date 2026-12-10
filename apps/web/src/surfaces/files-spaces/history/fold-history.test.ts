import type { FilesSpaceHistoryEntry } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { foldHistory, linesOf } from "./fold-history.ts";

let nextId = 100;

/** A change at a local time, so the days split as the reader's do. */
function change(at: Date, overrides: Partial<FilesSpaceHistoryEntry> = {}): FilesSpaceHistoryEntry {
  nextId -= 1;
  return {
    id: nextId,
    change: "upload",
    entryId: crypto.randomUUID(),
    path: `Specs/file-${nextId}.md`,
    toPath: null,
    folderId: null,
    toFolderId: null,
    toFilesSpaceId: null,
    toStorageKind: null,
    by: "the user Ann Lee",
    askedBy: null,
    at: at.toISOString(),
    ...overrides,
  };
}

const TODAY = (hour: number, minute = 0): Date => new Date(2026, 11, 10, hour, minute);
const YESTERDAY = (hour: number): Date => new Date(2026, 11, 9, hour);

describe("the History's days and folds", () => {
  it("puts the changes, newest first, under a heading per day", () => {
    const days = foldHistory([
      change(TODAY(12), { change: "delete" }),
      change(TODAY(9), { change: "rename", toPath: "Specs/b.md" }),
      change(YESTERDAY(17), { change: "write" }),
    ]);
    expect(days.map(({ at }) => new Date(at).getDate())).toEqual([10, 9]);
    expect(days.map(({ lines }) => lines.length)).toEqual([2, 1]);
  });

  it("folds one person's run of the same change into the same folder", () => {
    const [day] = foldHistory([
      change(TODAY(12, 3)),
      change(TODAY(12, 2)),
      change(TODAY(12, 1)),
      change(TODAY(11), { path: "Archive/old.md" }),
    ]);
    expect(day?.lines.map(({ entries }) => entries.length)).toEqual([3, 1]);
    expect(day?.lines[0]?.first.at).toBe(TODAY(12, 3).toISOString());
  });

  it("keeps apart another person, other work, another change or another day", () => {
    const lines = linesOf(
      foldHistory([
        change(TODAY(12)),
        change(TODAY(11), { by: "the user Ben Ode" }),
        change(TODAY(10), {
          by: "the user Ben Ode",
          askedBy: { kind: "task", id: "t-1", title: "Sort the specs" },
        }),
        change(TODAY(9), { change: "delete" }),
        change(YESTERDAY(23), { change: "delete" }),
      ]),
    );
    expect(lines.map(({ entries }) => entries.length)).toEqual([1, 1, 1, 1, 1]);
  });

  it("never folds two changes of the same file", () => {
    const entryId = crypto.randomUUID();
    const lines = linesOf(
      foldHistory([
        change(TODAY(12, 1), { change: "write", entryId, path: "Specs/a.md" }),
        change(TODAY(12, 0), { change: "write", entryId, path: "Specs/a.md" }),
      ]),
    );
    expect(lines.map(({ entries }) => entries.length)).toEqual([1, 1]);
  });

  it("folds only changes written moments apart, as one action's are", () => {
    const lines = linesOf(
      foldHistory([
        change(TODAY(15, 2)),
        change(TODAY(15, 0)),
        change(TODAY(12, 0)),
        change(TODAY(11, 58)),
      ]),
    );
    expect(lines.map(({ entries }) => entries.length)).toEqual([2, 2]);
  });

  it("folds moves only from one folder to one folder", () => {
    const lines = linesOf(
      foldHistory([
        change(TODAY(12), { change: "move", path: "Specs/a.md", toPath: "Archive/a.md" }),
        change(TODAY(12), { change: "move", path: "Specs/b.md", toPath: "Archive/b.md" }),
        change(TODAY(12), { change: "move", path: "Drafts/c.md", toPath: "Archive/c.md" }),
      ]),
    );
    expect(lines.map(({ entries }) => entries.length)).toEqual([2, 1]);
  });

  it("folds moves only into one Files space", () => {
    const elsewhere = crypto.randomUUID();
    const lines = linesOf(
      foldHistory([
        change(TODAY(12), { change: "move", path: "Specs/a.md", toPath: "Archive/a.md" }),
        change(TODAY(12), {
          change: "move",
          path: "Specs/b.md",
          toPath: "Archive/b.md",
          toFilesSpaceId: elsewhere,
        }),
        change(TODAY(12), {
          change: "move",
          path: "Specs/c.md",
          toPath: "Archive/c.md",
          toFilesSpaceId: elsewhere,
        }),
      ]),
    );
    expect(lines.map(({ entries }) => entries.length)).toEqual([1, 2]);
  });

  it("never folds renames or changes of the whole Files space", () => {
    const lines = linesOf(
      foldHistory([
        change(TODAY(12), { change: "rename", toPath: "Specs/x.md" }),
        change(TODAY(12), { change: "rename", toPath: "Specs/y.md" }),
        change(TODAY(11), { change: "bin-emptied", entryId: null, path: null }),
        change(TODAY(11), { change: "bin-emptied", entryId: null, path: null }),
      ]),
    );
    expect(lines).toHaveLength(4);
  });

  it("shows nothing for no change", () => {
    expect(foldHistory([])).toEqual([]);
  });
});
