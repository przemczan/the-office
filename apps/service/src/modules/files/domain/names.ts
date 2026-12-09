import type { NameProblem } from "./files-space-records.js";
import { OFFICE_FOLDER } from "./office-folder.js";

// The name rule (spec §2.17, "Names"): one rule on every storage, so a file moves between any two
// Files spaces under its own name.

/** The most bytes a name takes in UTF-8. */
export const NAME_BYTES_LIMIT = 255;

/** The most bytes a path from a Files space's root takes in UTF-8. */
export const PATH_BYTES_LIMIT = 1024;

const FORBIDDEN_CHARACTERS = /[/\\:*?"<>|]/u;
const CONTROL_CHARACTERS = /\p{Cc}/u;

/** The names Windows reserves, with or without an extension (`CON`, `con.txt`, `LPT1.tar.gz`). */
const RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/iu;

/** What each problem says, as a refusal or a warning shows it. */
export const NAME_PROBLEM_WORDS: Readonly<Record<NameProblem, string>> = {
  "forbidden-character": "A name can't hold any of / \\ : * ? \" < > |.",
  "control-character": "A name can't hold control characters.",
  "ends-in-space-or-period": "A name can't end in a space or a period.",
  "reserved-name":
    "A name can't be one Windows reserves (CON, PRN, AUX, NUL, COM1 to COM9, LPT1 to LPT9), with or without an extension.",
  "name-too-long": `A name is at most ${NAME_BYTES_LIMIT} bytes.`,
  "path-too-long": `A path is at most ${PATH_BYTES_LIMIT.toLocaleString("en")} bytes from the Files space's root.`,
  "not-utf-8": "The name isn't valid UTF-8, so it shows as near as it can be read.",
  "same-name-but-case": "Another name in its folder differs from it only by case.",
};

/** A name as The Office stores it: Unicode NFC, in the case it was typed with. */
export function storedName(name: string): string {
  return name.normalize("NFC");
}

/**
 * A name as two names are compared (spec §2.17, "Names"): NFC, then Unicode simple case folding, as
 * SMB compares them. JavaScript has no case folding, so each code point is folded alone through its
 * upper case when that is one code point (Σ and ς fold to σ, the Kelvin sign to k), else through its
 * lower case when that is one code point; one whose mappings are longer (ß, İ) stays as it is, as
 * simple folding keeps it. Folding a code point alone keeps `toLowerCase`'s final-sigma rule out.
 */
export function nameKey(name: string): string {
  let folded = "";
  for (const character of name.normalize("NFC")) folded += foldedCharacter(character);
  return folded.normalize("NFC");
}

function foldedCharacter(character: string): string {
  const upper = character.toUpperCase();
  if (isOneCodePoint(upper)) {
    const lower = upper.toLowerCase();
    if (isOneCodePoint(lower)) return lower;
  }
  const lower = character.toLowerCase();
  return isOneCodePoint(lower) ? lower : character;
}

function isOneCodePoint(text: string): boolean {
  const codePoint = text.codePointAt(0);
  return codePoint !== undefined && text.length === (codePoint > 0xffff ? 2 : 1);
}

/** A path's key in the index: each of its names' keys, `/`-separated; the root's is empty. */
export function pathKey(path: string): string {
  return path === "" ? "" : path.split("/").map(nameKey).join("/");
}

/** Whether two names in one folder are one name. */
export function sameName(one: string, other: string): boolean {
  return nameKey(one) === nameKey(other);
}

/** How one name breaks the rule, by itself: none for a good name. */
export function nameProblems(name: string): NameProblem[] {
  const problems: NameProblem[] = [];
  if (FORBIDDEN_CHARACTERS.test(name)) problems.push("forbidden-character");
  if (CONTROL_CHARACTERS.test(name)) problems.push("control-character");
  if (/[ .]$/u.test(name)) problems.push("ends-in-space-or-period");
  if (RESERVED_NAME.test(name)) problems.push("reserved-name");
  if (utf8Bytes(storedName(name)) > NAME_BYTES_LIMIT) problems.push("name-too-long");
  return problems;
}

/** How a path breaks the rule: each name's problems, once each, and the path's length. */
export function pathProblems(path: string): NameProblem[] {
  const problems = new Set(path.split("/").flatMap(nameProblems));
  if (utf8Bytes(storedName(path)) > PATH_BYTES_LIMIT) problems.add("path-too-long");
  return [...problems];
}

/**
 * Every reason The Office refuses to write a file or folder at `path` (an upload, a new folder, a
 * rename, a move or a copy), in the UI's words; none when the path keeps the rule. `.office` is
 * refused at the root, where The Office's own folder is.
 */
export function pathRefusals(path: string): string[] {
  if (path === "" || path.split("/").includes("")) return ["A name can't be empty."];
  const refusals = pathProblems(path).map((problem) => NAME_PROBLEM_WORDS[problem]);
  if (sameName(path.split("/")[0] ?? "", OFFICE_FOLDER)) {
    refusals.push(
      `"${OFFICE_FOLDER}" is The Office's own folder at a Files space's root, so no file or folder takes that name there.`,
    );
  }
  return refusals;
}

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}
