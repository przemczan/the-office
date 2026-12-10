import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Injectable, Module, type INestApplication } from "@nestjs/common";
import {
  filesSpaceBinItemSchema,
  filesSpaceBinLinkedCountsSchema,
  filesSpaceBinPageSchema,
  filesSpaceEntryPageSchema,
  filesSpaceEntryWhereaboutsSchema,
  filesSpaceFolderPageSchema,
  filesSpaceHistoryPageSchema,
  filesSpaceLinkedCountsSchema,
  filesSpaceLinkedFromSchema,
  filesSpaceSchema,
  type FilesSpace,
} from "@the-office/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { EventsModule } from "../../../../platform/events/events.module.js";
import { OfficeDataModule } from "../../../../platform/office-data/office-data.module.js";
import { TelemetryModule } from "../../../../platform/telemetry/telemetry.module.js";
import { EventStreamModule } from "../../../../platform/websocket/event-stream.module.js";
import { EngineModule, ScriptedEngine, ScriptedEngineModule } from "../../../engine/index.js";
import { FilesSpaceLinkedFrom } from "../../application/files-space-linked-from.js";
import { FilesModule } from "../../files.module.js";
import { FilesSpaceHistoryRepository } from "../../ports/files-space-history-repository.js";
import { FileKindsForTests } from "../../ports/files-ports.fixtures.js";
import { ProjectFolders } from "../../ports/project-folders.js";
import { ProjectNamesForTests } from "../../ports/project-spaces.fixtures.js";
import { SessionPeople } from "../../ports/session-people.js";
import {
  AttachmentContentsForTests,
  RoleAuthoritiesForTests,
  WorkPlacesForTests,
  WorkWorktreesForTests,
} from "../../ports/work-places.fixtures.js";

@Injectable()
class NoProjectFolders extends ProjectFolders {
  list(): Promise<readonly { readonly name: string; readonly path: string }[]> {
    return Promise.resolve([]);
  }
}

@Injectable()
class JudgedFileKinds extends FileKindsForTests {}

@Injectable()
class NobodyInSessions extends SessionPeople {
  personInSession(): Promise<undefined> {
    return Promise.resolve(undefined);
  }

  askedByInSession(): Promise<undefined> {
    return Promise.resolve(undefined);
  }

  threadInSession(): Promise<undefined> {
    return Promise.resolve(undefined);
  }

  taskInSession(): Promise<undefined> {
    return Promise.resolve(undefined);
  }

  initiativeInSession(): Promise<undefined> {
    return Promise.resolve(undefined);
  }
}

/** What the composition root binds Files' ports to, as stand-ins. */
@Module({
  providers: [
    NoProjectFolders,
    JudgedFileKinds,
    NobodyInSessions,
    ProjectNamesForTests,
    WorkPlacesForTests,
    WorkWorktreesForTests,
    AttachmentContentsForTests,
    RoleAuthoritiesForTests,
  ],
  exports: [
    NoProjectFolders,
    JudgedFileKinds,
    NobodyInSessions,
    ProjectNamesForTests,
    WorkPlacesForTests,
    WorkWorktreesForTests,
    AttachmentContentsForTests,
    RoleAuthoritiesForTests,
  ],
})
class FilesPortsForTests {}

let app: INestApplication;
let url: string;
let officeData: string;

beforeEach(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-files-space-bin-"));
  ({ app, url } = await startTestApplication({
    database: true,
    imports: [
      EventsModule,
      EventStreamModule,
      TelemetryModule,
      OfficeDataModule.forRoot(officeData),
      FilesModule.register({
        imports: [FilesPortsForTests],
        projectFolders: NoProjectFolders,
        projectNames: ProjectNamesForTests,
        fileKinds: JudgedFileKinds,
        sessionPeople: NobodyInSessions,
        workPlaces: WorkPlacesForTests,
        workWorktrees: WorkWorktreesForTests,
        attachmentContents: AttachmentContentsForTests,
        roleAuthorities: RoleAuthoritiesForTests,
      }),
    ],
    moduleOverrides: [
      { module: EngineModule, useModule: ScriptedEngineModule.register(new ScriptedEngine([])) },
    ],
  }));
});

afterEach(async () => {
  await app.close();
  await rm(officeData, { recursive: true, force: true });
});

function read(path: string): Promise<Response> {
  return fetch(`${url}/api${path}`);
}

