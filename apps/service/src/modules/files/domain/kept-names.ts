import { FilesSpaceRefused } from "./files-space-refused.js";
import { NAME_PROBLEM_WORDS, nameProblems, pathProblems, sameName, storedName } from "./names.js";

// The names a kept folder and what is in it go by (spec §2.19.1, "Files").

/** The most bytes a kept folder's own name takes, which leaves Keep both's number room. */
const KEPT_NAME_BYTES = 240;

const REFUSED_CHARACTERS = /[/\\:*?"<>|\p{Cc}]/gu;

/**
 * A path below a kept folder as The Office stores it; refused (`FilesSpaceRefused`) when it is
 * empty, begins or ends with a `/`, or holds `.`, `..` or a name the name rule refuses, so it never
 * leaves the folder.
 */
export function keptPath(given: string): string {
  const path = storedName(given);
  const names = path.split("/");
  if (names.includes("")) throw new FilesSpaceRefused(["A name can't be empty."]);
  if (names.some((name) => name === "." || name === "..")) {
    throw new FilesSpaceRefused([`A path can't hold "." or "..".`]);
  }
  const problems = pathProblems(path);
  if (problems.length > 0) {
    throw new FilesSpaceRefused(problems.map((problem) => NAME_PROBLEM_WORDS[problem]));
  }
  return path;
}

/** A name for a kept folder: `given` with what the name rule refuses in it as "-", never empty. */
export function keptFolderName(given: string): string {
  const replaced = storedName(given).replace(REFUSED_CHARACTERS, "-").trim();
  const name = cutTo(replaced, KEPT_NAME_BYTES)
    .trimEnd()
    .replace(/[ .]+$/u, (ending) => "-".repeat(ending.length));
  if (name === "") return "-";
  if (!nameProblems(name).includes("reserved-name")) return name;
  const dot = name.indexOf(".");
  return dot === -1 ? `${name}-` : `${name.slice(0, dot)}-${name.slice(dot)}`;
}

/** Whether a folder has the name wanted, or that name with a number Keep both gave it. */
export function hasKeptFolderName(held: string, wanted: string): boolean {
  if (held === wanted) return true;
  const number = / \(\d+\)$/u.exec(held);
  if (number === null) return false;
  const stem = held.slice(0, number.index);
  return sameName(stem, wanted) && number[0] !== " (1)" && number[0] !== " (0)";
}

/** The most of a text's start that takes `bytes` in UTF-8, no character cut in half. */
function cutTo(text: string, bytes: number): string {
  let kept = "";
  let left = bytes;
  for (const character of text) {
    left -= Buffer.byteLength(character);
    if (left < 0) break;
    kept += character;
  }
  return kept;
}
