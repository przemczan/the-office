import { posix } from "node:path";
import { importsOf } from "./imports.ts";
import type { RepositoryFile } from "./repository-files.ts";

/** What one part imports from a mapped folder, sorted by name. */
export interface ImportingPart {
  /** A mapped folder, or the importing file's own folder when no mapped one holds it. */
  readonly folder: string;
  readonly names: readonly string[];
}

/** The workspace packages that are mapped folders, by the name other workspaces import them by. */
const MAPPED_PACKAGES: ReadonlyMap<string, string> = new Map([
  ["@the-office/contracts", "packages/contracts/src"],
]);

/** TypeScript of the apps and packages, without the tests and what only tests use: fixtures, port contracts, `test/`. */
const IMPORTING_SOURCE =
  /^(?:apps|packages)\/[^/]+\/(?!test\/).*(?<!\.(?:test|test-d|e2e|fixtures|contract))\.tsx?$/;

/** The parts that import each mapped folder, by that folder, sorted. */
export function importingParts(
  files: readonly RepositoryFile[],
  mappedFolders: readonly string[],
): Map<string, ImportingPart[]> {
  const namesByPart = new Map(
    mappedFolders.map((folder) => [folder, new Map<string, Set<string>>()]),
  );
  for (const file of files.filter(({ path }) => IMPORTING_SOURCE.test(path))) {
    const importer = mappedFolderOf(file.path, mappedFolders) ?? posix.dirname(file.path);
    for (const { specifier, names } of importsOf(file.text)) {
      const target = targetPath(file.path, specifier);
      const imported = target && mappedFolderOf(target, mappedFolders);
      if (!imported || imported === importer) continue;
      const parts = namesByPart.get(imported)!;
      parts.set(importer, new Set([...(parts.get(importer) ?? []), ...names]));
    }
  }
  return new Map(
    [...namesByPart].map(([folder, parts]) => [
      folder,
      [...parts.keys()]
        .toSorted()
        .map((part) => ({ folder: part, names: [...parts.get(part)!].toSorted() })),
    ]),
  );
}

/** The deepest mapped folder holding the path, so a surface is never counted as the web app. */
function mappedFolderOf(path: string, mappedFolders: readonly string[]): string | undefined {
  return mappedFolders
    .filter((folder) => path === folder || path.startsWith(`${folder}/`))
    .toSorted((a, b) => b.length - a.length)[0];
}

/** Where an import leads, relative to the repository root; undefined for a package outside the maps. */
function targetPath(importerPath: string, specifier: string): string | undefined {
  if (/^\.\.?(?:\/|$)/.test(specifier)) {
    return posix.join(posix.dirname(importerPath), specifier);
  }
  const packageName = specifier.split("/").slice(0, 2).join("/");
  return MAPPED_PACKAGES.get(packageName);
}
