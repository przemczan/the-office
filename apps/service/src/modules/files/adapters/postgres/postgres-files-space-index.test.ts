import { randomBytes, randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { addFilesSpace } from "../../domain/files-space.js";
import type { EntryToKeep, IndexedEntry } from "../../ports/files-space-index-repository.js";
import { PostgresFilesSpaceIndex } from "./postgres-files-space-index.js";
import { PostgresFilesSpaceRepository } from "./postgres-files-space-repository.js";

let app: INestApplication;
let index: PostgresFilesSpaceIndex;
let repository: PostgresFilesSpaceRepository;

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [PostgresFilesSpaceIndex, PostgresFilesSpaceRepository],
  }));
  index = app.get(PostgresFilesSpaceIndex);
  repository = app.get(PostgresFilesSpaceRepository);
});

afterAll(async () => {
  await app.close();
});

/** A Files space of this test's own, with its root entry. */
async function aFilesSpace(): Promise<{ id: string; root: IndexedEntry }> {
  const { filesSpace } = addFilesSpace(
    {
      id: randomUUID(),
      name: `Docs ${randomUUID()}`,
      settings: { kind: "local-disk" },
      rootFolder: null,
      credentialsSet: [],
    },
    { author: { kind: "user", user: { userId: "user-ann", name: "Ann Lee" } }, askedBy: null },
    new Date("2003-04-05T10:00:00Z"),
  );
  await repository.add(filesSpace, {});
  return { id: filesSpace.id, root: await index.keepRoot(filesSpace.id, randomUUID()) };
}

function anEntry(
  filesSpaceId: string,
  parent: { id: string; path: string; pathKey: string },
  name: string,
  kind: "file" | "folder",
  pathKey = parent.pathKey === "" ? name.toLowerCase() : `${parent.pathKey}/${name.toLowerCase()}`,
): EntryToKeep {
  return {
    id: randomUUID(),
    filesSpaceId,
    parentId: parent.id,
    name,
    path: parent.path === "" ? name : `${parent.path}/${name}`,
    kind,
    size: kind === "file" ? 12 : 0,
    modifiedAt: new Date("2003-04-05T10:00:00Z"),
    changeTag: kind === "file" ? "12-1" : null,
    mediaType: kind === "file" ? "text/plain" : null,
    text: kind === "file" ? true : null,
    nameProblems: [],
    pathKey,
  };
}

