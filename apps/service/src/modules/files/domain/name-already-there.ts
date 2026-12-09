import { nameKey } from "./names.js";

// A name already there (spec §2.17, "A name already there"): Replace, Keep both or Skip, and the
// name Keep both gives.

/**
 * The name Keep both gives `name` in a folder whose names' keys are `takenKeys`: a number before
 * its extension, from 2 up, the first one free as the name rule compares names (`name (2).ext`,
 * `name (3).ext`; `.profile (2)` and `notes (2)` for a name with no extension). A folder's name
 * takes the number at its end, as it has no extension.
 */
export function keepBothName(
  name: string,
  takenKeys: ReadonlySet<string>,
  kind: "file" | "folder" = "file",
): string {
  const { stem, extension } = kind === "folder" ? { stem: name, extension: "" } : splitName(name);
  for (let number = 2; ; number += 1) {
    const candidate = `${stem} (${number})${extension}`;
    if (!takenKeys.has(nameKey(candidate))) return candidate;
  }
}

/** A name's stem and extension: the extension from its last `.`, none for a leading `.` alone. */
function splitName(name: string): { readonly stem: string; readonly extension: string } {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return { stem: name, extension: "" };
  return { stem: name.slice(0, dot), extension: name.slice(dot) };
}
