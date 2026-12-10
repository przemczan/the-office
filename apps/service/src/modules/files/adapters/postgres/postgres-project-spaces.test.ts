import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { PlacedProjectSpace, ProjectSpace } from "../../domain/project-space.js";
import { filesSpaceEntries, filesSpaces } from "./files.schema.js";
import { PostgresProjectSpaces } from "./postgres-project-spaces.js";

let app: INestApplication;
let repository: PostgresProjectSpaces;
let database: Database;

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [PostgresProjectSpaces],
  }));
  repository = app.get(PostgresProjectSpaces);
  database = app.get(DATABASE);
});

afterAll(async () => {
  await app.close();
});

const ANN = { kind: "user", user: { userId: "user-ann", name: "Ann Lee" } } as const;
const SET_AT = new Date("2003-04-05T10:00:00Z");

async function aFilesSpace(): Promise<string> {
  const id = randomUUID();
  await database.insert(filesSpaces).values({
    id,
    name: `Docs ${id}`,
    storageKind: "local-disk",
    storage: { kind: "local-disk" },
    rootFolder: null,
    addedBy: ANN,
    addedAt: SET_AT,
  });
  return id;
}

async function aFolder(filesSpaceId: string, path: string): Promise<string> {
  const id = randomUUID();
  await database.insert(filesSpaceEntries).values({
    id,
    filesSpaceId,
    path,
    name: path.split("/").at(-1) ?? path,
    kind: "folder",
    size: 0,
    pathKey: path.toLowerCase(),
  });
  return id;
}

function aProjectSpace(filesSpaceId: string, folderEntryId: string): ProjectSpace {
  return {
    projectId: `project-${randomUUID()}`,
    filesSpaceId,
    folderEntryId,
    setBy: ANN,
    setAt: SET_AT,
  };
}

describe("PostgresProjectSpaces", () => {
  it("sets a Project space after its judge has seen the Files space's others, and unsets it", async () => {
    const filesSpaceId = await aFilesSpace();
    const reports = aProjectSpace(filesSpaceId, await aFolder(filesSpaceId, "Reports"));
    const binned = aProjectSpace(filesSpaceId, randomUUID());
    await repository.set(reports, () => undefined);
    await repository.set(binned, () => undefined);

    const seen: PlacedProjectSpace[] = [];
    const plans = aProjectSpace(filesSpaceId, await aFolder(filesSpaceId, "Plans"));
    await repository.set(plans, (placed) => seen.push(...placed));

    expect(seen).toEqual(
      expect.arrayContaining([
        { projectId: reports.projectId, pathKey: "reports" },
        { projectId: binned.projectId, pathKey: null },
      ]),
    );
    expect(seen).toHaveLength(2);
    expect(await repository.of(plans.projectId)).toEqual(plans);
    expect(await repository.all()).toEqual(expect.arrayContaining([reports, binned, plans]));

    const moved = { ...plans, folderEntryId: await aFolder(filesSpaceId, "Plans 2") };
    await repository.set(moved, () => undefined);
    expect(await repository.of(plans.projectId)).toEqual(moved);

    expect(await repository.unset(plans.projectId)).toEqual(moved);
    expect(await repository.of(plans.projectId)).toBeUndefined();
    expect(await repository.unset(plans.projectId)).toBeUndefined();
  });

  it("keeps nothing when its judge refuses", async () => {
    const filesSpaceId = await aFilesSpace();
    const space = aProjectSpace(filesSpaceId, await aFolder(filesSpaceId, "Reports"));

    await expect(
      repository.set(space, () => {
        throw new Error("Overlaps another Project's space.");
      }),
    ).rejects.toThrow("Overlaps another Project's space.");

    expect(await repository.of(space.projectId)).toBeUndefined();
  });

  it("follows a folder moved to another Files space", async () => {
    const from = await aFilesSpace();
    const to = await aFilesSpace();
    const folderEntryId = await aFolder(from, "Reports");
    const space = aProjectSpace(from, folderEntryId);
    await repository.set(space, () => undefined);

    await database
      .update(filesSpaceEntries)
      .set({ filesSpaceId: to })
      .where(eq(filesSpaceEntries.id, folderEntryId));
    await repository.followFolders();

    expect(await repository.of(space.projectId)).toEqual({ ...space, filesSpaceId: to });
  });
});