describe("PostgresFilesSpaceIndex", () => {
  it("keeps a folder's entries by id, pages them folders first by key, and deletes what is gone with all below it", async () => {
    const { id, root } = await aFilesSpace();
    expect(await index.keepRoot(id, randomUUID())).toEqual(root);

    const guides = anEntry(id, root, "Guides", "folder");
    const zeta = anEntry(id, root, "zeta.txt", "file");
    const alpha = anEntry(id, root, "Alpha.txt", "file");
    await index.replaceFolder(id, root.id, [zeta, guides, alpha]);
    const setup = anEntry(id, guides, "setup.md", "file");
    await index.replaceFolder(id, guides.id, [setup]);

    const first = await index.folderPage(id, root.id, undefined, 2);
    expect(first.entries.map(({ name }) => name)).toEqual(["Guides", "Alpha.txt"]);
    expect(first.entries[0]?.itemCount).toBe(1);
    const second = await index.folderPage(id, root.id, first.next, 2);
    expect(second).toEqual({ entries: [{ ...zeta, itemCount: null }], next: undefined });
    expect((await index.ancestors(id, setup.id)).map(({ name }) => name)).toEqual(["", "Guides"]);
    expect(await index.entry(id, setup.id)).toEqual({ ...setup, itemCount: null });
    expect((await index.root(id))?.itemCount).toBe(3);

    const zetaChanged = { ...zeta, size: 40, changeTag: "40-2" };
    await index.replaceFolder(id, root.id, [zetaChanged, alpha]);

    expect(await index.children(id, root.id)).toEqual(
      expect.arrayContaining([
        { ...zetaChanged, itemCount: null },
        { ...alpha, itemCount: null },
      ]),
    );
    expect(await index.entry(id, guides.id)).toBeUndefined();
    expect(await index.entry(id, setup.id)).toBeUndefined();
  });

  it("never undoes a move a folder's listing raced: neither deleting what moved in nor putting back what moved out", async () => {
    const { id, root } = await aFilesSpace();
    const from = anEntry(id, root, "From", "folder");
    const to = anEntry(id, root, "To", "folder");
    await index.replaceFolder(id, root.id, [from, to]);
    const file = anEntry(id, from, "plan.md", "file");
    await index.replaceFolder(id, from.id, [file]);
    const listedInFrom = new Set([file.id]);
    const listedInTo = new Set<string>();

    // The move lands in the index after both folders were listed, before their listings are kept.
    const moved = { ...anEntry(id, to, "plan.md", "file"), id: file.id };
    await index.replaceFolder(id, to.id, [moved]);
    await index.replaceFolder(id, from.id, [file], listedInFrom);
    await index.replaceFolder(id, to.id, [], listedInTo);

    expect(await index.entry(id, file.id)).toMatchObject({ parentId: to.id, path: "To/plan.md" });
  });

  it("moves a folder's key with everything below it when a case clash's keys change", async () => {
    const { id, root } = await aFilesSpace();
    const upper = anEntry(id, root, "Notes", "folder", "notes");
    const lower = anEntry(id, root, "notes", "folder", "notes\u0001notes");
    await index.replaceFolder(id, root.id, [upper, lower]);
    const inner = anEntry(id, lower, "b.txt", "file");
    await index.replaceFolder(id, lower.id, [inner]);

    // Notes is gone: notes alone takes the plain key, and its file's key follows.
    await index.replaceFolder(id, root.id, [{ ...lower, pathKey: "notes" }]);

    expect((await index.entry(id, lower.id))?.pathKey).toBe("notes");
    expect((await index.entry(id, inner.id))?.pathKey).toBe("notes/b.txt");
    expect((await index.atKeys(id, ["notes/b.txt"])).map(({ id: each }) => each)).toEqual([
      inner.id,
    ]);
  });

  it("finds an entry by its id in any Files space, and the ids below a folder", async () => {
    const { id, root } = await aFilesSpace();
    const other = await aFilesSpace();
    const guides = anEntry(id, root, "Guides", "folder");
    const guidesX = anEntry(id, root, "GuidesX", "folder");
    const notes = anEntry(id, root, "notes.txt", "file");
    await index.replaceFolder(id, root.id, [guides, guidesX, notes]);
    const deep = anEntry(id, guides, "deep", "folder");
    await index.replaceFolder(id, guides.id, [deep]);
    const setup = anEntry(id, deep, "setup.md", "file");
    await index.replaceFolder(id, deep.id, [setup]);
    const inX = anEntry(id, guidesX, "x.md", "file");
    await index.replaceFolder(id, guidesX.id, [inX]);

    expect(await index.entryAnywhere(setup.id)).toEqual({ ...setup, itemCount: null });
    expect(await index.entryAnywhere(randomUUID())).toBeUndefined();
    expect(
      (await index.entriesAnywhere([setup.id, notes.id, setup.id, randomUUID()]))
        .map(({ id: each }) => each)
        .toSorted(),
    ).toEqual([setup.id, notes.id].toSorted());
    expect(await index.entriesAnywhere([])).toEqual([]);
    expect((await index.idsBelow(id, guides.id)).toSorted()).toEqual(
      [deep.id, setup.id].toSorted(),
    );
    expect(await index.idsBelow(id, notes.id)).toEqual([]);
    expect(await index.idsBelow(other.id, guides.id)).toEqual([]);
    expect((await index.idsBelow(id, root.id)).toSorted()).toEqual(
      [guides.id, guidesX.id, notes.id, deep.id, setup.id, inX.id].toSorted(),
    );
  });

  it("totals the files below a folder, and finds the folders that hold nothing", async () => {
    const { id, root } = await aFilesSpace();
    const guides = anEntry(id, root, "Guides", "folder");
    const guidesX = anEntry(id, root, "GuidesX", "folder");
    await index.replaceFolder(id, root.id, [guides, guidesX]);
    const deep = anEntry(id, guides, "deep", "folder");
    const empty = anEntry(id, guides, "empty", "folder");
    const large = { ...anEntry(id, guides, "large.iso", "file"), size: 3_000_000_000 };
    await index.replaceFolder(id, guides.id, [deep, empty, large]);
    await index.replaceFolder(id, deep.id, [anEntry(id, deep, "setup.md", "file")]);
    await index.replaceFolder(id, guidesX.id, [anEntry(id, guidesX, "x.md", "file")]);

    expect(await index.totalsBelow(id, guides.id)).toEqual({ files: 2, bytes: 3_000_000_012 });
    expect(await index.totalsBelow(id, root.id)).toEqual({ files: 3, bytes: 3_000_000_024 });
    expect(await index.totalsBelow(id, empty.id)).toEqual({ files: 0, bytes: 0 });
    expect(await index.emptyFolders(id, guides.id)).toEqual([empty.id]);
    expect(await index.emptyFolders(id, empty.id)).toEqual([empty.id]);
    expect(await index.emptyFolders(id, guidesX.id)).toEqual([]);
  });

  it("finds names by the start of their words, punctuation splitting them, best first", async () => {
    const { id, root } = await aFilesSpace();
    const other = await aFilesSpace();
    const word = `zq${randomBytes(4).toString("hex")}`;
    const exact = anEntry(id, root, `${word}.md`, "file");
    const longer = anEntry(id, root, `brand-${word}ification-2024.pdf`, "file");
    const elsewhere = anEntry(other.id, other.root, `${word} notes.txt`, "file");
    await index.replaceFolder(id, root.id, [longer, exact]);
    await index.replaceFolder(other.id, other.root.id, [elsewhere]);

    const everywhere = await index.search([word], undefined, 50);
    const inOne = await index.search([word, "md"], id, 50);
    const byNumber = await index.search(["2024", word.slice(0, 4)], id, 50);

    expect(everywhere.map(({ name }) => name).toSorted()).toEqual(
      [exact.name, longer.name, elsewhere.name].toSorted(),
    );
    expect(inOne.map(({ id: each }) => each)).toEqual([exact.id]);
    expect(byNumber.map(({ id: each }) => each)).toEqual([longer.id]);
    expect(await index.search([`${word}x`], undefined, 50)).toEqual([]);
  });
});
