// The sample office's Files spaces: Dunder Mifflin Scranton's shared drive and the corporate
// archive, local-disk Files spaces on folders written here with times before the shots' clock, and
// Dunder Mifflin Infinity's Project space in the shared drive.
import { mkdir, rm, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, type APIRequestContext } from "@playwright/test";
import {
  filesSpaceFolderPageSchema,
  filesSpaceSchema,
  type FilesSpace,
  type Project,
} from "@the-office/contracts";
import { E2E_OFFICE_DATA } from "../office-data.ts";
import { SEEDED_NOW } from "./capture.ts";

/** A file's text, and how long before the shots' clock it was last changed. */
interface SampleFile {
  readonly text: string;
  readonly minutesAgo: number;
}

/** A folder's files and folders by name: a file, or a folder of its own. */
interface SampleFolder {
  readonly [name: string]: SampleFile | SampleFolder;
}

const HOUR = 60;
const DAY = 24 * HOUR;

const file = (minutesAgo: number, text: string): SampleFile => ({ text, minutesAgo });

/** The folder of the shared drive the Infinity Project's files live in. */
const INFINITY_FOLDER = "Dunder Mifflin Infinity";

const SHARED_DRIVE: SampleFolder = {
  Accounting: {
    "Q3 expenses.csv": file(2 * DAY, "date,what,amount\n2026-09-14,Printer toner,214.50\n"),
    "Petty cash.txt": file(26 * HOUR, "Kevin owes the jar 4.20 again.\n"),
    "Vendor invoices": {
      "Staples - September.txt": file(9 * DAY, "Invoice 3381: 40 boxes of copy paper.\n"),
    },
  },
  Sales: {
    "Client list.csv": file(3 * HOUR, "client,rep\nBlue Cross of Pennsylvania,Dwight\n"),
    "Commission rates.txt": file(12 * DAY, "Paper: 6%. Printers: 4%.\n"),
    "Q3 sales by rep.md": file(5 * HOUR, "# Q3 sales by rep\n\n- Dwight: 112 accounts\n"),
  },
  [INFINITY_FOLDER]: {
    "Design notes.md": file(
      40,
      "# Offline orders\n\nA rep's order waits on the phone until it syncs.\n",
    ),
    "Release checklist.md": file(2 * HOUR, "# Release checklist\n\n- [ ] Play Console listing\n"),
    "Mock-ups": {
      "Order screen.txt": file(4 * DAY, "The order screen's three states, as Pam drew them.\n"),
    },
  },
  "Party Planning Committee": {
    "Budget.txt": file(6 * DAY, "Streamers: 12.00. Cake: 45.00.\n"),
    "Birthday calendar.csv": file(20 * DAY, "name,day\nMeredith,03-14\n"),
  },
  Warehouse: {
    "Inventory.csv": file(18 * HOUR, "item,boxes\nCopy paper,1140\n"),
    "Forklift safety.md": file(30 * DAY, "# Forklift safety\n\nOnly Darryl drives it.\n"),
  },
  "Branch handbook.md": file(7 * DAY, "# Scranton branch handbook\n\nWelcome to Dunder Mifflin.\n"),
  "Conference room bookings.csv": file(25, "room,when,who\nConference room,15:00,Michael\n"),
  "Phone list.txt": file(3 * DAY, "Reception: Pam, extension 100.\n"),
  "Quarterly goals.md": file(28 * HOUR, "# Quarterly goals\n\n- Beat Stamford's numbers.\n"),
};

const CORPORATE_ARCHIVE: SampleFolder = {
  "2025": {
    "Annual report.md": file(80 * DAY, "# Annual report 2025\n"),
  },
  Contracts: {
    "Lackawanna County.txt": file(60 * DAY, "Signed for three years.\n"),
  },
  "Merger with Stamford.md": file(120 * DAY, "# The Stamford merger\n"),
};

export interface SampleFilesSpaces {
  /** The shared drive, whose root folder the Files spaces shot shows. */
  readonly sharedDrive: FilesSpace;
}

async function ok(response: Awaited<ReturnType<APIRequestContext["get"]>>): Promise<void> {
  expect(response.ok(), `${response.url()}: ${await response.text()}`).toBe(true);
}

/** The two Files spaces, read from their folders, and Infinity's Project space in the shared drive. */
export async function addedFilesSpaces(
  request: APIRequestContext,
  infinity: Project,
): Promise<SampleFilesSpaces> {
  const sharedDrive = await addedFilesSpace(request, "Scranton shared drive", SHARED_DRIVE);
  await addedFilesSpace(request, "Corporate archive", CORPORATE_ARCHIVE);
  const root = filesSpaceFolderPageSchema.parse(
    await (await request.get(`/api/files-spaces/${sharedDrive.id}/folders/root`)).json(),
  );
  const infinityFolder = root.entries.find(({ name }) => name === INFINITY_FOLDER);
  if (!infinityFolder) throw new Error(`${INFINITY_FOLDER} isn't in the shared drive.`);
  await ok(
    await request.put(`/api/projects/${infinity.id}/project-space`, {
      data: { projectSpace: { filesSpaceId: sharedDrive.id, folderId: infinityFolder.id } },
    }),
  );
  return { sharedDrive };
}

/**
 * A local-disk Files space on a folder under the Office's `files/`, the only part of the data
 * directory one may name (spec §2.17 "Local disk"), written whole before it is added so the files
 * keep their sample times rather than the time of an upload.
 */
async function addedFilesSpace(
  request: APIRequestContext,
  name: string,
  contents: SampleFolder,
): Promise<FilesSpace> {
  const folder = path.join(E2E_OFFICE_DATA, "files", name.toLowerCase().replaceAll(" ", "-"));
  await rm(folder, { recursive: true, force: true });
  await writtenFolder(folder, contents);
  const added = await request.post("/api/files-spaces", {
    data: { name, storage: { kind: "local-disk", folder } },
  });
  expect(added.status(), await added.text()).toBe(201);
  const filesSpace = filesSpaceSchema.parse(await added.json());
  await ok(await request.post(`/api/files-spaces/${filesSpace.id}/rescan`));
  return filesSpace;
}

/** Writes `contents` into `folder`; a folder is as old as the newest thing in it. */
async function writtenFolder(folder: string, contents: SampleFolder): Promise<number> {
  await mkdir(folder, { recursive: true });
  let newest = Number.POSITIVE_INFINITY;
  for (const [name, entry] of Object.entries(contents)) {
    const at = path.join(folder, name);
    const minutesAgo = isFile(entry)
      ? await writtenFile(at, entry)
      : await writtenFolder(at, entry);
    newest = Math.min(newest, minutesAgo);
  }
  await changedAt(folder, newest);
  return newest;
}

async function writtenFile(at: string, { text, minutesAgo }: SampleFile): Promise<number> {
  await writeFile(at, text);
  await changedAt(at, minutesAgo);
  return minutesAgo;
}

function isFile(entry: SampleFile | SampleFolder): entry is SampleFile {
  return typeof entry["text"] === "string" && typeof entry["minutesAgo"] === "number";
}

async function changedAt(at: string, minutesAgo: number): Promise<void> {
  const time = new Date(SEEDED_NOW.getTime() - minutesAgo * 60_000);
  await utimes(at, time, time);
}
