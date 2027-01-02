// `npm run maps` writes each mapped folder's MAP.md and FILES.md; `npm run maps:check` (in `verify`) fails when one is
// missing or out of date. Both fail when a handwritten part is over its caps or names something that is gone.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { mappedFolders, type MappedFolder } from "./mapped-folders.ts";
import {
  FILES_FILE,
  MAP_FILE,
  filesText,
  handwrittenPart,
  handwrittenProblems,
  mapText,
  type SourceFile,
} from "./module-map.ts";
import { staleNames, type Repository } from "./named-things.ts";
import { repositorySources } from "./repository-files.ts";
import { importingParts, type ImportingPart } from "./used-by.ts";

const repositoryRoot = resolve(import.meta.dirname, "../../..");
const checkOnly = process.argv.includes("--check");

const sources = repositorySources(repositoryRoot);
const mapped = mappedFolders(repositoryRoot);
const partsByFolder = importingParts(
  sources,
  mapped.map(({ folder }) => folder),
);
const repository: Repository = {
  has: (path) => existsSync(join(repositoryRoot, path)),
  identifiers: new Set(sources.flatMap(({ text }) => text.match(/[A-Za-z_$][\w$]*/g) ?? [])),
};

const oversized: string[] = [];
const gone: string[] = [];
const outOfDate: string[] = [];
for (const part of mapped) {
  const mapPath = `${part.folder}/${MAP_FILE}`;
  const existingMap = existingText(mapPath);
  const files = sourceFiles(part);
  const map = mapText(part.title, existingMap, files, usedBy(part));
  const inMap = (problem: string) => `${mapPath}: ${problem}`;
  oversized.push(...handwrittenProblems(map).map(inMap));
  gone.push(...staleNames(handwrittenPart(map), part.folder, repository).map(inMap));
  refresh(mapPath, existingMap, map);
  const filesPath = `${part.folder}/${FILES_FILE}`;
  refresh(filesPath, existingText(filesPath), filesText(part.folder, files));
}

if (oversized.length > 0) {
  fail(
    `Over the handwritten part's caps (Owns, Talks to, Traps and Spec links; behaviour belongs in the spec):\n${oversized.join("\n")}`,
  );
}
if (gone.length > 0) {
  fail(
    `The handwritten part names what is no longer there; correct it from the code:\n${gone.join("\n")}`,
  );
}
if (checkOnly && outOfDate.length > 0) {
  fail(
    `Missing or out of date: ${outOfDate.join(", ")}. Run npm run maps and commit what it writes.`,
  );
} else if (!checkOnly) {
  console.log(
    outOfDate.length > 0 ? `Wrote ${outOfDate.length} file(s).` : "Every map is up to date.",
  );
}

function refresh(path: string, existing: string | undefined, expected: string): void {
  if (expected === existing) return;
  outOfDate.push(path);
  if (!checkOnly) writeFileSync(join(repositoryRoot, path), expected);
}

function existingText(path: string): string | undefined {
  const absolutePath = join(repositoryRoot, path);
  return existsSync(absolutePath)
    ? readFileSync(absolutePath, "utf8").replaceAll("\r\n", "\n")
    : undefined;
}

function usedBy(part: MappedFolder): ImportingPart[] {
  const parts = partsByFolder.get(part.folder) ?? [];
  return part.usedNearlyEverywhere ? parts.map(({ folder }) => ({ folder, names: [] })) : parts;
}

function sourceFiles({ folder, excluded }: MappedFolder): SourceFile[] {
  return sources
    .filter(({ path }) => path.startsWith(`${folder}/`) && /\.tsx?$/.test(path))
    .map(({ path, text }) => ({ path: path.slice(folder.length + 1), text }))
    .filter(({ path }) => !excluded.some((subfolder) => path.startsWith(`${subfolder}/`)));
}

function fail(message: string): void {
  console.error(message);
  process.exitCode = 1;
}
