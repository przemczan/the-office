import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { addFilesSpace, markUnreachable, type FilesSpace } from "../../domain/files-space.js";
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

describe("PostgresFilesSpaceRepository", () => {
  it("keeps a Files space with its credentials, changes it held, and forgets every row of it", async () => {
    const filesSpace = aFilesSpace(`Docs ${randomUUID()}`);
    await repository.add(filesSpace, { secretAccessKey: "s3cr3t" });

    expect(await repository.get(filesSpace.id)).toEqual(filesSpace);
    expect(await repository.list()).toContainEqual(filesSpace);
    expect(await repository.credentials(filesSpace.id, "current")).toEqual({
      secretAccessKey: "s3cr3t",
    });

    await repository.storeCredentials(filesSpace.id, "current", { secretAccessKey: "" });
    await repository.storeCredentials(filesSpace.id, "new", { secretAccessKey: "other" });
    expect(await repository.credentials(filesSpace.id, "current")).toEqual({
      secretAccessKey: "s3cr3t",
    });
    expect(await repository.credentials(filesSpace.id, "new")).toEqual({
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
});
