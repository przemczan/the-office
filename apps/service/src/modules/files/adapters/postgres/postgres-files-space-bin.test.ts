import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { binPathOf, type BinItem, type EntryBelow } from "../../domain/bin-item.js";
import { addFilesSpace } from "../../domain/files-space.js";
import type { BinNarrowing } from "../../ports/files-space-bin-repository.js";
import { PostgresFilesSpaceBin } from "./postgres-files-space-bin.js";
import { PostgresFilesSpaceRepository } from "./postgres-files-space-repository.js";

let app: INestApplication;
let bin: PostgresFilesSpaceBin;
let repository: PostgresFilesSpaceRepository;

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [PostgresFilesSpaceBin, PostgresFilesSpaceRepository],
  }));
  bin = app.get(PostgresFilesSpaceBin);
  repository = app.get(PostgresFilesSpaceRepository);
});

afterAll(async () => {
  await app.close();
});

const ANN = { kind: "user", user: { userId: "user-ann", name: "Ann Lee" } } as const;

/** A Files space of this test's own. */
async function aFilesSpace(): Promise<string> {
  const { filesSpace } = addFilesSpace(
    {
      id: randomUUID(),
      name: `Docs ${randomUUID()}`,
      settings: { kind: "local-disk" },
      rootFolder: null,
      credentialsSet: [],
    },
    { author: ANN, askedBy: null },
    new Date("2003-04-05T10:00:00Z"),
  );
  await repository.add(filesSpace, {});
  return filesSpace.id;
}

function anItem(
  filesSpaceId: string,
  wasAt: string,
  deletedAt: string,
  given: Partial<BinItem> = {},
): BinItem {
  const id = randomUUID();
  const name = wasAt.slice(wasAt.lastIndexOf("/") + 1);
  return {
    id,
    entryId: randomUUID(),
    filesSpaceId,
    kind: "file",
    name,
    wasAt,
    binPath: binPathOf(id, name),
    size: 12,
    reason: "deleted",
    deletedBy: ANN,
    deletedFor: null,
    deletedAt: new Date(deletedAt),
    deleteForGoodAt: new Date(new Date(deletedAt).getTime() + 30 * 24 * 60 * 60 * 1000),
    deletedForGoodAt: null,
    entriesBelow: [],
    ...given,
  };
}

/** A file below a deleted folder; no size as an earlier release kept it. */
function aFileBelow(path: string, size?: number): EntryBelow {
  return { id: randomUUID(), path, kind: "file", ...(size !== undefined && { size }) };
}

