// Paths and patterns from a repository's root (spec 2.21, "What may change"): `**` stands for any
// number of folders, `*` for any text within a name and `?` for one character; nothing else is
// special. A path without them names a file, or a folder with everything in it.

/** Why `pattern` can't name files of the repository; undefined when it can. */
export function pathProblem(pattern: string): string | undefined {
  if (pattern.startsWith("/") || /^[a-z]:/i.test(pattern) || pattern.includes("\\")) {
    return `"${pattern}" isn't a path from the repository's root, with / between names.`;
  }
  const names = pattern.split("/");
  if (names.includes("..")) return `"${pattern}" leaves the repository.`;
  return namesOf(pattern).length === 0 ? `"${pattern}" names no file.` : undefined;
}

/** Whether `path`, a file from the repository's root, is one that `pattern` names. */
export function matchesPattern(pattern: string, path: string): boolean {
  const names = namesOf(pattern);
  const inPath = path.split("/");
  if (!/[*?]/.test(pattern)) return names.every((name, index) => name === inPath[index]);
  return matches(names, inPath, "**", (name, inName) =>
    matches([...name], [...inName], "*", (one, other) => one === "?" || one === other),
  );
}

/** Whether `pattern` starts at `folder` or inside it: its names before the first wildcard say so. */
export function startsWithin(pattern: string, folder: string): boolean {
  const names = namesOf(pattern);
  const wildcardAt = names.findIndex((name) => /[*?]/.test(name));
  const fixed = wildcardAt < 0 ? names : names.slice(0, wildcardAt);
  return namesOf(folder).every((name, index) => name === fixed[index]);
}

function namesOf(pattern: string): string[] {
  return pattern.split("/").filter((name) => name !== "" && name !== ".");
}

/**
 * Whether `text` fits `pattern`, whose `any` takes any run of parts. It goes back to the last `any`
 * alone, so no pattern makes it slow.
 */
function matches(
  pattern: readonly string[],
  text: readonly string[],
  any: string,
  fits: (pattern: string, text: string) => boolean,
): boolean {
  let at = 0;
  let lastAny = -1;
  let takenUntil = 0;
  let index = 0;
  while (index < text.length) {
    const part = pattern[at];
    if (part === any) {
      lastAny = at;
      takenUntil = index;
      at += 1;
    } else if (part !== undefined && fits(part, text[index] ?? "")) {
      at += 1;
      index += 1;
    } else if (lastAny >= 0) {
      at = lastAny + 1;
      takenUntil += 1;
      index = takenUntil;
    } else {
      return false;
    }
  }
  return pattern.slice(at).every((part) => part === any);
}
