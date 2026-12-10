import { describe, expect, it } from "vitest";
import type { FilesSpaceWorkChange } from "./files-space-links.js";
import {
  changesEntryFor,
  filesSpaceChangeLine,
  filesSpaceChangeLines,
  filesSpaceChangesWords,
  LISTED_CHANGES,
  withChange,
} from "./files-space-work-changes.js";

const at = (minute: number) => new Date(`2026-12-10T08:${String(minute).padStart(2, "0")}:00.000Z`);

describe("where an Agent's change goes on the work's History", () => {
  it("joins its Stage run's entry, or begins it, whatever its turns", () => {
    const base = { latestOfThread: { id: 7, at: at(1) }, turnStartedAt: at(10) };

    expect(changesEntryFor({ ...base, runningStageRunId: "run", ofStageRun: { id: 4 } })).toEqual({
      kind: "append",
      id: 4,
    });
    expect(changesEntryFor({ ...base, runningStageRunId: "run", ofStageRun: undefined })).toEqual({
      kind: "new",
      stageRunId: "run",
    });
  });

  it("joins another Thread's entry begun in the turn running now, across a restart too", () => {
    const base = { runningStageRunId: undefined, ofStageRun: undefined };

    // The turn's start is the Thread's own, read again after a restart: no memory is needed.
    expect(
      changesEntryFor({ ...base, latestOfThread: { id: 7, at: at(10) }, turnStartedAt: at(5) }),
    ).toEqual({ kind: "append", id: 7 });
    expect(
      changesEntryFor({ ...base, latestOfThread: { id: 7, at: at(5) }, turnStartedAt: at(5) }),
    ).toEqual({ kind: "append", id: 7 });
  });

  it("begins a new entry for a later turn, however the earlier one ended, and for the first change", () => {
    const base = { runningStageRunId: undefined, ofStageRun: undefined };

    // The earlier turn was stopped, failed or ended: the turn running now began after its entry.
    expect(
      changesEntryFor({ ...base, latestOfThread: { id: 7, at: at(10) }, turnStartedAt: at(12) }),
    ).toEqual({ kind: "new", stageRunId: undefined });
    expect(changesEntryFor({ ...base, latestOfThread: undefined, turnStartedAt: at(12) })).toEqual({
      kind: "new",
      stageRunId: undefined,
    });
  });

  it("begins a new entry when the turn's start isn't known", () => {
    expect(
      changesEntryFor({
        runningStageRunId: undefined,
        ofStageRun: undefined,
        latestOfThread: { id: 7, at: at(10) },
        turnStartedAt: undefined,
      }),
    ).toEqual({ kind: "new", stageRunId: undefined });
  });
});

describe("an entry's changes", () => {
  const write: FilesSpaceWorkChange = {
    change: "write",
    filesSpaceId: "space",
    entryId: "report",
    path: "/Shared/report.md",
    toPath: null,
  };
  const move: FilesSpaceWorkChange = {
    change: "move",
    filesSpaceId: "other",
    entryId: "report",
    path: "/a.md",
    toPath: "/b.md",
  };

  it("lists each change of a file once", () => {
    expect(withChange(withChange([write], write), move)).toEqual([write, move]);
  });

  it("words the entry and each change", () => {
    expect(filesSpaceChangesWords([write])).toBe("Made 1 change in a Files space");
    expect(filesSpaceChangesWords([write, move])).toBe("Made 2 changes in 2 Files spaces");
    expect(filesSpaceChangeLine(move)).toBe("move /a.md → /b.md");
  });

  it("lists the first changes to an Agent and counts the rest", () => {
    const many = Array.from({ length: LISTED_CHANGES + 3 }, (_, index) => ({
      ...write,
      path: `/Shared/${index}.md`,
    }));

    const lines = filesSpaceChangeLines(many);
    expect(lines).toHaveLength(LISTED_CHANGES + 1);
    expect(lines[0]).toBe("  - write /Shared/0.md");
    expect(lines.at(-1)).toBe("  - and 3 more");
    expect(filesSpaceChangeLines([write, move])).toEqual([
      "  - write /Shared/report.md",
      "  - move /a.md → /b.md",
    ]);
  });
});
