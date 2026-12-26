import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { PlacedProjectSpace } from "../../domain/project-space.js";
import { filesSpaceEntries, filesSpaces, toolsFolder } from "./files.schema.js";
import { PostgresFilesSpaceRepository } from "./postgres-files-space-repository.js";
import { PostgresProjectSpaces } from "./postgres-project-spaces.js";
import { PostgresToolsFolder } from "./postgres-tools-folder.js";

let app: INestApplication;
let repository: PostgresToolsFolder;
let projectSpaces: PostgresProjectSpaces;
let database: Database;

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [PostgresToolsFolder, PostgresProjectSpaces, PostgresFilesSpaceRepository],
  }));
  repository = app.get(PostgresToolsFolder);
  projectSpaces = app.get(PostgresProjectSpaces);
  database = app.get(DATABASE);
});

// The one test file on the table's one row, as every test file shares the database.
beforeEach(async () => {
  await database.delete(toolsFolder);
});

afterAll(async () => {
  await database.delete(toolsFolder);
  await app.close();
});

const ANN = { kind: "user", user: { userId: "user-ann", name: "Ann Lee" } } as const;
const SET_AT = new Date("2003-04-05T10:00:00Z");

async function aFilesSpace(): Promise<string> {
  const id = randomUUID();
  await database.insert(filesSpaces).values({
    id,
    name: `NAS ${id}`,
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
    name: path,
    kind: "folder",
    size: 0,
    pathKey: path.toLowerCase(),
  });
  return id;
}

function settingOf(filesSpaceId: string, folderEntryId: string) {
  return { filesSpaceId, folderEntryId, setBy: ANN, setAt: SET_AT };
}

describe("PostgresToolsFolder", () => {
  it("keeps one, replaced by the next, and none its judge refuses", async () => {
    const filesSpaceId = await aFilesSpace();
    expect(await repository.current()).toBeUndefined();
    await repository.set(
      settingOf(filesSpaceId, await aFolder(filesSpaceId, "Old")),
      () => undefined,
    );
    const next = settingOf(filesSpaceId, await aFolder(filesSpaceId, "Tools"));
    await repository.set(next, () => undefined);

    await expect(
      repository.set(settingOf(filesSpaceId, randomUUID()), () => {
        throw new Error("Overlaps.");
      }),
    ).rejects.toThrow("Overlaps.");

    expect(await repository.current()).toEqual(next);
  });

  it("is judged against the Project spaces of its Files space, and they against it", async () => {
    const filesSpaceId = await aFilesSpace();
    const space = {
      ...settingOf(filesSpaceId, await aFolder(filesSpaceId, "Website")),
      projectId: `project-${randomUUID()}`,
    };
    const seenKeys: (string | null)[] = [];
    await projectSpaces.set(space, (_placed, toolsFolderKey) => seenKeys.push(toolsFolderKey));
    const seen: PlacedProjectSpace[] = [];
    await repository.set(
      settingOf(filesSpaceId, await aFolder(filesSpaceId, "Tools")),
      (placed) => {
        seen.push(...placed);
      },
    );
    await projectSpaces.set(space, (_placed, toolsFolderKey) => seenKeys.push(toolsFolderKey));

    expect(seen).toEqual([{ projectId: space.projectId, pathKey: "website" }]);
    expect(await projectSpaces.placedIn(filesSpaceId)).toEqual(seen);
    expect(seenKeys).toEqual([null, "tools"]);
  });

  it("lets a set of either wait for the other's, so two sets at once never overlap", async () => {
    const filesSpaceId = await aFilesSpace();
    const folderId = await aFolder(filesSpaceId, "Shared");
    const setting = settingOf(filesSpaceId, folderId);

    const sets = await Promise.allSettled([
      repository.set(setting, (placed) => {
        if (placed.length > 0) throw new Error("Overlaps.");
      }),
      projectSpaces.set(
        { ...setting, projectId: `project-${randomUUID()}` },
        (_placed, toolsFolderKey) => {
          if (toolsFolderKey !== null) throw new Error("Overlaps.");
        },
      ),
    ]);

    expect(sets.map(({ status }) => status).toSorted()).toEqual(["fulfilled", "rejected"]);
  });

  it("follows its folder to another Files space, and goes as that one is removed", async () => {
    const from = await aFilesSpace();
    const to = await aFilesSpace();
    const setting = settingOf(from, await aFolder(from, "Tools"));
    await repository.set(setting, () => undefined);

    await database
      .update(filesSpaceEntries)
      .set({ filesSpaceId: to })
      .where(eq(filesSpaceEntries.id, setting.folderEntryId));
    await repository.followFolder();
    expect(await repository.current()).toEqual({ ...setting, filesSpaceId: to });

    await app.get(PostgresFilesSpaceRepository).remove(to);
    expect(await repository.current()).toBeUndefined();
  });
});
