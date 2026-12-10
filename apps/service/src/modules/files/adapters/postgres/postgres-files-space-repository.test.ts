import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import {
  addFilesSpace,
  changeSignIn,
  markUnreachable,
  type FilesSpace,
} from "../../domain/files-space.js";
import { StorageCredential, type StorageCredentials } from "../../domain/storage-credential.js";
import { filesSpaceEntries, filesSpaceHistory, projectSpaces } from "./files.schema.js";
import { PostgresFilesSpaceRepository } from "./postgres-files-space-repository.js";

let app: INestApplication;
let repository: PostgresFilesSpaceRepository;
let database: Database;

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [PostgresFilesSpaceRepository],
  }));
  repository = app.get(PostgresFilesSpaceRepository);
  database = app.get(DATABASE);
});

afterAll(async () => {
  await app.close();
});

const ANN = { kind: "user", user: { userId: "user-ann", name: "Ann Lee" } } as const;
const BY_ANN = { author: ANN, askedBy: null } as const;

function aFilesSpace(name: string): FilesSpace {
  return addFilesSpace(
    {
      id: randomUUID(),
      name,
      settings: {
        kind: "s3-compatible",
        endpoint: null,
        region: "eu-west-1",
        bucket: "docs",
        pathStyle: false,
        accessKeyId: "AKIA",
      },
      rootFolder: "team/",
      credentialsSet: ["secretAccessKey"],
    },
    { author: ANN, askedBy: null },
    new Date("2003-04-05T10:00:00Z"),
  ).filesSpace;
}

function secret(value: string): StorageCredentials {
  return { secretAccessKey: StorageCredential.of(value)! };
}

/** The credentials by field, their values revealed. */
function revealed(credentials: StorageCredentials): Record<string, string | undefined> {
  return Object.fromEntries(
    Object.entries(credentials).map(([field, credential]) => [field, credential?.reveal()]),
  );
}

describe("PostgresFilesSpaceRepository", () => {
  it("keeps a Files space with its credentials, changes it held, and forgets every row of it", async () => {
    const filesSpace = aFilesSpace(`Docs ${randomUUID()}`);
    await repository.add(filesSpace, secret("s3cr3t"));

    expect(await repository.get(filesSpace.id)).toEqual(filesSpace);
    expect(await repository.list()).toContainEqual(filesSpace);
    expect(revealed(await repository.credentials(filesSpace.id, "current"))).toEqual({
      secretAccessKey: "s3cr3t",
    });

    await repository.storeCredentials(filesSpace.id, "current", {
      secretAccessKey: StorageCredential.of(""),
    });
    await repository.storeCredentials(filesSpace.id, "new", secret("other"));
    expect(revealed(await repository.credentials(filesSpace.id, "current"))).toEqual({
      secretAccessKey: "s3cr3t",
    });
    expect(revealed(await repository.credentials(filesSpace.id, "new"))).toEqual({
      secretAccessKey: "other",
    });

    const since = new Date("2003-04-05T11:00:00Z");
    const changed = await repository.update(filesSpace.id, (held) =>
      markUnreachable(held, "Access denied.", since),
    );
    expect(changed?.filesSpace.unreachable).toEqual({ error: "Access denied.", since });
    expect(await repository.update(filesSpace.id, () => undefined)).toBeUndefined();
    expect((await repository.get(filesSpace.id))?.unreachable).toEqual({
      error: "Access denied.",
      since,
    });

    await database.insert(filesSpaceEntries).values({
      id: randomUUID(),
      filesSpaceId: filesSpace.id,
      path: "",
      name: "",
      kind: "folder",
      size: 0,
      pathKey: "",
    });
    await database.insert(filesSpaceHistory).values({
      filesSpaceId: filesSpace.id,
      change: "new-folder",
      madeBy: ANN,
      at: since,
    });
    const projectId = `project-${randomUUID()}`;
    await database.insert(projectSpaces).values({
      projectId,
      filesSpaceId: filesSpace.id,
      folderEntryId: randomUUID(),
      setBy: ANN,
      setAt: since,
    });

    expect(await repository.remove(filesSpace.id)).toEqual([projectId]);

    expect(await repository.get(filesSpace.id)).toBeUndefined();
    expect(await repository.credentials(filesSpace.id, "current")).toEqual({});
    for (const table of [filesSpaceEntries, filesSpaceHistory, projectSpaces]) {
      const rows = await database
        .select({ id: table.filesSpaceId })
        .from(table)
        .where(eq(table.filesSpaceId, filesSpace.id));
      expect(rows).toEqual([]);
    }
  });

  it("changes the record and its credentials together, a credential left out kept, and reads only whether each is set", async () => {
    const filesSpace = aFilesSpace(`Share ${randomUUID()}`);
    await repository.add(filesSpace, {});
    expect((await repository.get(filesSpace.id))?.credentialsSet).toEqual([]);

    const changed = await repository.updateWithCredentials(
      filesSpace.id,
      (held) => changeSignIn(held, held.settings, ["secretAccessKey"], BY_ANN, new Date()),
      secret("first-secret-value"),
    );
    expect(changed?.filesSpace.credentialsSet).toEqual(["secretAccessKey"]);
    await repository.updateWithCredentials(
      filesSpace.id,
      (held) => changeSignIn(held, held.settings, [], BY_ANN, new Date()),
      {},
    );
    expect(revealed(await repository.credentials(filesSpace.id, "current"))).toEqual({
      secretAccessKey: "first-secret-value",
    });
    expect(
      await repository.updateWithCredentials(filesSpace.id, () => undefined, secret("ignored")),
    ).toBeUndefined();
    expect(revealed(await repository.credentials(filesSpace.id, "current"))).toEqual({
      secretAccessKey: "first-secret-value",
    });

    const read = await repository.get(filesSpace.id);
    expect(read?.credentialsSet).toEqual(["secretAccessKey"]);
    expect(JSON.stringify(read)).not.toContain("first-secret-value");
    expect(JSON.stringify(await repository.list())).not.toContain("first-secret-value");

    const every = (await repository.everyCredential()).filter(
      ({ filesSpaceName }) => filesSpaceName === filesSpace.name,
    );
    expect(every.map(({ field, credential }) => [field, credential.reveal()])).toEqual([
      ["secretAccessKey", "first-secret-value"],
    ]);

    await repository.remove(filesSpace.id);
    expect(
      (await repository.everyCredential()).filter(
        ({ filesSpaceName }) => filesSpaceName === filesSpace.name,
      ),
    ).toEqual([]);
  });
});
