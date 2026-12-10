import type { FilesSpaceNameProblem } from "./files-spaces.js";

// The name rule (spec §2.17, "Names") as the web checks it before sending: a new folder's or a
// rename's name under its field, an upload's name in the progress panel. The service's domain keeps
// the rule that decides (`modules/files/domain/names.ts`); a service test holds the two equal.

/** The most bytes a name takes in UTF-8. */
export const FILES_SPACE_NAME_BYTES_LIMIT = 255;

/** The most bytes a path from a Files space's root takes in UTF-8. */
export const FILES_SPACE_PATH_BYTES_LIMIT = 1024;

/** The Office's own folder at a Files space's root, which no file or folder is named. */
export const FILES_SPACE_OFFICE_FOLDER = ".office";

const FORBIDDEN_CHARACTERS = /[/\\:*?"<>|]/u;
const CONTROL_CHARACTERS = /\p{Cc}/u;
const RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/iu;

/** What each problem says, as a refusal or a warning shows it. */
export const FILES_SPACE_NAME_PROBLEM_WORDS: Readonly<Record<FilesSpaceNameProblem, string>> = {
  "forbidden-character": "A name can't hold any of / \\ : * ? \" < > |.",
  "control-character": "A name can't hold control characters.",
  "ends-in-space-or-period": "A name can't end in a space or a period.",
  "reserved-name":
    "A name can't be one Windows reserves (CON, PRN, AUX, NUL, COM1 to COM9, LPT1 to LPT9), with or without an extension.",
  "name-too-long": `A name is at most ${FILES_SPACE_NAME_BYTES_LIMIT} bytes.`,
  "path-too-long": `A path is at most ${FILES_SPACE_PATH_BYTES_LIMIT.toLocaleString("en")} bytes from the Files space's root.`,
  "not-utf-8": "The name isn't valid UTF-8, so it shows as near as it can be read.",
  "same-name-but-case": "Another name in its folder differs from it only by case.",
};

/** How one name breaks the rule, by itself: none for a good name. */
export function filesSpaceNameProblems(name: string): FilesSpaceNameProblem[] {
  const problems: FilesSpaceNameProblem[] = [];
  if (FORBIDDEN_CHARACTERS.test(name)) problems.push("forbidden-character");
  if (CONTROL_CHARACTERS.test(name)) problems.push("control-character");
  if (/[ .]$/u.test(name)) problems.push("ends-in-space-or-period");
  if (RESERVED_NAME.test(name)) problems.push("reserved-name");
  if (utf8Bytes(name.normalize("NFC")) > FILES_SPACE_NAME_BYTES_LIMIT) {
    problems.push("name-too-long");
  }
  return problems;
}

/**
 * Every reason a file or folder can't be written at `path` from the Files space's root, in the UI's
 * words; none when it keeps the rule.
 */
export function filesSpacePathRefusals(path: string): string[] {
  const names = path.split("/");
  if (path === "" || names.includes("")) return ["A name can't be empty."];
  const problems = new Set(names.flatMap(filesSpaceNameProblems));
  if (utf8Bytes(path.normalize("NFC")) > FILES_SPACE_PATH_BYTES_LIMIT)
    problems.add("path-too-long");
  const refusals = [...problems].map((problem) => FILES_SPACE_NAME_PROBLEM_WORDS[problem]);
  if (sameFilesSpaceName(names[0] ?? "", FILES_SPACE_OFFICE_FOLDER)) {
    refusals.push(
      `"${FILES_SPACE_OFFICE_FOLDER}" is The Office's own folder at a Files space's root, so no file or folder takes that name there.`,
    );
  }
  return refusals;
}

/**
 * Whether two names in one folder are one name: compared NFC and case-folded, one code point at a
 * time, as the service's `nameKey` folds them.
 */
export function sameFilesSpaceName(one: string, other: string): boolean {
  return filesSpaceNameKey(one) === filesSpaceNameKey(other);
}

/** A name as two names are compared: NFC, then simple case folding per code point. */
export function filesSpaceNameKey(name: string): string {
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

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}
