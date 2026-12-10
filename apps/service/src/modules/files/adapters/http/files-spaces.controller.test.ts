import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Injectable, Module, type INestApplication } from "@nestjs/common";
import {
  FILES_SPACE_COPIED_WORDS,
  filesSpaceFolderPageSchema,
  filesSpaceHistoryPageSchema,
  filesSpaceLinkListSchema,
  filesSpaceSchema,
  filesSpaceSearchResultsSchema,
  type FilesSpace,
} from "@the-office/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import type { DomainEvent } from "../../../../platform/events/domain-event.js";
import { EventBus } from "../../../../platform/events/event-bus.js";
import { EventsModule } from "../../../../platform/events/events.module.js";
import { OfficeDataModule } from "../../../../platform/office-data/office-data.module.js";
import { TelemetryModule } from "../../../../platform/telemetry/telemetry.module.js";
import { OfficeTestInstanceModule } from "../../../../platform/test-instance/office-test-instance.module.js";
import { EventStreamModule } from "../../../../platform/websocket/event-stream.module.js";
import { WebEventForwarding } from "../../../../platform/websocket/web-event-forwarding.js";
import { EngineModule, ScriptedEngine, ScriptedEngineModule } from "../../../engine/index.js";
import { StorageFailure } from "../../domain/storage-failure.js";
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
import { ConnectedStorageMakers } from "../storage-adapters/storage-adapters-by-kind.js";
import { ConnectedStorageMakersForTests } from "../storage-adapters/storage-adapters-by-kind.fixtures.js";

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
let makers: ConnectedStorageMakersForTests;
/** Every domain event published since the service started. */
let published: DomainEvent[];

beforeEach(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-files-spaces-"));
  await start({ testInstance: false });
});

/** Starts the service on `officeData`, as a test instance of The Office or not. */
async function start({ testInstance }: { readonly testInstance: boolean }): Promise<void> {
  makers = new ConnectedStorageMakersForTests();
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
    overrides: [{ provide: ConnectedStorageMakers, useValue: makers }],
    moduleOverrides: [
      { module: EngineModule, useModule: ScriptedEngineModule.register(new ScriptedEngine([])) },
    ],
  }));
  published = [];
  app.get(EventBus).subscribeToEveryEvent((event) => {
    published.push(event);
  });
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
      lastCopy: null,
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

/** An S3-compatible storage on a bucket no other test uses, with its secret access key. */
function s3Storage(secretAccessKey?: string) {
  return {
    kind: "s3-compatible",
    endpoint: "https://s3.example.com",
    region: "eu-central-1",
    bucket: `files-${randomUUID()}`,
    pathStyle: true,
    accessKeyId: "AKIAEXAMPLE",
    rootFolder: "team",
    ...(secretAccessKey !== undefined && { secretAccessKey }),
  } as const;
}

/** An SMB storage on a share no other test uses, with its password. */
function smbStorage(password?: string) {
  return {
    kind: "smb",
    server: "nas.example.com",
    share: `files-${randomUUID()}`,
    domain: "OFFICE",
    userName: "office",
    rootFolder: "",
    ...(password !== undefined && { password }),
  } as const;
}

/** The events published so far, and as the web receives them, as one text. */
function eventsSerialised(): string {
  const forwarding = app.get(WebEventForwarding);
  return JSON.stringify([published, published.map((event) => forwarding.toWebEvent(event))]);
}

