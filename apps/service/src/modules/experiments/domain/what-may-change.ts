import { matchesPattern, startsWithin } from "./file-patterns.js";

/** Locked for every Agent, whatever the patterns say (spec 2.21, "What may change"). */
const ALWAYS_LOCKED = [
  "**/.git/**",
  "**/.claude/**",
  "**/.mcp.json",
  "**/.gemini/settings.json",
  ".devcontainer/**",
] as const;

/** The files and folders of the repository that the command lines name. */
export interface NamedByCommands {
  readonly files: readonly string[];
  readonly folders: readonly string[];
}

/** The paths and patterns an Experiment's tries are held to. */
export interface WhatMayChange {
  readonly files: readonly string[];
  /** Beside what is always locked: the install inputs, the files the commands name, the user's own. */
  readonly locked: readonly string[];
  /** The folders the commands name, each locked but to a pattern that starts at or inside it. */
  readonly namedFolders: readonly string[];
}

/** Whether a try may change the file at `path`, from the repository's root. */
export function mayChange({ files, locked, namedFolders }: WhatMayChange, path: string): boolean {
  if ([...ALWAYS_LOCKED, ...locked].some((pattern) => matchesPattern(pattern, path))) return false;
  const foldersOfPath = namedFolders.filter((folder) => isInside(path, folder));
  return files.some(
    (pattern) =>
      matchesPattern(pattern, path) &&
      foldersOfPath.every((folder) => startsWithin(pattern, folder)),
  );
}

/** What never changes, as the Agent reads it: a folder left open to a pattern says to which. */
export function lockedWords({ files, locked, namedFolders }: WhatMayChange): string[] {
  const folders = namedFolders.map((folder) => {
    const open = files.filter((pattern) => startsWithin(pattern, folder));
    return open.length === 0 ? folder : `${folder}, but for what ${open.join(" or ")} names`;
  });
  return [...locked, ...folders];
}

/**
 * Why none of `paths` may change though the patterns name some; undefined when one may, or when
 * they name none.
 */
export function whyAllLocked(allowed: WhatMayChange, paths: readonly string[]): string | undefined {
  const named = paths.filter((path) =>
    allowed.files.some((pattern) => matchesPattern(pattern, path)),
  );
  if (named.length === 0 || named.some((path) => mayChange(allowed, path))) return undefined;
  const folders = allowed.namedFolders.filter(
    (folder) =>
      named.some((path) => isInside(path, folder)) &&
      !allowed.files.some((pattern) => startsWithin(pattern, folder)),
  );
  if (folders.length > 0) {
    return `Every file that may change is locked: a command names the folder ${folders.join(" and the folder ")}. Name files inside it, such as ${folders[0]}/src/**.`;
  }
  return "Every file that may change is locked: its commands name it, or it is among the locked files or the Project's install inputs.";
}

/**
 * What the command lines name of the repository, whose files are `paths`. A word is looked up from
 * the root and from each folder named before it on its line, as `cd` and `--prefix` go into one.
 */
export function namedByCommands(
  commandLines: readonly string[],
  paths: readonly string[],
): NamedByCommands {
  const files = new Set<string>();
  const folders = new Set<string>();
  for (const line of commandLines) {
    const places = [""];
    for (const name of namesIn(line)) {
      for (const named of places.map((place) => resolved(place, name))) {
        // The repository's root itself is no name of a file: locking it would lock everything.
        if (named === undefined || named === "") continue;
        if (paths.includes(named)) files.add(named);
        else if (!places.includes(named) && paths.some((path) => isInside(path, named))) {
          folders.add(named);
          places.push(named);
        }
      }
    }
  }
  return { files: [...files], folders: [...folders] };
}

/**
 * Every word of the command line that may name a file or folder of the repository, in order: a
 * quoted text also whole, `file:line` and lists also by their parts, and a wildcard's folder.
 */
function namesIn(line: string): string[] {
  const written = line.replace(/\\\r?\n/g, " ").replace(/\$(?:PWD\b|\{PWD\}|\(pwd\))/g, ".");
  const words = [...written.matchAll(/"([^"]+)"|'([^']+)'|[^"']+/g)].flatMap(
    ([text, inDouble, inSingle]) => {
      const quoted = inDouble ?? inSingle;
      const split = text.split(/[\s"'`=;&|<>()]+/);
      return quoted === undefined ? split : [quoted, ...split];
    },
  );
  return words
    .flatMap(bracesExpanded)
    .flatMap((word) => [word, ...word.split(/[:,]/)])
    .map(beforeWildcard)
    .filter((word) => word !== "" && !word.startsWith("/"));
}

/** `bench/{run,other}.js` as `bench/run.js` and `bench/other.js`. */
function bracesExpanded(word: string): string[] {
  const [, before = "", choices, after = ""] = /^([^{]*)\{([^{}]*,[^{}]*)\}(.*)$/s.exec(word) ?? [];
  if (choices === undefined) return [word];
  const rests = bracesExpanded(after);
  return choices.split(",").flatMap((choice) => rests.map((rest) => before + choice + rest));
}

/** The folder a word with a wildcard starts in, such as `tests` of `tests/*.py`. */
function beforeWildcard(word: string): string {
  const wildcardAt = word.search(/[*?]/);
  return wildcardAt < 0 ? word : word.slice(0, word.lastIndexOf("/", wildcardAt) + 1);
}

function isInside(path: string, folder: string): boolean {
  return path.startsWith(`${folder}/`);
}

/** `word` as a path from the root, read from the folder `place`; undefined when it leaves the root. */
function resolved(place: string, word: string): string | undefined {
  const names = place === "" ? [] : place.split("/");
  for (const name of word.split("/")) {
    if (name === "" || name === ".") continue;
    if (name !== "..") names.push(name);
    else if (names.pop() === undefined) return undefined;
  }
  return names.join("/");
}
