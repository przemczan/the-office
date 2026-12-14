/**
 * The repository path a link written in a repository file leads to, read as a code host reads it:
 * relative to the file's folder, or to the top level when it starts with "/". Its query and its
 * fragment are left out, and a trailing "/" names the folder. A link with a scheme ("https:",
 * "mailto:"), to another host ("//host"), to a fragment of the file itself ("#part"), or reaching
 * above the top level leads to no path of the repository: undefined.
 */
export function repositoryPathOf(href: string, fromFile: string): string | undefined {
  if (href === "" || href.startsWith("#") || href.startsWith("//") || HAS_SCHEME.test(href)) {
    return undefined;
  }
  const written = href.replace(/[?#].*$/s, "");
  if (written === "") return undefined;
  const fromTop = written.startsWith("/");
  const names = [...(fromTop ? [] : folderNamesOf(fromFile)), ...written.split("/")];
  const resolved: string[] = [];
  for (const name of names) {
    if (name === "" || name === ".") continue;
    if (name === "..") {
      if (resolved.pop() === undefined) return undefined;
      continue;
    }
    const decoded = decodedName(name);
    if (decoded === undefined) return undefined;
    resolved.push(decoded);
  }
  return resolved.join("/");
}

const HAS_SCHEME = /^[a-z][a-z\d+.-]*:/i;

function folderNamesOf(path: string): string[] {
  return path.split("/").slice(0, -1);
}

/** A name as the file system has it: "%20" is a space. A malformed escape names nothing. */
function decodedName(name: string): string | undefined {
  try {
    return decodeURIComponent(name);
  } catch {
    return undefined;
  }
}
