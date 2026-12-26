import { ShelfToolRefused } from "./shelf-tool-refused.js";

/** One file of a Tool version. */
export interface ToolFile {
  readonly path: string;
  readonly content: Uint8Array;
  /** Where The Office fetched it from; null for a file an Agent wrote. */
  readonly fetchedFrom: string | null;
}

/** A file of a Tool version as a list names it, without what is in it. */
export interface ListedFile extends Omit<ToolFile, "content"> {
  readonly bytes: number;
}

/** One replacement in a file: `oldText`, which is there exactly once, by `newText`. */
export interface TextEdit {
  readonly oldText: string;
  readonly newText: string;
}

/** A file an Agent writes whole. */
export interface WrittenFile {
  readonly path: string;
  readonly text: string;
}

/** What one change does to a tool's files (spec §2.19, "Making and changing a tool"). */
export interface FilesChange {
  readonly write: readonly WrittenFile[];
  readonly edit: readonly { readonly path: string; readonly edits: readonly TextEdit[] }[];
  readonly remove: readonly string[];
  /** Files fetched from an address, to add or to put in place of what is there. */
  readonly fetched?: readonly ToolFile[];
}

/** Spec §2.19, "File limits". */
export const WRITTEN_FILE_BYTES = 32 * 1024;
export const FETCHED_FILE_BYTES = 2 * 1024 * 1024;
export const VERSION_FILES = 100;
export const VERSION_BYTES = 10 * 1024 * 1024;
const PATH_LENGTH = 200;

/** The Office's own files in every tool, which no tool writes. */
export const OFFICE_FILES: readonly string[] = ["office.js", "office.css"];
/** The folder `office.css` loads The Office's fonts from, beside the tool's own files. */
export const OFFICE_FONTS_FOLDER = "office-fonts";

const PATH = /^[A-Za-z0-9_-][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/;

/** Why a file can't have this path, or undefined when it can. */
export function pathProblem(path: string): string | undefined {
  const lowerCase = path.toLowerCase();
  if (OFFICE_FILES.includes(lowerCase) || lowerCase.startsWith(`${OFFICE_FONTS_FOLDER}/`)) {
    return `${path} is The Office's own file in every tool. Choose another name.`;
  }
  if (!PATH.test(path) || path.length > PATH_LENGTH) {
    return `"${path}" can't be a file's path. Use a relative one of letters, digits, ".", "_", "-" and "/", with no part starting with ".".`;
  }
  return undefined;
}

export function textOf(file: ToolFile): string {
  return new TextDecoder().decode(file.content);
}

/**
 * The files after `change`, by path. Throws `ShelfToolRefused` with every problem found at once:
 * the paths, the sizes, an edit that doesn't fit, and a file the change names twice.
 */
export function changeFiles(files: readonly ToolFile[], change: FilesChange): ToolFile[] {
  const problems: string[] = [];
  const after = new Map(files.map((file) => [file.path, file]));
  const seen = new Set<string>();

  const isFirstNaming = (path: string): boolean => {
    if (seen.has(path)) {
      problems.push(`${path} is in the change twice. Give each file once.`);
      return false;
    }
    seen.add(path);
    return true;
  };
  const save = (path: string, text: string): void => {
    const content = new TextEncoder().encode(text);
    if (content.byteLength > WRITTEN_FILE_BYTES) {
      problems.push(`${path} is over 32 KB. Split it into smaller files.`);
      return;
    }
    after.set(path, { path, content, fetchedFrom: null });
  };

  for (const path of change.remove) {
    if (!isFirstNaming(path)) continue;
    if (!after.delete(path)) problems.push(`${path} isn't in the tool, so it can't be deleted.`);
  }
  for (const { path, edits } of change.edit) {
    if (!isFirstNaming(path)) continue;
    const file = after.get(path);
    if (file === undefined) {
      problems.push(`${path} isn't in the tool, so it can't be edited.`);
      continue;
    }
    const edited = editText(path, textOf(file), edits, problems);
    if (edited !== undefined) save(path, edited);
  }
  for (const { path, text } of change.write) {
    if (!isFirstNaming(path)) continue;
    const problem = pathProblem(path);
    if (problem === undefined) save(path, text);
    else problems.push(problem);
  }
  for (const file of change.fetched ?? []) {
    if (!isFirstNaming(file.path)) continue;
    const problem = pathProblem(file.path);
    if (problem === undefined) after.set(file.path, file);
    else problems.push(problem);
  }

  const result = [...after.values()].toSorted((one, other) => (one.path < other.path ? -1 : 1));
  problems.push(...clashingPathProblems(result), ...versionSizeProblems(result));
  if (problems.length > 0) throw new ShelfToolRefused(problems);
  return result;
}

/** `text` with the edits made in order, or undefined with the problem added when one doesn't fit. */
function editText(
  path: string,
  text: string,
  edits: readonly TextEdit[],
  problems: string[],
): string | undefined {
  let edited = text;
  for (const { oldText, newText } of edits) {
    const at = oldText === "" ? -1 : edited.indexOf(oldText);
    if (at < 0) {
      problems.push(`${path} doesn't hold the text to replace. Read the file again.`);
      return undefined;
    }
    if (edited.includes(oldText, at + 1)) {
      problems.push(`${path} holds the text to replace more than once. Give more of it.`);
      return undefined;
    }
    edited = edited.slice(0, at) + newText + edited.slice(at + oldText.length);
  }
  return edited;
}

/** Two paths apart by case alone would be one file to a reader, and to some systems. */
function clashingPathProblems(files: readonly ToolFile[]): string[] {
  const byKey = new Map<string, string>();
  const problems: string[] = [];
  for (const { path } of files) {
    const taken = byKey.get(path.toLowerCase());
    if (taken === undefined) byKey.set(path.toLowerCase(), path);
    else problems.push(`${taken} and ${path} differ only by case. Rename one.`);
  }
  return problems;
}

function versionSizeProblems(files: readonly ToolFile[]): string[] {
  const bytes = files.reduce((sum, { content }) => sum + content.byteLength, 0);
  return [
    ...(files.length > VERSION_FILES ? [`A tool holds at most ${VERSION_FILES} files.`] : []),
    ...(bytes > VERSION_BYTES ? ["A tool's files hold at most 10 MB together."] : []),
  ];
}
