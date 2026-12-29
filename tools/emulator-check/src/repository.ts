import { resolve } from "node:path";

/** A file of the repository, by its path from the root. */
export function repositoryFile(path: string): string {
  return resolve(import.meta.dirname, "../../..", path);
}
