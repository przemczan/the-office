import type { Stats } from "node:fs";
import { lstat, readdir, rm, rmdir } from "node:fs/promises";
import { dirname, join } from "node:path";

/** Enough at once to be quick over a folder of dependencies, and never out of file handles. */
const AT_ONCE = 64;

/** What tells a file apart from itself later; undefined for one that was gone already. */
type Stamp = { readonly size: number; readonly mtimeMs: number } | undefined;

/** A folder's ignored files by their path in it, as an install left them. */
export type InstalledFiles = ReadonlyMap<string, Stamp>;

/**
 * The files `listed` names, as git lists ignored ones, each with its stamp. A repository of its own
 * inside (an entry ending in "/") is taken file by file, as a change deep in it leaves its folder as
 * it was. Links are never followed.
 */
export async function installedFiles(
  folder: string,
  listed: readonly string[],
): Promise<InstalledFiles> {
  const files = await filesOf(folder, listed);
  const stamps = await inBatches(files, async (file): Promise<[string, Stamp]> => {
    const found = await entryAt(join(folder, file));
    return [file, found && { size: found.size, mtimeMs: found.mtimeMs }];
  });
  return new Map(stamps);
}

/** Whether every file the install made is as it left it. */
export async function stillStands(installed: InstalledFiles, folder: string): Promise<boolean> {
  const same = await inBatches([...installed], async ([file, stamp]) => {
    const found = await entryAt(join(folder, file));
    return stamp !== undefined && found?.size === stamp.size && found.mtimeMs === stamp.mtimeMs;
  });
  return !same.includes(false);
}

/** Removes the files of `listed` the install didn't make, with the folders that empties. */
export async function removeNewSince(
  installed: InstalledFiles,
  folder: string,
  listed: readonly string[],
): Promise<void> {
  const known = [...installed.keys()];
  // A repository of its own that is new as a whole goes as a whole, its empty folders with it.
  const added = listed.filter(
    (entry) => entry.endsWith("/") && !known.some((file) => file.startsWith(entry)),
  );
  const kept = listed.filter((entry) => !added.includes(entry));
  const files = (await filesOf(folder, kept)).filter((file) => !installed.has(file));
  const gone = [...added.map((entry) => entry.slice(0, -1)), ...files];
  await inBatches(gone, (path) => rm(join(folder, path), { recursive: true, force: true }));
  for (const path of gone) await removeEmptiedFolders(folder, path);
}

async function removeEmptiedFolders(folder: string, path: string): Promise<void> {
  for (let parent = dirname(path); parent !== "."; parent = dirname(parent)) {
    // Refused for a folder that still holds something, which ends the climb.
    const removed = await rmdir(join(folder, parent)).then(
      () => true,
      () => false,
    );
    if (!removed) return;
  }
}

async function filesOf(folder: string, listed: readonly string[]): Promise<readonly string[]> {
  const files = listed.filter((entry) => !entry.endsWith("/"));
  for (const entry of listed) {
    if (entry.endsWith("/")) await addFilesUnder(folder, entry, files);
  }
  return files;
}

/** Adds the files under `path`, which ends in "/", to `files`. */
async function addFilesUnder(folder: string, path: string, files: string[]): Promise<void> {
  const entries = await readdir(join(folder, path), { withFileTypes: true }).catch(
    (error: unknown) => {
      if (isGone(error)) return [];
      throw error;
    },
  );
  for (const entry of entries) {
    if (entry.isDirectory()) await addFilesUnder(folder, `${path}${entry.name}/`, files);
    else files.push(`${path}${entry.name}`);
  }
}

async function entryAt(path: string): Promise<Stats | undefined> {
  return lstat(path).catch((error: unknown) => {
    if (isGone(error)) return undefined;
    throw error;
  });
}

/** Not there, or under what is now a file. */
function isGone(error: unknown): boolean {
  const code = error instanceof Error && "code" in error ? error.code : undefined;
  return code === "ENOENT" || code === "ENOTDIR";
}

async function inBatches<Item, Result>(
  items: readonly Item[],
  work: (item: Item) => Promise<Result>,
): Promise<Result[]> {
  const results: Result[] = [];
  for (let start = 0; start < items.length; start += AT_ONCE) {
    results.push(...(await Promise.all(items.slice(start, start + AT_ONCE).map(work))));
  }
  return results;
}
