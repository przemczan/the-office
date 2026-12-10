import { lstat, mkdir, readlink, realpath, rm, type FileHandle } from "node:fs/promises";
import { isAbsolute, join, posix, relative, sep } from "node:path";
import { FilesSpaceRefused } from "../domain/files-space-refused.js";

/**
 * A path in a Task's worktree, checked (spec §2.17, "Reaching a Files space from a worktree"):
 * inside the worktree's real folder, never in `.git`, with no symbolic link on the way to it.
 * `existing` is how many of its parts are there now, from the worktree's root.
 */
export interface WorktreePath {
  /** The worktree's real folder. */
  readonly root: string;
  readonly absolute: string;
  /** From the worktree's root, `/`-separated. */
  readonly relative: string;
  readonly parts: readonly string[];
  readonly existing: number;
  /** Whether the last part there now is a folder (the root's is). */
  readonly reachesFolder: boolean;
}

/**
 * Checks `given`, a path relative to the worktree's root: refused when it is empty or absolute,
 * leads outside the worktree, is in a `.git` folder (the worktree's own or a nested repository's,
 * whatever the case), or passes through a symbolic link, which The Office never follows (a link
 * in the worktree may lead anywhere on this computer). The nearest part there now is checked by
 * its real path too.
 */
export async function worktreePath(worktree: string, given: string): Promise<WorktreePath> {
  const normalized = posix.normalize(given.replaceAll("\\", "/"));
  if (
    given.trim() === "" ||
    isAbsolute(given) ||
    posix.isAbsolute(normalized) ||
    normalized === "."
  ) {
    throw new FilesSpaceRefused([
      `Give a path inside the Task's worktree, from its root, such as docs/plan.pdf; "${given}" isn't one.`,
    ]);
  }
  if (normalized === ".." || normalized.startsWith("../")) {
    throw new FilesSpaceRefused([`${given} is outside the Task's worktree.`]);
  }
  const parts = normalized.split("/").filter((part) => part !== "" && part !== ".");
  if (parts.some(isGitFolderName)) {
    throw new FilesSpaceRefused([
      `${given} is in .git, which only git writes; choose a path elsewhere in the worktree.`,
    ]);
  }
  const root = await realpath(worktree).catch(() => {
    throw new FilesSpaceRefused(["The Task's worktree isn't on this computer now."]);
  });
  let reached = root;
  let existing = 0;
  let reachesFolder = true;
  for (const part of parts) {
    const next = join(reached, part);
    const stats = await lstat(next).catch((error: unknown) => {
      if (isMissing(error)) return undefined;
      throw error;
    });
    if (stats === undefined) break;
    if (stats.isSymbolicLink()) {
      throw new FilesSpaceRefused([
        `${posix.join(...parts.slice(0, existing + 1))} in the worktree is a symbolic link, which The Office never follows.`,
      ]);
    }
    reached = next;
    existing += 1;
    reachesFolder = stats.isDirectory();
    if (!reachesFolder) break;
  }
  if (!isInside(root, await realpath(reached))) {
    throw new FilesSpaceRefused([`${given} is outside the Task's worktree.`]);
  }
  return {
    root,
    absolute: join(root, ...parts),
    relative: parts.join("/"),
    parts,
    existing,
    reachesFolder,
  };
}

/** Whether a name is `.git`, whatever its case, as a case-insensitive file system reads it. */
export function isGitFolderName(name: string): boolean {
  return name.toLowerCase() === ".git";
}

/**
 * Makes the folders up to `path`'s last part that aren't there yet, one at a time, then checks the
 * real path of the folder it goes into, so a folder swapped for a symbolic link since `path` was
 * checked is refused rather than followed. Answers the first folder it made, for removing should
 * the copy fail; undefined when every folder was there.
 */
export async function madeFoldersUpTo(path: WorktreePath): Promise<string | undefined> {
  let first: string | undefined;
  try {
    for (let made = path.existing + 1; made < path.parts.length; made += 1) {
      const folder = join(path.root, ...path.parts.slice(0, made));
      await mkdir(folder);
      first ??= folder;
    }
    const into = join(path.root, ...path.parts.slice(0, -1));
    if ((await realpath(into)) !== into) {
      throw new FilesSpaceRefused([
        `A folder on the way to ${path.relative} in the worktree changed into a symbolic link, which The Office never follows.`,
      ]);
    }
    return first;
  } catch (error) {
    if (first !== undefined) await rm(first, { recursive: true, force: true });
    if ((error as { code?: unknown }).code === "EEXIST") {
      throw new FilesSpaceRefused([
        `A folder on the way to ${path.relative} was written in the worktree meanwhile; copy again.`,
      ]);
    }
    throw error;
  }
}

/**
 * Refuses, closing it, a file opened by its path unless the file the handle holds is at `expected`,
 * the path checked (Linux reads it from `/proc/self/fd`): a folder on the way swapped for a symbolic
 * link after the check would have led the open elsewhere, which O_NOFOLLOW never sees, as it only
 * looks at the last part. Nothing is read from or written to the handle before this passes.
 */
export async function refusedUnlessOpenedAt(
  handle: FileHandle,
  expected: string,
  shown: string,
): Promise<void> {
  const opened = await readlink(`/proc/self/fd/${handle.fd}`).catch(() => undefined);
  if (opened === expected) return;
  await handle.close().catch(() => undefined);
  throw new FilesSpaceRefused([
    `A folder on the way to ${shown} in the worktree changed into a symbolic link, which The Office never follows.`,
  ]);
}

function isInside(root: string, path: string): boolean {
  const fromRoot = relative(root, path);
  return (
    fromRoot === "" ||
    (fromRoot !== ".." && !fromRoot.startsWith(`..${sep}`) && !isAbsolute(fromRoot))
  );
}

export function isMissing(error: unknown): boolean {
  const code = (error as { code?: unknown } | undefined)?.code;
  return code === "ENOENT" || code === "ENOTDIR";
}
