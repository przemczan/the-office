import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { currentOperatingSystem } from "../os/current-operating-system.js";

/**
 * Owner-only files and folders (spec §6, "Owner-only files"): readable and writable by the user
 * The Office runs as alone, by file modes on Linux and by an access list on Windows.
 */

/** The folder, made when missing, the owner's alone; what it holds afterwards starts that way. */
export async function ownerOnlyFolder(path: string): Promise<string> {
  await mkdir(path, { recursive: true, mode: 0o700 });
  await currentOperatingSystem().restrictToOwner(path, "folder");
  return path;
}

/** An existing file or folder made the owner's alone, as a start does to what an earlier one left. */
export async function restrictExistingToOwner(
  path: string,
  kind: "file" | "folder",
): Promise<void> {
  if (await exists(path)) await currentOperatingSystem().restrictToOwner(path, kind);
}

/**
 * Writes the file the owner's alone. It is restricted while still empty, so its bytes never sit
 * under a wider access list; `wx` refuses a file already there.
 */
export async function writeOwnerOnlyFile(
  path: string,
  data: string | Uint8Array,
  flag: "w" | "wx" = "w",
): Promise<void> {
  await writeFile(path, "", { flag, mode: 0o600 });
  await currentOperatingSystem().restrictToOwner(path, "file");
  await writeFile(path, data);
}

/**
 * Replaces the file whole, the owner's alone: written beside and renamed over it, so a reader never
 * sees half of it; the rename keeps the restriction.
 */
export async function replaceOwnerOnlyFile(path: string, data: string | Uint8Array): Promise<void> {
  const written = `${path}.${randomUUID()}`;
  try {
    await writeOwnerOnlyFile(written, data, "wx");
    await rename(written, path);
  } finally {
    await rm(written, { force: true });
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}
