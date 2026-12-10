import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Injectable, Module, type INestApplication } from "@nestjs/common";
import {
  filesSpaceFolderPageSchema,
  filesSpaceSchema,
  filesSpaceUploadSchema,
  filesSpaceWrittenSchema,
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
  officeData = await mkdtemp(join(tmpdir(), "office-files-uploads-"));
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

function call(method: string, path: string, body?: unknown): Promise<Response> {
  return fetch(`${url}/api${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function sendPart(path: string, bytes: string): Promise<Response> {
  return fetch(`${url}/api${path}`, {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream" },
    body: bytes,
  });
}

async function addDefault(): Promise<FilesSpace> {
  const response = await call("POST", "/files-spaces", {
    name: `Docs ${randomUUID()}`,
    storage: { kind: "local-disk", folder: null },
  });
  expect(response.status).toBe(201);
  return filesSpaceSchema.parse(await response.json());
}

describe("the upload routes", () => {
  it("begin, send a part, read it back, and complete: the file shows only then", async () => {
    const filesSpace = await addDefault();
    const folder = join(officeData, "files", filesSpace.id);
    const uploads = `/files-spaces/${filesSpace.id}/uploads`;

    const begun = await call("POST", uploads, { folderId: null, name: "notes.txt", size: 5 });
    expect(begun.status).toBe(201);
    const upload = filesSpaceUploadSchema.parse(await begun.json());
    expect(upload).toMatchObject({ path: "notes.txt", partCount: 1, partsReceived: 0 });

    expect((await sendPart(`${uploads}/${upload.id}/parts/1`, "hello")).status).toBe(200);
    const read = filesSpaceUploadSchema.parse(
      await (await call("GET", `${uploads}/${upload.id}`)).json(),
    );
    expect(read.partsReceived).toBe(1);
    expect(await readdir(folder)).toEqual([".office"]);
    const root = filesSpaceFolderPageSchema.parse(
      await (await call("GET", `/files-spaces/${filesSpace.id}/folders/root`)).json(),
    );
    expect(root.entries).toEqual([]);

    const completed = await call("POST", `${uploads}/${upload.id}/complete`, {});
    expect(completed.status).toBe(201);
    const { entry } = filesSpaceWrittenSchema.parse(await completed.json());
    expect(entry).toMatchObject({ name: "notes.txt", kind: "file", size: 5 });
    expect(await readFile(join(folder, "notes.txt"), "utf8")).toBe("hello");
    expect((await call("GET", `${uploads}/${upload.id}`)).status).toBe(404);
  });

  it("refuses a name already there with 409, and drops a cancelled upload", async () => {
    const filesSpace = await addDefault();
    const uploads = `/files-spaces/${filesSpace.id}/uploads`;
    const first = filesSpaceUploadSchema.parse(
      await (await call("POST", uploads, { folderId: null, name: "a.txt", size: 1 })).json(),
    );
    await sendPart(`${uploads}/${first.id}/parts/1`, "a");
    await call("POST", `${uploads}/${first.id}/complete`, {});

    const clash = await call("POST", uploads, { folderId: null, name: "A.txt", size: 1 });
    expect(clash.status).toBe(409);
    expect(await clash.json()).toMatchObject({ kind: "name-already-there", path: "a.txt" });

    const second = filesSpaceUploadSchema.parse(
      await (
        await call("POST", uploads, { folderId: null, name: "b.txt", size: 1, onClash: "ask" })
      ).json(),
    );
    expect((await call("DELETE", `${uploads}/${second.id}`)).status).toBe(204);
    expect((await call("GET", `${uploads}/${second.id}`)).status).toBe(404);
    expect(await readdir(join(officeData, "files", filesSpace.id, ".office", "uploads"))).toEqual(
      [],
    );
  });
});