function send(method: "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<Response> {
  return fetch(`${url}/api${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** A local-disk Files space in its default folder, by a name no other test uses. */
async function addDefault(): Promise<FilesSpace> {
  const response = await send("POST", "/files-spaces", {
    name: `Docs ${randomUUID()}`,
    storage: { kind: "local-disk", folder: null },
  });
  expect(response.status).toBe(201);
  return filesSpaceSchema.parse(await response.json());
}

function defaultFolderOf({ id }: FilesSpace): string {
  return join(officeData, "files", id);
}

/** A Files space holding `notes/a.txt` and `b.txt`, and the ids of its root's entries by name. */
async function aFilledFilesSpace(): Promise<{ filesSpace: FilesSpace; ids: Map<string, string> }> {
  const filesSpace = await addDefault();
  await mkdir(join(defaultFolderOf(filesSpace), "notes"), { recursive: true });
  await writeFile(join(defaultFolderOf(filesSpace), "notes", "a.txt"), "a");
  await writeFile(join(defaultFolderOf(filesSpace), "b.txt"), "b");
  const root = filesSpaceFolderPageSchema.parse(
    await (await read(`/files-spaces/${filesSpace.id}/folders/root`)).json(),
  );
  return { filesSpace, ids: new Map(root.entries.map(({ name, id }) => [name, id])) };
}

async function deleteIntoBin(filesSpace: FilesSpace, entryId: string | undefined) {
  const response = await send("POST", `/files-spaces/${filesSpace.id}/bin`, { entryId });
  expect(response.status).toBe(201);
  return filesSpaceBinItemSchema.parse(await response.json());
}

async function binOf(filesSpace: FilesSpace, query = "") {
  const response = await read(`/files-spaces/${filesSpace.id}/bin${query}`);
  expect(response.status).toBe(200);
  return filesSpaceBinPageSchema.parse(await response.json());
}

describe("the bin's routes", () => {
  it("lists what was deleted, narrowed by folder, and answers a file's page", async () => {
    const { filesSpace, ids } = await aFilledFilesSpace();
    const notes = await deleteIntoBin(filesSpace, ids.get("notes"));
    await deleteIntoBin(filesSpace, ids.get("b.txt"));

    const all = await binOf(filesSpace);
    const restored = await send(
      "POST",
      `/files-spaces/${filesSpace.id}/bin/${notes.id}/restore`,
      {},
    );
    const page = filesSpaceEntryPageSchema.parse(
      await (await read(`/files-spaces/${filesSpace.id}/entries/${ids.get("notes")}`)).json(),
    );

    expect(all.total).toBe(2);
    expect(all.rows.map(({ wasAt }) => wasAt).toSorted()).toEqual(["b.txt", "notes"]);
    expect(all.rows[0]).toMatchObject({ reason: "deleted", by: "the user Ann Lee" });
    expect(restored.status).toBe(200);
    expect(page).toMatchObject({ entry: { path: "notes", kind: "folder" }, versions: [] });
    expect((await binOf(filesSpace, `?folderId=${ids.get("notes")}`)).total).toBe(0);
    expect((await read(`/files-spaces/${filesSpace.id}/bin?after=nonsense`)).status).toBe(422);
  });

  it("answers where an entry is linked from, merging what each module that links answers", async () => {
    const { filesSpace, ids } = await aFilledFilesSpace();
    const path = `/files-spaces/${filesSpace.id}/entries/${ids.get("b.txt")}/linked-from`;

    const none = await read(path);
    expect(none.status).toBe(200);
    expect(filesSpaceLinkedFromSchema.parse(await none.json())).toEqual({ places: [], total: 0 });

    const seen: string[] = [];
    const registry = app.get(FilesSpaceLinkedFrom);
    const at = new Date("2003-04-05T10:00:00Z");
    registry.add("work", {
      linkedFrom: (entryId) => {
        seen.push(entryId);
        return Promise.resolve({
          places: [
            {
              kind: "task",
              id: "t1",
              title: "A Task",
              as: "attachment",
              by: "the user Ann Lee",
              at,
            },
          ],
          total: 3,
        });
      },
      placesLinking: () => Promise.resolve([]),
    });
    registry.add("conversations", {
      linkedFrom: () =>
        Promise.resolve({
          places: [
            { kind: "thread", id: "th1", title: "A Thread", as: "mention", by: "the user Bo", at },
          ],
          total: 1,
        }),
      placesLinking: () => Promise.resolve([]),
    });

    const merged = filesSpaceLinkedFromSchema.parse(await (await read(path)).json());
    expect(merged).toEqual({
      places: [
        {
          kind: "task",
          id: "t1",
          title: "A Task",
          as: "attachment",
          by: "the user Ann Lee",
          at: at.toISOString(),
        },
        {
          kind: "thread",
          id: "th1",
          title: "A Thread",
          as: "mention",
          by: "the user Bo",
          at: at.toISOString(),
        },
      ],
      total: 4,
    });
    expect(seen).toEqual([ids.get("b.txt")]);
    expect(
      (await read(`/files-spaces/${filesSpace.id}/entries/${randomUUID()}/linked-from`)).status,
    ).toBe(404);
    expect(
      (await read(`/files-spaces/${randomUUID()}/entries/${randomUUID()}/linked-from`)).status,
    ).toBe(404);
  });

  it("counts the places linking entries and what is below them, and what the bin keeps", async () => {
    const { filesSpace, ids } = await aFilledFilesSpace();
    const notes = filesSpaceFolderPageSchema.parse(
      await (await read(`/files-spaces/${filesSpace.id}/folders/${ids.get("notes")}`)).json(),
    );
    const aTxt = notes.entries[0]?.id ?? "";
    const linking = new Map<string, { kind: "task" | "thread"; id: string }[]>([
      [ids.get("b.txt") ?? "", [{ kind: "task", id: "t1" }]],
      [
        aTxt,
        [
          { kind: "task", id: "t1" },
          { kind: "thread", id: "th1" },
        ],
      ],
    ]);
    const asked: string[][] = [];
    app.get(FilesSpaceLinkedFrom).add("work", {
      linkedFrom: () => Promise.resolve({ places: [], total: 0 }),
      placesLinking: (entryIds) => {
        asked.push([...entryIds]);
        return Promise.resolve(
          entryIds.flatMap((entryId) =>
            (linking.get(entryId) ?? []).map((place) => ({ entryId, place })),
          ),
        );
      },
    });
    const countsOf = async (query: string) => {
      const response = await read(`/files-spaces/${filesSpace.id}/linked-counts${query}`);
      expect(response.status).toBe(200);
      return filesSpaceLinkedCountsSchema.parse(await response.json());
    };

    expect(await countsOf(`?entries=${ids.get("notes")},${ids.get("b.txt")}&below=true`)).toEqual({
      entries: [
        { entryId: ids.get("notes"), places: 0 },
        { entryId: ids.get("b.txt"), places: 1 },
      ],
      total: 2,
    });
    expect(asked[0]?.toSorted()).toEqual([ids.get("notes"), aTxt, ids.get("b.txt")].toSorted());
    expect(await countsOf(`?entries=${ids.get("notes")},${ids.get("b.txt")}`)).toEqual({
      entries: [
        { entryId: ids.get("notes"), places: 0 },
        { entryId: ids.get("b.txt"), places: 1 },
      ],
      total: 1,
    });
    expect(asked[1]?.toSorted()).toEqual([ids.get("notes"), ids.get("b.txt")].toSorted());
    expect(
      (await read(`/files-spaces/${filesSpace.id}/linked-counts?entries=${randomUUID()}`)).status,
    ).toBe(404);
    expect((await read(`/files-spaces/${filesSpace.id}/linked-counts`)).status).toBe(400);

    const notesItem = await deleteIntoBin(filesSpace, ids.get("notes"));
    const bItem = await deleteIntoBin(filesSpace, ids.get("b.txt"));
    const binCountsOf = async (query: string) => {
      const response = await read(`/files-spaces/${filesSpace.id}/bin/linked-counts${query}`);
      expect(response.status).toBe(200);
      return filesSpaceBinLinkedCountsSchema.parse(await response.json());
    };

    expect(await binCountsOf(`?binItems=${notesItem.id}`)).toEqual({ total: 2 });
    expect(await binCountsOf(`?binItems=${bItem.id}`)).toEqual({ total: 1 });
    expect(await binCountsOf("")).toEqual({ total: 2 });
    expect(
      (await read(`/files-spaces/${filesSpace.id}/bin/linked-counts?binItems=${randomUUID()}`))
        .status,
    ).toBe(404);
  });

  it("finds by name in the bin, any case, and names who it was deleted for", async () => {
    const { filesSpace, ids } = await aFilledFilesSpace();
    await deleteIntoBin(filesSpace, ids.get("notes"));
    await deleteIntoBin(filesSpace, ids.get("b.txt"));

    const found = await binOf(filesSpace, "?name=B.TX");

    expect(found.total).toBe(1);
    expect(found.rows).toEqual([expect.objectContaining({ name: "b.txt", askedBy: null })]);
    expect((await binOf(filesSpace, "?name=%25")).total).toBe(0);
    expect((await binOf(filesSpace, `?name=TXT&entryId=${ids.get("notes")}`)).total).toBe(0);
    expect((await binOf(filesSpace, `?name=NOT&entryId=${ids.get("notes")}`)).total).toBe(1);
  });

  it("answers where a file or folder is now: there, in a bin, below a deleted folder, or gone", async () => {
    const { filesSpace, ids } = await aFilledFilesSpace();
    const notes = filesSpaceFolderPageSchema.parse(
      await (await read(`/files-spaces/${filesSpace.id}/folders/${ids.get("notes")}`)).json(),
    );
    const aTxt = notes.entries[0]?.id ?? "";
    const whereIs = async (entryId: string | undefined) => {
      const response = await read(`/files-space-entries/${entryId}`);
      expect(response.status).toBe(200);
      return filesSpaceEntryWhereaboutsSchema.parse(await response.json());
    };

    expect(await whereIs(ids.get("b.txt"))).toMatchObject({
      state: "there",
      filesSpaceId: filesSpace.id,
      entry: { path: "b.txt", kind: "file" },
    });

    const item = await deleteIntoBin(filesSpace, ids.get("notes"));

    expect(await whereIs(ids.get("notes"))).toEqual({
      state: "in-bin",
      filesSpaceId: filesSpace.id,
      binItemId: item.id,
      kind: "folder",
      name: "notes",
      wasAt: "notes",
      deleteForGoodAt: item.deleteForGoodAt,
    });
    expect(await whereIs(aTxt)).toMatchObject({
      state: "in-bin",
      binItemId: item.id,
      kind: "file",
      name: "a.txt",
      wasAt: "notes/a.txt",
    });
    expect(await whereIs(randomUUID())).toEqual({ state: "gone" });
    expect((await read("/files-space-entries/not-an-id")).status).toBe(400);
    expect((await read("/files-space-entries/search?q=b")).status).toBe(200);
  });

  it("names the folders a change was in, in History", async () => {
    const { filesSpace, ids } = await aFilledFilesSpace();
    const root = filesSpaceFolderPageSchema.parse(
      await (await read(`/files-spaces/${filesSpace.id}/folders/root`)).json(),
    );
    await deleteIntoBin(filesSpace, ids.get("b.txt"));
    const kept = app.get(FilesSpaceHistoryRepository);
    const older = {
      filesSpaceId: filesSpace.id,
      entryId: null,
      path: null,
      toPath: null,
      madeBy: { author: { kind: "office" }, askedBy: null },
      at: new Date(),
    } as const;
    await kept.add({ ...older, change: "rename", detail: null });
    await kept.add({
      ...older,
      change: "storage-changed",
      detail: { toStorageKind: "smb", folderId: "not-an-id", toFolderId: 7 },
    });
    await kept.add({ ...older, change: "storage-changed", detail: { toStorageKind: "floppy" } });

    const history = filesSpaceHistoryPageSchema.parse(
      await (await read(`/files-spaces/${filesSpace.id}/history`)).json(),
    );
    const noPlaces = { folderId: null, toFolderId: null, toFilesSpaceId: null };

    expect(history.rows.map(({ change }) => change)).toEqual([
      "storage-changed",
      "storage-changed",
      "rename",
      "delete",
    ]);
    expect(history.rows[0]).toMatchObject({ ...noPlaces, toStorageKind: null });
    expect(history.rows[1]).toMatchObject({ ...noPlaces, toStorageKind: "smb" });
    expect(history.rows[2]).toMatchObject({ ...noPlaces, toStorageKind: null });
    expect(history.rows[3]).toMatchObject({
      change: "delete",
      path: "b.txt",
      folderId: root.folder.id,
      toFolderId: null,
      toFilesSpaceId: null,
      toStorageKind: null,
    });
  });

  it("deletes chosen items for good, then empties the bin, on the disk too", async () => {
    const { filesSpace, ids } = await aFilledFilesSpace();
    const notes = await deleteIntoBin(filesSpace, ids.get("notes"));
    const b = await deleteIntoBin(filesSpace, ids.get("b.txt"));
    const binFolder = join(defaultFolderOf(filesSpace), ".office", "bin");

    const deleted = await send("POST", `/files-spaces/${filesSpace.id}/bin/deletions`, {
      binItemIds: [notes.id],
    });

    expect(deleted.status).toBe(204);
    expect(await readdir(binFolder)).toEqual([b.id]);
    expect((await binOf(filesSpace)).rows.map(({ id }) => id)).toEqual([b.id]);

    const emptied = await send("DELETE", `/files-spaces/${filesSpace.id}/bin`);

    expect(emptied.status).toBe(204);
    expect(await readdir(binFolder)).toEqual([]);
    expect(await binOf(filesSpace)).toEqual({ rows: [], next: null, total: 0 });
    expect(
      (await send("POST", `/files-spaces/${filesSpace.id}/bin/deletions`, { binItemIds: [b.id] }))
        .status,
    ).toBe(404);
  });
});
