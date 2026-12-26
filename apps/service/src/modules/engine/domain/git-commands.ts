import { programName } from "./shell-commands.js";

/** The git commands an Agent may run: they read and change nothing (spec §6). */
export const READ_ONLY_GIT_COMMANDS: readonly string[] = [
  "status",
  "diff",
  "log",
  "show",
  "ls-files",
  "check-ignore",
  "grep",
  "merge-base",
  "rev-parse",
  "ls-tree",
  "rev-list",
  "show-ref",
  "for-each-ref",
];

/** git's own options that take a value as the next word. */
const GIT_OPTIONS_WITH_VALUE: ReadonlySet<string> = new Set([
  "-C",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--super-prefix",
  "--attr-source",
  "--list-cmds",
]);

/**
 * Options that set git's config or the programs it runs, which can make a reading command run
 * anything or write: `-c`, `--config-env`, `--exec-path`.
 */
const CONFIG_OPTION = /^(-c|--config-env|--exec-path)/;

/** An option that makes a reading command write or run something. */
interface ChangingOption {
  /** Its name in the refusal. */
  readonly name: string;
  readonly pattern: RegExp;
}

/**
 * Writes to a file what the command would show. `rev-list` reads its options as `log` does, so it
 * takes this one too, though its manual page doesn't name it.
 */
const OUTPUT: ChangingOption = { name: "--output", pattern: /^--output(=|$)/ };

/**
 * Starts the program it names on the files found: `-O`, alone, with its program (`-Oless`) or after
 * other letters (`-nO`) but not inside the value of one that takes a value (`-eOffice`), and
 * `--open-files-in-pager`, which git also reads cut short.
 */
const OPEN_FILES_IN_PAGER: ChangingOption = {
  name: "--open-files-in-pager",
  pattern: /^(-[^-efmABC]*O|--op)/,
};

/** The changing options of the read-only commands that have one; the others only ever read. */
const CHANGING_OPTIONS: Readonly<Record<string, ChangingOption>> = {
  diff: OUTPUT,
  log: OUTPUT,
  show: OUTPUT,
  "rev-list": OUTPUT,
  grep: OPEN_FILES_IN_PAGER,
};

export function isGit(programWords: readonly string[]): boolean {
  return programName(programWords[0] ?? "") === "git";
}

/**
 * What a git command line changes, in a few words, or undefined when it only reads: a git
 * command other than the read-only ones, or one that sets config, writes a file or runs a program.
 * git alone, or with only its own options such as `--version`, reads.
 */
export function gitChange(programWords: readonly string[]): string | undefined {
  let index = 1;
  for (; index < programWords.length; index++) {
    const word = programWords[index] ?? "";
    if (!word.startsWith("-")) break;
    if (CONFIG_OPTION.test(word)) return `git ${word.split("=")[0] ?? word}`;
    if (GIT_OPTIONS_WITH_VALUE.has(word)) index++;
  }
  const command = programWords[index];
  if (command === undefined) return undefined;
  if (!READ_ONLY_GIT_COMMANDS.includes(command)) return `git ${command}`;
  const option = CHANGING_OPTIONS[command];
  // Words after `--` are read too: it may itself be an option's value, as in `grep -e -- -O`.
  return option !== undefined &&
    programWords.slice(index + 1).some((word) => option.pattern.test(word))
    ? `git ${command} ${option.name}`
    : undefined;
}
