import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Injectable, Module, type INestApplication } from "@nestjs/common";
import {
  filesSpaceBinItemSchema,
  filesSpaceBinPageSchema,
  filesSpaceEntryPageSchema,
  filesSpaceFolderPageSchema,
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
import { FilesModule } from "../../files.module.js";
import { FileKindsForTests } from "../../ports/files-ports.fixtures.js";
import { ProjectFolders } from "../../ports/project-folders.js";
import { SessionPeople } from "../../ports/session-people.js";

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
  providers: [NoProjectFolders, JudgedFileKinds, NobodyInSessions],
  exports: [NoProjectFolders, JudgedFileKinds, NobodyInSessions],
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
        fileKinds: JudgedFileKinds,
        sessionPeople: NobodyInSessions,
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
