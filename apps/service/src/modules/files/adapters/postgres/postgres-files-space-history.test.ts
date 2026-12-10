import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { addFilesSpace } from "../../domain/files-space.js";
import type { MadeBy } from "../../domain/files-space-events.js";
import type { HistoryEntryToKeep } from "../../domain/history-entry.js";
import { PostgresFilesSpaceHistory } from "./postgres-files-space-history.js";
import { PostgresFilesSpaceRepository } from "./postgres-files-space-repository.js";

let app: INestApplication;
let history: PostgresFilesSpaceHistory;
let repository: PostgresFilesSpaceRepository;

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [PostgresFilesSpaceRepository, PostgresFilesSpaceHistory],
  }));
  history = app.get(PostgresFilesSpaceHistory);
  repository = app.get(PostgresFilesSpaceRepository);
});

afterAll(async () => {
  await app.close();
});

const ANN: MadeBy = {
  author: { kind: "user", user: { userId: "user-ann", name: "Ann Lee" } },
  askedBy: null,
};

const DEVELOPER: MadeBy = {
  author: { kind: "person", roleKey: "developer" },
  askedBy: { kind: "task", id: "task-1" },
  threadId: "thread-1",
};

async function aFilesSpace(): Promise<string> {
  const { filesSpace } = addFilesSpace(
    {
      id: randomUUID(),
      name: `Docs ${randomUUID()}`,
      settings: { kind: "local-disk" },
      rootFolder: null,
      credentialsSet: [],
    },
    ANN,
    new Date("2003-04-05T10:00:00Z"),
  );
  await repository.add(filesSpace, {});
  return filesSpace.id;
}

function change(
  filesSpaceId: string,
  kept: Partial<HistoryEntryToKeep> & Pick<HistoryEntryToKeep, "change">,
): HistoryEntryToKeep {
  return {
    filesSpaceId,
    entryId: null,
    path: null,
    toPath: null,
    detail: null,
    madeBy: ANN,
    at: new Date("2003-04-05T10:00:00Z"),
    ...kept,
  };
}

describe("PostgresFilesSpaceHistory", () => {
  it("keeps an entry as given, who made it, who asked and the folder it was in among it", async () => {
    const filesSpaceId = await aFilesSpace();
    const entryId = randomUUID();
    const given = change(filesSpaceId, {
      change: "write",
      entryId,
      path: "notes.md",
      detail: { replaced: true, folderId: randomUUID() },
      madeBy: DEVELOPER,
    });

    const kept = await history.add(given);

    expect(kept).toEqual({ ...given, id: expect.any(Number) as number });
    expect(await history.page(filesSpaceId, { kind: "all" }, undefined, 10)).toEqual([kept]);
  });

  it("pages newest first, narrowed to a file by its id and to a folder by its path or its entries' ids", async () => {
    const filesSpaceId = await aFilesSpace();
    const other = await aFilesSpace();
    const folder = randomUUID();
    const file = randomUUID();
    const gone = randomUUID();
    const outside = randomUUID();
    const add = (kept: Parameters<typeof change>[1]) => history.add(change(filesSpaceId, kept));
    const made = await add({ change: "new-folder", entryId: folder, path: "Plans_1" });
    const written = await add({ change: "write", entryId: file, path: "Plans_1/plan.md" });
    const deleted = await add({ change: "delete", entryId: gone, path: "Plans_1/old.md" });
    // A sibling whose name starts as the folder's does, and a LIKE wildcard would match.
    await add({ change: "write", entryId: outside, path: "Plans_10/x.md" });
    await add({ change: "write", entryId: outside, path: "PlansX1/x.md" });
    const renamed = await add({
      change: "rename",
      entryId: folder,
      path: "Plans_1",
      toPath: "Ideas",
    });
    const movedIn = await add({
      change: "move",
      entryId: randomUUID(),
      path: "elsewhere.md",
      toPath: "Ideas/elsewhere.md",
    });
    const rewritten = await add({ change: "write", entryId: file, path: "Ideas/plan.md" });
    await history.add(change(other, { change: "write", entryId: file, path: "Ideas/plan.md" }));

    expect(
      await history.page(filesSpaceId, { kind: "entry", entryId: file }, undefined, 10),
    ).toEqual([rewritten, written]);

    const below = { kind: "below", path: "Ideas", entryIds: [folder, file] } as const;
    expect(await history.page(filesSpaceId, below, undefined, 10)).toEqual([
      rewritten,
      movedIn,
      renamed,
      written,
      made,
    ]);
    expect(await history.count(filesSpaceId, below)).toBe(5);

    const atOldPath = { kind: "below", path: "Plans_1", entryIds: [] } as const;
    expect(await history.page(filesSpaceId, atOldPath, undefined, 10)).toEqual([
      renamed,
      deleted,
      written,
      made,
    ]);

    const first = await history.page(filesSpaceId, below, undefined, 2);
    expect(first).toEqual([rewritten, movedIn]);
    expect(await history.page(filesSpaceId, below, first.at(-1)?.id, 2)).toEqual([
      renamed,
      written,
    ]);
    expect(await history.count(filesSpaceId, { kind: "all" })).toBe(8);
  });

  it("goes with its Files space", async () => {
    const filesSpaceId = await aFilesSpace();
    await history.add(change(filesSpaceId, { change: "bin-emptied" }));

    await repository.remove(filesSpaceId);

    expect(await history.count(filesSpaceId, { kind: "all" })).toBe(0);
  });
});
