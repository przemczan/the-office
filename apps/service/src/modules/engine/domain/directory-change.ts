import { programName, programWords, type SimpleCommand } from "./shell-commands.js";

/** Where a command moves the shell: nowhere, to a path as written, home, or somewhere unreadable. */
export type DirectoryChange =
  | { readonly kind: "none" }
  | { readonly kind: "to"; readonly path: string }
  | { readonly kind: "home" }
  | { readonly kind: "unknown" };

/** The programs that change the shell's directory, by their names in lower case. */
const CHANGERS: ReadonlySet<string> = new Set(["cd", "pushd"]);

/** Where the command moves the shell, as far as its words tell. */
export function directoryChange(command: SimpleCommand): DirectoryChange {
  const [program, ...words] = programWords(command);
  const changesDirectory = program !== undefined && CHANGERS.has(programName(program));
  if (!changesDirectory) return { kind: "none" };
  const path = bashPath(words);
  if (path === undefined) return { kind: "home" };
  // `cd -` goes back to wherever the shell was before, which a reading doesn't follow.
  return path === "-" ? { kind: "unknown" } : { kind: "to", path };
}

function bashPath(words: readonly string[]): string | undefined {
  const operands = words.slice(words[0] === "--" ? 1 : 0);
  return operands.find((word) => word === "-" || !word.startsWith("-"));
}
