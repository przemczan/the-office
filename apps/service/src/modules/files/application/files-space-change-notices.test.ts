import { describe, expect, it } from "vitest";
import type { MadeBy } from "../domain/files-space-events.js";
import { filesTestbed } from "./files-application.fixtures.js";
import type { FilesSpaceChangeNotice } from "./files-space-change-notices.js";

const DEVELOPER: MadeBy = {
  author: { kind: "person", roleKey: "developer" },
  askedBy: { kind: "task", id: "task-7" },
  threadId: "thread-1",
};

describe("FilesSpaceChangeNotices", () => {
  it("tells each listener of every change recorded, after History, a failing one aside", async () => {
    const files = filesTestbed();
    const { filesSpace } = await files.addLocal("Docs", "/data/docs");
    const heard: FilesSpaceChangeNotice[] = [];
    files.notices.add({
      changed: () => Promise.reject(new Error("This listener fails.")),
    });
    files.notices.add({
      changed: (notice) => {
        expect(files.history.entries.at(-1)).toMatchObject({
          change: notice.change,
          entryId: notice.entryId,
        });
        heard.push(notice);
        return Promise.resolve();
      },
    });

    const written = await files.files.writeFile(
      {
        filesSpaceId: filesSpace.id,
        folderId: null,
        name: "notes.md",
        content: "x",
        onClash: "ask",
      },
      DEVELOPER,
    );
    await files.transfers.move(
      {
        filesSpaceId: filesSpace.id,
        entryId: written?.id ?? "",
        toFilesSpaceId: filesSpace.id,
        toFolderId: null,
        name: "renamed.md",
        onClash: "ask",
      },
      DEVELOPER,
    );

    expect(heard).toEqual([
      {
        filesSpaceId: filesSpace.id,
        change: "write",
        entryId: written?.id,
        path: "notes.md",
        toPath: null,
        madeBy: DEVELOPER,
        at: files.schedule.now(),
      },
      expect.objectContaining({
        change: "rename",
        entryId: written?.id,
        path: "notes.md",
        toPath: "renamed.md",
      }) as unknown,
    ]);
  });
});
