import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Injectable, Module, type INestApplication } from "@nestjs/common";
import {
  filesSpaceFolderPageSchema,
  filesSpaceHistoryPageSchema,
  filesSpaceLinkListSchema,
  filesSpaceSchema,
  filesSpaceSearchResultsSchema,
  type FilesSpace,
} from "@the-office/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { EventsModule } from "../../../../platform/events/events.module.js";
import { OfficeDataModule } from "../../../../platform/office-data/office-data.module.js";
import { TelemetryModule } from "../../../../platform/telemetry/telemetry.module.js";
import { OfficeTestInstanceModule } from "../../../../platform/test-instance/office-test-instance.module.js";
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
  officeData = await mkdtemp(join(tmpdir(), "office-files-spaces-"));
  await start({ testInstance: false });
});

/** Starts the service on `officeData`, as a test instance of The Office or not. */
async function start({ testInstance }: { readonly testInstance: boolean }): Promise<void> {
  ({ app, url } = await startTestApplication({
    database: true,
    imports: [
      EventsModule,
      EventStreamModule,
      TelemetryModule,
      OfficeDataModule.forRoot(officeData),
      OfficeTestInstanceModule.forRoot(testInstance),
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
}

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

describe("POST /api/files-spaces", () => {
  it("adds a local-disk Files space in its default folder and lists it", async () => {
    const filesSpace = await addDefault();

    expect(filesSpace).toMatchObject({
      storage: { kind: "local-disk", folder: null },
      credentials: {},
      unreachable: null,
      copy: null,
      projectSpaces: [],
    });
    const listed = (await (await read("/files-spaces")).json()) as FilesSpace[];
    expect(listed).toContainEqual(filesSpace);
    expect(await (await read(`/files-spaces/${filesSpace.id}`)).json()).toEqual(filesSpace);
  });

  it("refuses a relative folder, 422 with every reason, keeping nothing", async () => {
    const name = `Relative ${randomUUID()}`;

    const response = await send("POST", "/files-spaces", {
      name,
      storage: { kind: "local-disk", folder: "relative/docs" },
    });

    expect(response.status).toBe(422);
    const body = (await response.json()) as { reasons: string[] };
    expect(body.reasons.length).toBeGreaterThan(0);
    const listed = (await (await read("/files-spaces")).json()) as FilesSpace[];
    expect(listed.map((each) => each.name)).not.toContain(name);
  });
});

describe("POST /api/files-spaces in a test instance of The Office", () => {
  let outside: string;

  beforeEach(async () => {
    outside = await mkdtemp(join(tmpdir(), "office-files-outside-"));
    await app.close();
    await start({ testInstance: true });
  });

  afterEach(async () => {
    await rm(outside, { recursive: true, force: true });
  });

  it("refuses a named folder outside its data directory, naming OFFICE_TEST_INSTANCE", async () => {
    const response = await send("POST", "/files-spaces", {
      name: `Outside ${randomUUID()}`,
      storage: { kind: "local-disk", folder: outside },
    });

    expect(response.status).toBe(422);
    const body = (await response.json()) as { reasons: string[] };
    expect(body.reasons).toEqual([
      "A test instance of The Office (OFFICE_TEST_INSTANCE) doesn't save a local-disk Files space outside its own data directory.",
    ]);
  });

  it("adds one in its default folder, under its data directory", async () => {
    const filesSpace = await addDefault();

    expect(filesSpace.storage).toEqual({ kind: "local-disk", folder: null });
  });
});

describe("GET /api/files-spaces/:id", () => {
  it("answers 404 for a Files space there isn't", async () => {
    const response = await read(`/files-spaces/${randomUUID()}`);

    expect(response.status).toBe(404);
  });
});

describe("a folder, Rescan and search", () => {
  it("lists the root folder, and finds a file written outside The Office once rescanned", async () => {
    const filesSpace = await addDefault();
    const word = `report${randomUUID().slice(0, 8)}`;
    await mkdir(join(defaultFolderOf(filesSpace), "notes"), { recursive: true });
    await writeFile(join(defaultFolderOf(filesSpace), "notes", `${word}.txt`), "written outside");

    const root = filesSpaceFolderPageSchema.parse(
      await (await read(`/files-spaces/${filesSpace.id}/folders/root`)).json(),
    );
    const rescanned = await send("POST", `/files-spaces/${filesSpace.id}/rescan`);
    const found = filesSpaceSearchResultsSchema.parse(
      await (
        await fetch(`${url}/api/files-space-entries/search?q=${word}&filesSpaceId=${filesSpace.id}`)
      ).json(),
    );

    expect(root.folder).toMatchObject({ path: "", kind: "folder" });
    expect(root.ancestors).toEqual([]);
    expect(root.entries.map(({ name }) => name)).toEqual(["notes"]);
    expect(rescanned.status).toBe(200);
    expect(found).toEqual([
      {
        filesSpaceName: filesSpace.name,
        entry: expect.objectContaining({ path: `notes/${word}.txt`, kind: "file" }) as unknown,
      },
    ]);
    const notes = root.entries[0];
    const page = filesSpaceFolderPageSchema.parse(
      await (await read(`/files-spaces/${filesSpace.id}/folders/${notes?.id}`)).json(),
    );
    expect(page.ancestors.map(({ id }) => id)).toEqual([root.folder.id]);
    expect(page.entries.map(({ name }) => name)).toEqual([`${word}.txt`]);
  });
});

describe("GET /api/files-space-entries?ids=", () => {
  it("answers each link's state by its address, in the order asked", async () => {
    const filesSpace = await addDefault();
    await mkdir(join(defaultFolderOf(filesSpace), "notes"), { recursive: true });
    await writeFile(join(defaultFolderOf(filesSpace), "notes", "a.txt"), "a");
    const root = filesSpaceFolderPageSchema.parse(
      await (await read(`/files-spaces/${filesSpace.id}/folders/root`)).json(),
    );
    const notes = root.entries[0];
    const gone = randomUUID();
    const removedSpace = randomUUID();
    const ids = [
      `${filesSpace.id}:${gone}`,
      `${filesSpace.id}:${notes?.id}`,
      `${removedSpace}:${gone}`,
    ].join(",");

    const response = await read(`/files-space-entries?ids=${ids}`);

    expect(response.status).toBe(200);
    expect(filesSpaceLinkListSchema.parse(await response.json())).toEqual([
      { filesSpaceId: filesSpace.id, entryId: gone, link: { state: "gone", name: null } },
      {
        filesSpaceId: filesSpace.id,
        entryId: notes?.id,
        link: {
          state: "there",
          filesSpaceName: filesSpace.name,
          entry: expect.objectContaining({ name: "notes", kind: "folder" }) as unknown,
        },
      },
      { filesSpaceId: removedSpace, entryId: gone, link: { state: "files-space-removed" } },
    ]);
  });

  it("refuses an address that isn't two ids, 400", async () => {
    expect((await read("/files-space-entries?ids=not-an-address")).status).toBe(400);
  });
});

describe("POST /api/files-spaces/:id/connection-check", () => {
  it("answers the Files space, reachable", async () => {
    const filesSpace = await addDefault();

    const response = await send("POST", `/files-spaces/${filesSpace.id}/connection-check`);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id: filesSpace.id, unreachable: null });
  });
});

describe("DELETE /api/files-spaces/:id", () => {
  it("forgets the Files space and leaves its files on the disk", async () => {
    const filesSpace = await addDefault();
    await writeFile(join(defaultFolderOf(filesSpace), "keep.txt"), "kept");

    const response = await send("DELETE", `/files-spaces/${filesSpace.id}`);

    expect(response.status).toBe(204);
    expect((await read(`/files-spaces/${filesSpace.id}`)).status).toBe(404);
    expect(await readFile(join(defaultFolderOf(filesSpace), "keep.txt"), "utf8")).toBe("kept");
  });
});

describe("GET /api/files-spaces/:id/history", () => {
  it("answers the changes newest first, narrowed to a folder, and the Files space's rename", async () => {
    const filesSpace = await addDefault();
    const made = await send("POST", `/files-spaces/${filesSpace.id}/folders`, {
      folderId: null,
      name: "Plans",
    });
    expect(made.status).toBe(201);
    const { entry: plans } = (await made.json()) as { entry: { id: string } };
    const written = await send("POST", `/files-spaces/${filesSpace.id}/files`, {
      folderId: plans.id,
      name: "plan.md",
      content: "# Plan",
    });
    expect(written.status).toBe(200);
    const renamed = await send("PUT", `/files-spaces/${filesSpace.id}/name`, {
      name: `Handbook ${randomUUID()}`,
    });
    expect(renamed.status).toBe(200);

    const whole = filesSpaceHistoryPageSchema.parse(
      await (await read(`/files-spaces/${filesSpace.id}/history`)).json(),
    );
    const ofPlans = filesSpaceHistoryPageSchema.parse(
      await (await read(`/files-spaces/${filesSpace.id}/history?folderId=${plans.id}`)).json(),
    );

    expect(whole.rows.map(({ change, path }) => [change, path])).toEqual([
      ["rename", null],
      ["write", "Plans/plan.md"],
      ["new-folder", "Plans"],
    ]);
    expect(whole).toMatchObject({ next: null, total: 3 });
    expect(whole.rows[0]?.by).toMatch(/^the user /);
    expect(ofPlans.rows.map(({ change }) => change)).toEqual(["write", "new-folder"]);
    expect(
      (
        await read(
          `/files-spaces/${filesSpace.id}/history?folderId=${plans.id}&entryId=${plans.id}`,
        )
      ).status,
    ).toBe(400);
  });
});
