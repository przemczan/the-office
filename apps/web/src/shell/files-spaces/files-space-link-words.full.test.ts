import type { FilesSpaceEntry, FilesSpaceLinkState } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import {
  filesSpaceLinkItemCount,
  filesSpaceLinkName,
  filesSpaceLinkStateWords,
  filesSpaceLinkTooltip,
  filesSpaceWhereWords,
  folderPathOf,
} from "./files-space-link-words.ts";

const NOW = new Date("2026-12-10T12:00:00.000Z");

const FOLDER: FilesSpaceEntry = {
  id: "1f2e3d4c-5b6a-4987-8a6b-5c4d3e2f1a0b",
  filesSpaceId: "2b9c0f43-8f0a-4d5e-9b7a-3c1e5f6a7b8c",
  name: "Specs",
  path: "Projects/Specs",
  kind: "folder",
  size: 0,
  modifiedAt: null,
  changeTag: null,
  mediaType: null,
  text: null,
  nameProblems: [],
  itemCount: 12,
};

describe("what a link shows", () => {
  it("is its name, its Files space and path, and a folder's item count while it is there", () => {
    const there: FilesSpaceLinkState = {
      state: "there",
      filesSpaceName: "Design docs",
      entry: FOLDER,
    };

    expect(filesSpaceLinkStateWords(there, NOW)).toBeUndefined();
    expect(filesSpaceLinkName(there)).toBe("Specs");
    expect(filesSpaceLinkTooltip(there)).toBe("Design docs › Projects › Specs");
    expect(filesSpaceLinkItemCount(there)).toBe("12 items");
  });

  it("is its state once it isn't there", () => {
    const states: FilesSpaceLinkState[] = [
      {
        state: "in-bin",
        filesSpaceName: "Design docs",
        kind: "file",
        name: "plan.md",
        wasAt: "Projects/plan.md",
        deleteForGoodAt: "2026-12-24T09:00:00.000Z",
      },
      { state: "deleted", name: "plan.md" },
      { state: "gone", name: null },
      { state: "files-space-removed" },
      {
        state: "unreachable",
        filesSpaceName: "Design docs",
        unreachable: { error: "Connection refused", since: "2026-12-10T11:00:00.000Z" },
      },
    ];

    expect(states.map((link) => filesSpaceLinkStateWords(link, NOW))).toEqual([
      "In the bin until 24 Dec",
      "Deleted",
      "Gone",
      "Files space removed",
      "Unreachable",
    ]);
    expect(states.map(filesSpaceLinkName)).toEqual([
      "plan.md",
      "plan.md",
      undefined,
      undefined,
      undefined,
    ]);
    expect(states.map(filesSpaceLinkTooltip)).toEqual([
      "Design docs › Projects › plan.md",
      undefined,
      undefined,
      undefined,
      "Design docs: Connection refused",
    ]);
    expect(states.map(filesSpaceLinkItemCount)).toEqual(Array(5).fill(undefined));
  });

  it("names a path by its Files space, and the root by the Files space alone", () => {
    expect(filesSpaceWhereWords("Design docs", "")).toBe("Design docs");
    expect(folderPathOf("brief.pdf")).toBe("");
    expect(folderPathOf("Projects/Specs/brief.pdf")).toBe("Projects/Specs");
  });
});
