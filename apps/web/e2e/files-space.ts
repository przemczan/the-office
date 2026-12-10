import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, type APIRequestContext } from "@playwright/test";
import {
  filesSpaceBinItemSchema,
  filesSpaceSchema,
  filesSpaceWrittenSchema,
  type FilesSpace,
  type FilesSpaceBinItem,
  type FilesSpaceEntry,
} from "@the-office/contracts";
import { E2E_OFFICE_DATA } from "./office-data.ts";

// Files spaces made through the API for a test: a local-disk Files space on a folder of its own
// under the end-to-end Office's `files/` (the only part of the data directory a local-disk Files
// space may name, spec §2.17 "Local disk"), emptied with the data directory as the service ends.

export interface SeededFilesSpace {
  readonly filesSpace: FilesSpace;
  /** Its root folder on this computer, which a test may remove and make again. */
  readonly folder: string;
}

/** Adds a local-disk Files space named `name` on a new empty folder of its own. */
export async function addLocalDiskFilesSpace(
  request: APIRequestContext,
  name: string,
): Promise<SeededFilesSpace> {
  const folder = path.join(E2E_OFFICE_DATA, "files", `e2e-${crypto.randomUUID()}`);
  mkdirSync(folder, { recursive: true });
  const added = await request.post("/api/files-spaces", {
    data: { name, storage: { kind: "local-disk", folder } },
  });
  expect(added.status(), await added.text()).toBe(201);
  return { filesSpace: filesSpaceSchema.parse(await added.json()), folder };
}

/** Makes a folder in `folderId` (null for the root). */
export async function makeFolderIn(
  request: APIRequestContext,
  filesSpaceId: string,
  name: string,
  folderId: string | null = null,
): Promise<FilesSpaceEntry> {
  const made = await request.post(`/api/files-spaces/${filesSpaceId}/folders`, {
    data: { folderId, name },
  });
  expect(made.ok(), await made.text()).toBe(true);
  return writtenEntry(await made.json());
}

/** Writes a text file whole into `folderId` (null for the root). */
export async function writeFileIn(
  request: APIRequestContext,
  filesSpaceId: string,
  name: string,
  content: string,
  folderId: string | null = null,
): Promise<FilesSpaceEntry> {
  const written = await request.post(`/api/files-spaces/${filesSpaceId}/files`, {
    data: { folderId, name, content },
  });
  expect(written.ok(), await written.text()).toBe(true);
  return writtenEntry(await written.json());
}

/** Deletes a file or folder into its Files space's bin. */
export async function deleteIntoBin(
  request: APIRequestContext,
  filesSpaceId: string,
  entryId: string,
): Promise<FilesSpaceBinItem> {
  const deleted = await request.post(`/api/files-spaces/${filesSpaceId}/bin`, {
    data: { entryId },
  });
  expect(deleted.ok(), await deleted.text()).toBe(true);
  return filesSpaceBinItemSchema.parse(await deleted.json());
}

function writtenEntry(body: unknown): FilesSpaceEntry {
  const { entry } = filesSpaceWrittenSchema.parse(body);
  if (entry === null) throw new Error("Nothing was written.");
  return entry;
}
