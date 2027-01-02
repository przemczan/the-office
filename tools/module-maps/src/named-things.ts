import { posix } from "node:path";
import { IGNORED_FOLDERS } from "./repository-files.ts";

/** What the repository holds, as far as the check of the handwritten parts asks. */
export interface Repository {
  /** Whether a file or folder is there, by its path from the repository root. */
  has(path: string): boolean;
  /** Every identifier in its source files. */
  readonly identifiers: ReadonlySet<string>;
}

const LINK = /\]\(([^()\s]+)\)/g;
const IN_BACKTICKS = /`([^`]+)`/g;
/** A plain path with a slash and a file extension: no placeholder, pattern, command or web address. */
const FILE_PATH = /^(?:[\w@.-]+\/)+[\w@.-]*\w\.[a-z]+$/;
/** Two or more joined words: `LanternShelf`, `polishLantern`, `LANTERN_HOURS`. */
const JOINED_WORDS =
  /^(?:[A-Za-z][A-Za-z0-9]*[a-z0-9][A-Z][A-Za-z0-9]*|[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)$/;

const WORKSPACES = ["apps/service", "apps/web", "packages/contracts", "packages/ui"];
/** Where the maps start a path, besides the map's own folder: a map may name another workspace's file. */
const PATH_STARTS = [
  ".",
  ...WORKSPACES,
  ...WORKSPACES.map((workspace) => `${workspace}/src`),
  "apps/service/src/modules",
];

/** Each link, path and code name in the handwritten part that no longer leads anywhere, by line. */
export function staleNames(
  handwritten: string,
  mapFolder: string,
  repository: Repository,
): string[] {
  return handwritten.split("\n").flatMap((line, index) => {
    const quoted = [...line.matchAll(IN_BACKTICKS)].map((match) => match[1]!);
    const links = [...line.replace(IN_BACKTICKS, "").matchAll(LINK)].map((match) => match[1]!);
    return [
      ...links
        .filter((link) => !linkLeadsToFile(link, mapFolder, repository))
        .map((link) => `links to ${link}, which doesn't exist`),
      ...quoted
        .filter((name) => FILE_PATH.test(name) && isRepositoryPath(name, repository))
        .filter((path) => !pathExists(path, mapFolder, repository))
        .map((name) => `names the file \`${name}\`, which doesn't exist`),
      ...quoted
        .filter((name) => JOINED_WORDS.test(name) && !repository.identifiers.has(name))
        .map((name) => `names \`${name}\`, which no source file has`),
    ].map((problem) => `line ${index + 1} ${problem}`);
  });
}

/** Links to the web and to a heading of the map itself lead to no file, so they pass. */
function linkLeadsToFile(link: string, mapFolder: string, repository: Repository): boolean {
  const path = link.split("#")[0]!;
  if (path === "" || /^[a-z]+:/i.test(path)) return true;
  return repository.has(posix.join(mapFolder, decodeURI(path)));
}

/**
 * Not a file a run writes into an ignored folder (`e2e-results/service.log`), nor one in another program's own folder
 * (`.gemini/settings.json`).
 */
function isRepositoryPath(path: string, repository: Repository): boolean {
  const folders = path.split("/").slice(0, -1);
  if (folders.some((folder) => IGNORED_FOLDERS.has(folder))) return false;
  return !/^\.\w/.test(path) || repository.has(folders[0]!);
}

function pathExists(path: string, mapFolder: string, repository: Repository): boolean {
  return [mapFolder, ...PATH_STARTS]
    .flatMap((start) => sourcePaths(posix.join(start, path)))
    .some((candidate) => repository.has(candidate));
}

/** An import names a TypeScript file by the `.js` it compiles to. */
function sourcePaths(path: string): string[] {
  return path.endsWith(".js")
    ? [path, path.replace(/\.js$/, ".ts"), path.replace(/\.js$/, ".tsx")]
    : [path];
}