describe("S3-compatible and SMB Files spaces", () => {
  const SECRET = "wJalrXUtnFEMI-K7MDENG-bPxRfiCY";

  async function addS3(): Promise<FilesSpace> {
    const response = await send("POST", "/files-spaces", {
      name: `Bucket ${randomUUID()}`,
      storage: s3Storage(SECRET),
    });
    expect(response.status).toBe(201);
    return filesSpaceSchema.parse(await response.json());
  }

  it("adds an S3-compatible Files space, its secret access key handed to the adapter and shown only as set", async () => {
    const storage = s3Storage(SECRET);
    const response = await send("POST", "/files-spaces", {
      name: `Bucket ${randomUUID()}`,
      storage,
    });

    expect(response.status).toBe(201);
    const text = await response.text();
    const filesSpace = filesSpaceSchema.parse(JSON.parse(text));
    expect(filesSpace).toMatchObject({
      storage: { kind: "s3-compatible", bucket: storage.bucket, rootFolder: "team" },
      credentials: { secretAccessKey: { set: true } },
      unreachable: null,
    });
    expect(text).not.toContain(SECRET);
    expect(makers.made.map(({ kind, options }) => [kind, options])).toEqual([
      [
        "s3-compatible",
        expect.objectContaining({ bucket: storage.bucket, secretAccessKey: SECRET }),
      ],
    ]);
    expect(makers.made[0]?.storage.things.get(".office")?.kind).toBe("folder");

    const listed = await (await read("/files-spaces")).text();
    expect(listed).toContain(filesSpace.id);
    expect(listed).not.toContain(SECRET);
    const one = await (await read(`/files-spaces/${filesSpace.id}`)).text();
    expect(JSON.parse(one)).toEqual(filesSpace);
    expect(one).not.toContain(SECRET);
    expect(published.map((event) => event.constructor.name)).toContain("FilesSpaceAdded");
    expect(eventsSerialised()).not.toContain(SECRET);
  });

  it("adds an SMB Files space, its password handed to the adapter and shown only as set", async () => {
    const storage = smbStorage(SECRET);
    const response = await send("POST", "/files-spaces", {
      name: `Share ${randomUUID()}`,
      storage,
    });

    expect(response.status).toBe(201);
    const text = await response.text();
    expect(filesSpaceSchema.parse(JSON.parse(text))).toMatchObject({
      storage: { kind: "smb", share: storage.share, userName: "office" },
      credentials: { password: { set: true } },
    });
    expect(text).not.toContain(SECRET);
    expect(makers.made.map(({ kind, options }) => [kind, options])).toEqual([
      ["smb", expect.objectContaining({ share: storage.share, password: SECRET, rootPath: "" })],
    ]);
    expect(eventsSerialised()).not.toContain(SECRET);
  });

  it("refuses the add with the storage's error, its credential masked, keeping nothing", async () => {
    makers.prepare = (storage) => {
      storage.fail = StorageFailure.credentialsRefused(`Signature does not match for ${SECRET}`);
    };
    const name = `Bucket ${randomUUID()}`;

    const response = await send("POST", "/files-spaces", { name, storage: s3Storage(SECRET) });

    expect(response.status).toBe(422);
    const text = await response.text();
    expect(JSON.parse(text)).toMatchObject({
      reasons: [`Signature does not match for [secret ${name} secret access key]`],
    });
    expect(text).not.toContain(SECRET);
    expect(makers.made[0]?.storage.destroyed).toBe(true);
    const listed = (await (await read("/files-spaces")).json()) as FilesSpace[];
    expect(listed.map((each) => each.name)).not.toContain(name);
  });

  it("answers a storage's error masked, and keeps it masked as the Files space's Unreachable error", async () => {
    const filesSpace = await addS3();
    const [made] = makers.made;
    if (made === undefined) throw new Error("No storage was made.");
    made.storage.fail = StorageFailure.credentialsRefused(`Access denied to key ${SECRET}`);

    const response = await send("POST", `/files-spaces/${filesSpace.id}/connection-check`);

    expect(response.status).toBe(502);
    const text = await response.text();
    expect(text).toContain(`[secret ${filesSpace.name} secret access key]`);
    expect(text).not.toContain(SECRET);
    const unreachable = await (await read(`/files-spaces/${filesSpace.id}`)).text();
    expect(filesSpaceSchema.parse(JSON.parse(unreachable)).unreachable?.error).toBe(
      `Access denied to key [secret ${filesSpace.name} secret access key]`,
    );
    expect(unreachable).not.toContain(SECRET);
    expect(published.map((event) => event.constructor.name)).toContain(
      "FilesSpaceBecameUnreachable",
    );
    expect(eventsSerialised()).not.toContain(SECRET);
  });
});