describe("PostgresFilesSpaceBin", () => {
  it("totals what is in it now of what was below a path, a deleted folder's files too", async () => {
    const id = await aFilesSpace();
    const at = "2003-04-05T10:00:00Z";
    const gone = anItem(id, "tools/radar/gone.md", at);
    await bin.add(gone);
    await bin.add(anItem(id, "tools/radar/a.md", at, { size: 3_000_000_000 }));
    await bin.add(
      anItem(id, "tools/radar/old", at, {
        kind: "folder",
        size: 0,
        entriesBelow: [
          aFileBelow("b.md", 5),
          aFileBelow("c.md", 7),
          aFileBelow("from-an-earlier-release.md"),
        ],
      }),
    );
    await bin.add(anItem(id, "tools/radar (2)/other.md", at));
    await bin.add(anItem(await aFilesSpace(), "tools/radar/elsewhere.md", at));

    expect(await bin.bytesBelow(id, "tools/radar")).toBe(3_000_000_024);
    await bin.markDeletedForGood(id, [gone.id], new Date(at));
    expect(await bin.bytesBelow(id, "tools/radar")).toBe(3_000_000_012);
    expect(await bin.bytesBelow(id, "tools/none")).toBe(0);
  });

  it("keeps an item with a folder's entries below it, and reads it back by id", async () => {
    const filesSpaceId = await aFilesSpace();
    const item = anItem(filesSpaceId, "guides", "2003-04-05T10:00:00Z", {
      kind: "folder",
      size: 0,
      entriesBelow: [
        { id: randomUUID(), path: "deep", kind: "folder" },
        { id: randomUUID(), path: "deep/setup.md", kind: "file" },
      ],
    });

    await bin.add(item);

    expect(await bin.get(filesSpaceId, item.id)).toEqual(item);
    expect(await bin.get(await aFilesSpace(), item.id)).toBeUndefined();
  });

  it("pages what is in the bin newest deleted first, narrowed, and counts it", async () => {
    const filesSpaceId = await aFilesSpace();
    const entryId = randomUUID();
    const sameTime = "2003-04-05T12:00:00Z";
    const items = [
      anItem(filesSpaceId, "notes.txt", "2003-04-05T10:00:00Z", { entryId, reason: "replaced" }),
      anItem(filesSpaceId, "guides/a_b.md", sameTime),
      anItem(filesSpaceId, "guides/deep/c.md", sameTime),
      anItem(filesSpaceId, "guidesX/d.md", "2003-04-05T13:00:00Z"),
      anItem(filesSpaceId, "notes.txt", "2003-04-05T14:00:00Z", { entryId }),
    ];
    for (const item of items) await bin.add(item);
    const [first, second] = [items[1], items[2]].toSorted((one, other) =>
      (one?.id ?? "") < (other?.id ?? "") ? -1 : 1,
    );

    const firstPage = await bin.page(filesSpaceId, { kind: "all" }, undefined, 3);
    const secondPage = await bin.page(filesSpaceId, { kind: "all" }, firstPage.at(-1), 3);

    expect(firstPage.map(({ id }) => id)).toEqual([items[4]?.id, items[3]?.id, first?.id]);
    expect(secondPage.map(({ id }) => id)).toEqual([second?.id, items[0]?.id]);
    expect(await bin.count(filesSpaceId, { kind: "all" })).toBe(5);
    const below = await bin.page(filesSpaceId, { kind: "below", path: "guides" }, undefined, 10);
    expect(below.map(({ wasAt }) => wasAt).toSorted()).toEqual([
      "guides/a_b.md",
      "guides/deep/c.md",
    ]);
    expect(await bin.count(filesSpaceId, { kind: "below", path: "guides" })).toBe(2);
    expect(await bin.count(filesSpaceId, { kind: "below", path: "guides/a%" })).toBe(0);
    expect(
      (await bin.page(filesSpaceId, { kind: "entry", entryId }, undefined, 10)).map(({ id }) => id),
    ).toEqual([items[4]?.id, items[0]?.id]);
    expect(
      (await bin.page(filesSpaceId, { kind: "versions", entryId }, undefined, 10)).map(
        ({ id }) => id,
      ),
    ).toEqual([items[0]?.id]);
  });

  it("finds what is due, marks it deleted for good keeping its row, and forgets a restored item", async () => {
    const filesSpaceId = await aFilesSpace();
    const due = anItem(filesSpaceId, "old.txt", "1990-01-01T00:00:00Z");
    const notDue = anItem(filesSpaceId, "new.txt", "2003-04-05T10:00:00Z");
    const restored = anItem(filesSpaceId, "back.txt", "2003-04-05T10:00:00Z");
    for (const item of [due, notDue, restored]) await bin.add(item);
    const now = new Date("2003-04-06T00:00:00Z");

    expect((await bin.due(now, 10_000)).map(({ id }) => id)).toContain(due.id);
    expect((await bin.due(now, 10_000)).map(({ id }) => id)).not.toContain(notDue.id);

    await bin.markDeletedForGood(filesSpaceId, [due.id], now);
    await bin.remove(filesSpaceId, restored.id);

    expect((await bin.due(now, 10_000)).map(({ id }) => id)).not.toContain(due.id);
    expect((await bin.get(filesSpaceId, due.id))?.deletedForGoodAt).toEqual(now);
    expect(await bin.get(filesSpaceId, restored.id)).toBeUndefined();
    expect((await bin.inBin(filesSpaceId)).map(({ id }) => id)).toEqual([notDue.id]);
  });

  it("keeps the work an Agent deleted for, and reads an older row's as none", async () => {
    const filesSpaceId = await aFilesSpace();
    const item = anItem(filesSpaceId, "plan.md", "2003-04-05T10:00:00Z", {
      deletedBy: { kind: "person", roleKey: "developer" },
      deletedFor: { kind: "task", id: "task-1" },
    });
    const users = anItem(filesSpaceId, "own.md", "2003-04-05T10:00:00Z");

    await bin.add(item);
    await bin.add(users);

    expect((await bin.get(filesSpaceId, item.id))?.deletedFor).toEqual({
      kind: "task",
      id: "task-1",
    });
    expect((await bin.get(filesSpaceId, users.id))?.deletedFor).toBeNull();
  });

  it("finds by a name holding the words given, any case, with no wildcard", async () => {
    const filesSpaceId = await aFilesSpace();
    const items = [
      anItem(filesSpaceId, "Plans/Budget 2003.xlsx", "2003-04-05T10:00:00Z"),
      anItem(filesSpaceId, "budget.md", "2003-04-05T11:00:00Z"),
      anItem(filesSpaceId, "notes_1.txt", "2003-04-05T12:00:00Z"),
      anItem(filesSpaceId, "notes 1.txt", "2003-04-05T13:00:00Z"),
      anItem(filesSpaceId, "budget/inside.md", "2003-04-05T14:00:00Z"),
    ];
    for (const item of items) await bin.add(item);
    const named = async (name: string, narrowing: BinNarrowing = { kind: "all" }) =>
      (await bin.page(filesSpaceId, narrowing, undefined, 10, name)).map(({ name: each }) => each);

    expect(await named("BUDGET")).toEqual(["budget.md", "Budget 2003.xlsx"]);
    expect(await bin.count(filesSpaceId, { kind: "all" }, "budget")).toBe(2);
    expect(await named("_1")).toEqual(["notes_1.txt"]);
    expect(await named("%")).toEqual([]);
    expect(await named("budget", { kind: "below", path: "Plans" })).toEqual(["Budget 2003.xlsx"]);
    expect(await bin.count(filesSpaceId, { kind: "below", path: "Plans" }, "notes")).toBe(0);
  });

  it("finds the newest bin item holding an entry, below a deleted folder too, in any Files space", async () => {
    const filesSpaceId = await aFilesSpace();
    const otherFilesSpaceId = await aFilesSpace();
    const fileId = randomUUID();
    const belowId = randomUUID();
    const older = anItem(filesSpaceId, "notes.txt", "2003-04-05T10:00:00Z", {
      entryId: fileId,
      reason: "replaced",
    });
    const newer = anItem(otherFilesSpaceId, "notes.txt", "2003-04-05T11:00:00Z", {
      entryId: fileId,
    });
    const folder = anItem(filesSpaceId, "guides", "2003-04-05T10:00:00Z", {
      kind: "folder",
      entriesBelow: [
        { id: randomUUID(), path: "deep", kind: "folder" },
        { id: belowId, path: "deep/setup.md", kind: "file" },
      ],
    });
    const gone = anItem(filesSpaceId, "gone.txt", "2003-04-05T12:00:00Z");
    for (const item of [older, newer, folder, gone]) await bin.add(item);
    await bin.markDeletedForGood(filesSpaceId, [gone.id], new Date("2003-04-06T00:00:00Z"));

    expect((await bin.newestHolding(fileId))?.id).toBe(newer.id);
    expect((await bin.newestHolding(belowId))?.id).toBe(folder.id);
    expect(await bin.newestHolding(gone.entryId)).toBeUndefined();
    expect(await bin.newestHolding(randomUUID())).toBeUndefined();
  });

  it("answers the newest item deleted for good that held an entry, below a folder too", async () => {
    const filesSpaceId = await aFilesSpace();
    const fileId = randomUUID();
    const belowId = randomUUID();
    const older = anItem(filesSpaceId, "notes.txt", "2003-04-05T10:00:00Z", { entryId: fileId });
    const newer = anItem(filesSpaceId, "notes.txt", "2003-04-05T11:00:00Z", { entryId: fileId });
    const stillInBin = anItem(filesSpaceId, "notes.txt", "2003-04-05T12:00:00Z", {
      entryId: fileId,
    });
    const folder = anItem(filesSpaceId, "guides", "2003-04-05T10:00:00Z", {
      kind: "folder",
      entriesBelow: [{ id: belowId, path: "deep/setup.md", kind: "file" }],
    });
    for (const item of [older, newer, stillInBin, folder]) await bin.add(item);
    await bin.markDeletedForGood(
      filesSpaceId,
      [older.id, newer.id, folder.id],
      new Date("2003-04-06T00:00:00Z"),
    );

    expect((await bin.newestDeletedForGood(fileId))?.id).toBe(newer.id);
    expect((await bin.newestDeletedForGood(belowId))?.id).toBe(folder.id);
    expect(await bin.newestDeletedForGood(randomUUID())).toBeUndefined();
  });

  it("answers the newest item of each entry, deleted for good too", async () => {
    const filesSpaceId = await aFilesSpace();
    const entryId = randomUUID();
    const older = anItem(filesSpaceId, "notes.txt", "2003-04-05T10:00:00Z", { entryId });
    const newer = anItem(filesSpaceId, "notes.txt", "2003-04-05T11:00:00Z", { entryId });
    const other = anItem(filesSpaceId, "other.txt", "2003-04-05T10:00:00Z");
    for (const item of [older, newer, other]) await bin.add(item);
    await bin.markDeletedForGood(filesSpaceId, [newer.id], new Date("2003-04-06T00:00:00Z"));

    const latest = await bin.latestOfEntries(filesSpaceId, [entryId, other.entryId, randomUUID()]);

    expect(latest.map(({ id }) => id).toSorted()).toEqual([newer.id, other.id].toSorted());
    expect(await bin.latestOfEntries(filesSpaceId, [])).toEqual([]);
  });
});
