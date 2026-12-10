import { describe, expect, it, vi } from "vitest";
import type { FilesSpaceMention } from "../domain/files-space-mention.js";
import type { FilesSpaceMentionSource } from "../ports/files-space-mentions.js";
import { FilesSpaceMentionRegistry } from "./files-space-mention-registry.js";

const READER = { threadId: "thread-1", roleKey: "developer", sessionId: undefined };
const FILE: FilesSpaceMention = { kind: "file", filesSpaceId: "space", entryId: "file" };
const FOLDER: FilesSpaceMention = { kind: "folder", filesSpaceId: "space", entryId: "folder" };
const GONE: FilesSpaceMention = { kind: "folder", filesSpaceId: "space", entryId: "gone" };

describe("FilesSpaceMentionRegistry", () => {
  it("reads each mention as unresolved while nothing is registered", async () => {
    await expect(new FilesSpaceMentionRegistry().read(READER, [FILE])).resolves.toEqual([
      { mention: FILE, state: undefined },
    ]);
  });

  it("reads a folder that is there up to the folder link listing, as the reader may", async () => {
    const folderReading = {
      readable: true,
      name: "specs",
      path: "specs",
      filesSpaceName: "Docs",
      entries: [],
      more: 0,
    } as const;
    const source: FilesSpaceMentionSource = {
      statesOf: vi.fn<FilesSpaceMentionSource["statesOf"]>(() =>
        Promise.resolve([
          { state: "there", filesSpaceName: "Docs", kind: "file", name: "a", path: "a" },
          { state: "there", filesSpaceName: "Docs", kind: "folder", name: "specs", path: "specs" },
          { state: "gone", name: null },
        ] as const),
      ),
      readFolder: vi.fn<FilesSpaceMentionSource["readFolder"]>(() =>
        Promise.resolve(folderReading),
      ),
    };
    const registry = new FilesSpaceMentionRegistry();
    registry.register(source);

    const read = await registry.read(READER, [FILE, FOLDER, GONE]);

    expect(read.map(({ folder }) => folder)).toEqual([undefined, folderReading, undefined]);
    expect(source.readFolder).toHaveBeenCalledOnce();
    expect(source.readFolder).toHaveBeenCalledWith(READER, FOLDER, 50);
  });
});