describe("PUT /api/files-spaces/:id/storage", () => {
  const FIRST = "first-secret-of-the-share";
  const SECOND = "second-secret-of-the-share";

  async function addSmb(): Promise<{
    filesSpace: FilesSpace;
    storage: ReturnType<typeof smbStorage>;
  }> {
    const storage = smbStorage();
    const response = await send("POST", "/files-spaces", {
      name: `Share ${randomUUID()}`,
      storage: { ...storage, password: FIRST },
    });
    expect(response.status).toBe(201);
    return { filesSpace: filesSpaceSchema.parse(await response.json()), storage };
  }

  it("changes the credentials and sign-in once the check passes with them, one left out or empty kept", async () => {
    const { filesSpace, storage } = await addSmb();
    const inUse = makers.made.at(-1);

    const changed = await send("PUT", `/files-spaces/${filesSpace.id}/storage`, {
      storage: { ...storage, userName: "ann", domain: "HOME", password: SECOND },
    });

    expect(changed.status).toBe(200);
    const text = await changed.text();
    expect(filesSpaceSchema.parse(JSON.parse(text))).toMatchObject({
      id: filesSpace.id,
      storage: { kind: "smb", userName: "ann", domain: "HOME", share: storage.share },
      credentials: { password: { set: true } },
      unreachable: null,
    });
    expect(text).not.toContain(SECOND);
    expect(makers.made.at(-1)?.options).toMatchObject({
      userName: "ann",
      domain: "HOME",
      password: SECOND,
    });
    expect(makers.made.at(-1)?.storage.calls[0]).toBe("list ");
    // The check ran on a connection of its own, leaving the one in use until the next call.
    expect(makers.made.at(-1)?.storage.destroyed).toBe(true);
    expect(inUse?.storage.destroyed).toBe(false);
    expect(published.map((event) => event.constructor.name)).toContain("FilesSpaceSignInChanged");
    const forwarding = app.get(WebEventForwarding);
    const signInChanged = published.filter(
      (event) => event.constructor.name === "FilesSpaceSignInChanged",
    );
    expect(signInChanged.map((event) => forwarding.toWebEvent(event))).toEqual([
      expect.objectContaining({ type: "files-space.changed", filesSpaceId: filesSpace.id }),
    ]);
    expect(eventsSerialised()).not.toContain(SECOND);
    expect(eventsSerialised()).not.toContain(FIRST);

    const leftOut = await send("PUT", `/files-spaces/${filesSpace.id}/storage`, {
      storage: { ...storage, userName: "bob", domain: "HOME" },
    });
    expect(leftOut.status).toBe(200);
    expect(makers.made.at(-1)?.options).toMatchObject({ userName: "bob", password: SECOND });

    const empty = await send("PUT", `/files-spaces/${filesSpace.id}/storage`, {
      storage: { ...storage, userName: "carol", domain: "HOME", password: "" },
    });
    expect(empty.status).toBe(200);
    expect(makers.made.at(-1)?.options).toMatchObject({ userName: "carol", password: SECOND });
    expect(
      filesSpaceSchema.parse(await (await read(`/files-spaces/${filesSpace.id}`)).json()),
    ).toMatchObject({
      storage: { userName: "carol" },
      credentials: { password: { set: true } },
    });

    const check = await send("POST", `/files-spaces/${filesSpace.id}/connection-check`);
    expect(check.status).toBe(200);
    expect(inUse?.storage.destroyed).toBe(true);
    expect(makers.made.at(-1)?.options).toMatchObject({ userName: "carol", password: SECOND });
    expect(makers.made.at(-1)?.storage.destroyed).toBe(false);
  });

  it("refuses with the storage's error, the credentials masked, keeping the ones saved", async () => {
    const { filesSpace, storage } = await addSmb();
    const inUse = makers.made.at(-1);
    const madeBefore = makers.made.length;
    makers.prepare = (made) => {
      made.fail = StorageFailure.credentialsRefused(`Logon failure: bad password ${SECOND}`);
    };

    const refused = await send("PUT", `/files-spaces/${filesSpace.id}/storage`, {
      storage: { ...storage, password: SECOND },
    });

    expect(refused.status).toBe(422);
    const text = await refused.text();
    expect(JSON.parse(text)).toMatchObject({
      reasons: [`Logon failure: bad password [secret ${filesSpace.name} password]`],
    });
    expect(text).not.toContain(SECOND);
    expect(makers.made.at(-1)?.storage.destroyed).toBe(true);
    expect(published.map((event) => event.constructor.name)).not.toContain(
      "FilesSpaceSignInChanged",
    );

    makers.prepare = () => undefined;
    const callsBefore = inUse?.storage.calls.length ?? 0;
    const check = await send("POST", `/files-spaces/${filesSpace.id}/connection-check`);
    expect(check.status).toBe(200);
    expect(makers.made).toHaveLength(madeBefore + 1);
    expect(inUse?.options).toMatchObject({ password: FIRST });
    expect(inUse?.storage.destroyed).toBe(false);
    expect(inUse?.storage.calls.length).toBeGreaterThan(callsBefore);
  });

  it("refuses a change of the storage or its root folder that doesn't say what happens to the files", async () => {
    const { filesSpace, storage } = await addSmb();
    const made = makers.made.length;

    for (const changed of [
      { ...storage, share: "elsewhere" },
      { ...storage, rootFolder: "team" },
    ]) {
      const response = await send("PUT", `/files-spaces/${filesSpace.id}/storage`, {
        storage: changed,
      });

      expect(response.status).toBe(422);
      expect(await response.json()).toMatchObject({
        reasons: ["Choose what happens to the files: Copy the files there, or Use what is there."],
      });
    }
    expect(makers.made).toHaveLength(made);
  });
});

