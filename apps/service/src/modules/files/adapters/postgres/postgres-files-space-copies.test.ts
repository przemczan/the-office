import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { addFilesSpace, type FilesSpace } from "../../domain/files-space.js";
import type { CopyToStart } from "../../domain/files-space-copy.js";
import { StorageCredential, type StorageCredentials } from "../../domain/storage-credential.js";
import { PostgresFilesSpaceCopies } from "./postgres-files-space-copies.js";
import { PostgresFilesSpaceHistory } from "./postgres-files-space-history.js";
import { PostgresFilesSpaceIndex } from "./postgres-files-space-index.js";
import { PostgresFilesSpaceRepository } from "./postgres-files-space-repository.js";

let app: INestApplication;
let copies: PostgresFilesSpaceCopies;
let repository: PostgresFilesSpaceRepository;
let index: PostgresFilesSpaceIndex;
let history: PostgresFilesSpaceHistory;

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [
      PostgresFilesSpaceCopies,
      PostgresFilesSpaceRepository,
      PostgresFilesSpaceIndex,
      PostgresFilesSpaceHistory,
    ],
  }));
  copies = app.get(PostgresFilesSpaceCopies);
  repository = app.get(PostgresFilesSpaceRepository);
  index = app.get(PostgresFilesSpaceIndex);
  history = app.get(PostgresFilesSpaceHistory);
});

afterAll(async () => {
  await app.close();
});

const ANN = { kind: "user", user: { userId: "user-ann", name: "Ann Lee" } } as const;
const BY_ANN = { author: ANN, askedBy: null } as const;
const STARTED_AT = new Date("2003-04-05T10:00:00Z");

async function aFilesSpace(): Promise<FilesSpace> {
  const { filesSpace } = addFilesSpace(
    {
      id: randomUUID(),
      name: `Share ${randomUUID()}`,
      settings: { kind: "smb", server: "nas", share: "docs", userName: "ann", domain: "" },
      rootFolder: "",
      credentialsSet: ["password"],
    },
    BY_ANN,
    STARTED_AT,
  );
  await repository.add(filesSpace, password("old-password"));
  return filesSpace;
}

function password(value: string): StorageCredentials {
  return { password: StorageCredential.of(value)! };
}

function aCopy(filesSpace: FilesSpace): CopyToStart {
  return {
    id: randomUUID(),
    filesSpaceId: filesSpace.id,
    to: { settings: { kind: "local-disk" }, rootFolder: "/srv/new-docs" },
    startedBy: ANN,
    startedAt: STARTED_AT,
  };
}

describe("PostgresFilesSpaceCopies", () => {
  it("keeps a copy with the new place's credentials, its progress, and ends it forgetting them", async () => {
    const filesSpace = await aFilesSpace();
    const copy = aCopy(filesSpace);

    await copies.start(copy, password("new-password"));
    await copies.progressed(copy.id, { done: 1, total: 3 }, { done: 10, total: 30 });

    expect((await repository.credentials(filesSpace.id, "new")).password?.reveal()).toBe(
      "new-password",
    );
    expect((await copies.newest([filesSpace.id])).get(filesSpace.id)).toMatchObject({
      id: copy.id,
      to: copy.to,
      state: "copying",
      files: { done: 1, total: 3 },
      bytes: { done: 10, total: 30 },
      endedAt: null,
    });
    expect((await copies.running()).map(({ id }) => id)).toContain(copy.id);
    await expect(copies.start(aCopy(filesSpace), {})).rejects.toThrow(
      /Failed query: insert into "files_space_copies"/,
    );

    const endedAt = new Date("2003-04-05T10:05:00Z");
    await copies.end(copy.id, { state: "cancelled", error: "Cancelled by you.", at: endedAt });

    expect((await copies.newest([filesSpace.id])).get(filesSpace.id)).toMatchObject({
      state: "cancelled",
      error: "Cancelled by you.",
      endedAt,
    });
    expect((await copies.running()).map(({ id }) => id)).not.toContain(copy.id);
    expect(await repository.credentials(filesSpace.id, "new")).toEqual({});
    expect((await repository.credentials(filesSpace.id, "current")).password?.reveal()).toBe(
      "old-password",
    );
  });

  it("switches in one go: the new place's settings and credentials, change tags and History", async () => {
    const filesSpace = await aFilesSpace();
    const root = await index.keepRoot(filesSpace.id, randomUUID());
    const copy = aCopy(filesSpace);
    await copies.start(copy, {});
    await copies.progressed(copy.id, { done: 1, total: 1 }, { done: 5, total: 5 });
    const at = new Date("2003-04-05T10:10:00Z");
    const record = (await copies.newest([filesSpace.id])).get(filesSpace.id);
    if (record === undefined) throw new Error("The copy was kept.");

    await copies.switchTo(
      record,
      [{ entryId: root.id, changeTag: "new-tag", modifiedAt: at }],
      {
        filesSpaceId: filesSpace.id,
        change: "storage-changed",
        entryId: null,
        path: null,
        toPath: null,
        detail: { toStorageKind: "local-disk", copied: true },
        madeBy: BY_ANN,
        at,
      },
      at,
    );

    expect(await repository.get(filesSpace.id)).toMatchObject({
      settings: { kind: "local-disk" },
      rootFolder: "/srv/new-docs",
    });
    expect(await repository.credentials(filesSpace.id, "current")).toEqual({});
    expect((await index.entry(filesSpace.id, root.id))?.changeTag).toBe("new-tag");
    expect((await copies.newest([filesSpace.id])).get(filesSpace.id)).toMatchObject({
      state: "switched",
      files: { done: 1, total: 1 },
      endedAt: at,
    });
    const entries = await history.page(filesSpace.id, { kind: "all" }, undefined, 10);
    expect(entries.map(({ change }) => change)).toContain("storage-changed");
  });
});
