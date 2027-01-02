import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface RepositoryFile {
  /** Relative to the repository root, with forward slashes. */
  readonly path: string;
  readonly text: string;
}

/** Folders git ignores: what they hold differs from one checkout to the next. */
export const IGNORED_FOLDERS: ReadonlySet<string> = new Set([
  ".git",
  ".office",
  ".scratch",
  ".vitest",
  "dist",
  "e2e-results",
  "node_modules",
  "out",
]);
const SOURCE_FILE = /\.(?:[cm]?[jt]sx?|css|go|sh|ya?ml)$/;

/** The repository's source files in code-point order; the docs and their mock-ups aren't sources. */
export function repositorySources(repositoryRoot: string): RepositoryFile[] {
  return pathsUnder(repositoryRoot, "")
    .filter((path) => SOURCE_FILE.test(path) && !path.startsWith("docs/"))
    .toSorted()
    .map((path) => ({ path, text: readFileSync(join(repositoryRoot, path), "utf8") }));
}

function pathsUnder(repositoryRoot: string, folder: string): string[] {
  return readdirSync(join(repositoryRoot, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
    if (entry.isDirectory()) {
      return IGNORED_FOLDERS.has(entry.name) ? [] : pathsUnder(repositoryRoot, path);
    }
    return entry.isFile() ? [path] : [];
  });
}