async function filesSpaceRead(id: string): Promise<FilesSpace> {
  return filesSpaceSchema.parse(await (await read(`/files-spaces/${id}`)).json());
}

describe("Changing a local-disk Files space's folder", () => {
  let elsewhere: string;

  beforeEach(async () => {
    elsewhere = await mkdtemp(join(tmpdir(), "office-files-elsewhere-"));
  });

  afterEach(async () => {
    await rm(elsewhere, { recursive: true, force: true });
  });

  it("copies the files there and switches, the old folder keeping its files", async () => {
    const filesSpace = await addDefault();
    await writeFile(join(defaultFolderOf(filesSpace), "notes.txt"), "Hello");
    expect((await send("POST", `/files-spaces/${filesSpace.id}/rescan`)).status).toBe(200);

    const response = await send("PUT", `/files-spaces/${filesSpace.id}/storage`, {
      storage: { kind: "local-disk", folder: elsewhere },
      files: "copy",
    });

    expect(response.status).toBe(200);
    await expect
      .poll(async () => (await filesSpaceRead(filesSpace.id)).lastCopy?.end)
      .toBe("copied");
    expect(await filesSpaceRead(filesSpace.id)).toMatchObject({
      storage: { kind: "local-disk", folder: elsewhere },
      copy: null,
      lastCopy: { end: "copied", words: FILES_SPACE_COPIED_WORDS },
    });
    expect(await readFile(join(elsewhere, "notes.txt"), "utf8")).toBe("Hello");
    expect(await readFile(join(defaultFolderOf(filesSpace), "notes.txt"), "utf8")).toBe("Hello");
  });

  it("refuses to copy to a folder that isn't empty, naming what it holds", async () => {
    const filesSpace = await addDefault();
    await writeFile(join(elsewhere, "old.txt"), "Old");

    const response = await send("PUT", `/files-spaces/${filesSpace.id}/storage`, {
      storage: { kind: "local-disk", folder: elsewhere },
      files: "copy",
    });

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      reasons: [
        "The new storage isn't empty: it holds old.txt. Copy the files only to an empty place, or Use what is there.",
      ],
    });
    expect((await filesSpaceRead(filesSpace.id)).storage).toEqual({
      kind: "local-disk",
      folder: null,
    });
  });

  it("uses what is there at once", async () => {
    const filesSpace = await addDefault();
    await writeFile(join(elsewhere, "there.txt"), "There");

    const response = await send("PUT", `/files-spaces/${filesSpace.id}/storage`, {
      storage: { kind: "local-disk", folder: elsewhere },
      files: "use-what-is-there",
    });

    expect(response.status).toBe(200);
    expect(filesSpaceSchema.parse(await response.json())).toMatchObject({
      storage: { kind: "local-disk", folder: elsewhere },
      copy: null,
      lastCopy: null,
    });
    const root = (await (await read(`/files-spaces/${filesSpace.id}/folders/root`)).json()) as {
      entries: { name: string }[];
    };
    expect(root.entries.map(({ name }) => name)).toEqual(["there.txt"]);
  });
});

describe("POST /api/files-spaces/:id/copy/cancel", () => {
  it("refuses when the Files space isn't being copied", async () => {
    const filesSpace = await addDefault();

    const response = await send("POST", `/files-spaces/${filesSpace.id}/copy/cancel`);

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      reasons: [`${filesSpace.name} isn't being copied.`],
    });
  });
});
