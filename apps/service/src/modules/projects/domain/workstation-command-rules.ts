/**
 * What a Workstation command may not do (spec §5.5, §6): the rules an Agent's one shell command is
 * held to before it runs on the workstation, as The Office's user. Each rule reads the command's
 * TEXT through a light shell tokenizer; none reads what a downloaded script does, so
 * `curl … | sh` is allowed. That is an accepted limit: the user's or the consulted person's
 * approval of the exact text is the guard, these rules only keep out what no approval should reach.
 */

/** The system package managers a Workstation command never runs: they change the system, as root. */
export const SYSTEM_PACKAGE_MANAGERS: readonly string[] = [
  "apt",
  "apt-get",
  "aptitude",
  "dpkg",
  "yum",
  "dnf",
  "rpm",
  "zypper",
  "pacman",
  "apk",
  "snap",
];

/** Programs that run as another user, root above all. */
const ROOT_PROGRAMS: readonly string[] = ["sudo", "su", "doas", "pkexec", "run0"];

const SHELLS: readonly string[] = ["sh", "bash", "dash", "zsh", "ksh", "ash", "fish"];

/** What the rules need to know of the workstation. */
export interface WorkstationCommandContext {
  readonly homeFolder: string;
  /** The user's secrets and The Office's own: SSH keys, credentials, the engines' and identity folders. */
  readonly secretPaths: readonly string[];
  /** The Office data directory: worktrees, bases, repositories and engines are all inside it. */
  readonly officeDataFolder: string;
  readonly officeEnvFile: string;
  /** Every Project's folder: changes to a Project go through its Tasks. */
  readonly projectFolders: readonly string[];
  readonly paths: {
    resolve(base: string, path: string): string;
    isWithin(path: string, folder: string): boolean;
  };
}

/** Every reason the command line is refused; none means it is allowed. */
export function workstationCommandProblems(
  commandLine: string,
  context: WorkstationCommandContext,
): string[] {
  const problems = new Set<string>();
  for (const command of commandsOf(commandLine, 0)) {
    for (const problem of commandProblems(command, context)) problems.add(problem);
  }
  return [...problems];
}

/** One simple command: its words, and the targets of its redirections. */
interface SimpleCommand {
  readonly words: string[];
  readonly redirectTargets: string[];
}

const MAXIMUM_DEPTH = 8;

function commandProblems(command: SimpleCommand, context: WorkstationCommandContext): string[] {
  const problems: string[] = [];
  for (const inner of withWrapped(command.words, 0)) {
    const [program, ...args] = inner;
    if (program === undefined) continue;
    const name = baseName(program);
    if (ROOT_PROGRAMS.includes(name)) {
      problems.push(
        `"${name}" runs as another user, root among them, and a Workstation command never does: give the user the command to run themselves.`,
      );
    }
    if (SYSTEM_PACKAGE_MANAGERS.includes(name)) {
      problems.push(
        `"${name}" is a system package manager, which changes the system as root: give the user the command to run themselves.`,
      );
    }
    if (
      name === "flatpak" &&
      args.some((arg) => arg === "--system" || arg.startsWith("--system="))
    ) {
      problems.push(
        `"flatpak --system" changes the system as root: give the user the command to run themselves.`,
      );
    }
    if (name === "git" && gitSubcommand(args) === "push") {
      problems.push(
        "git push leaves the workstation, and a Workstation command never pushes: publishing goes through a Task's Publish.",
      );
    }
  }
  problems.push(...pathProblems([...command.words, ...command.redirectTargets], context));
  return problems;
}

/**
 * The command a line's words run, and, through the wrappers and shells that run another command
 * from their words, each command inside.
 */
function withWrapped(words: readonly string[], depth: number): string[][] {
  if (depth > MAXIMUM_DEPTH) return [];
  const rest = withoutAssignments(words);
  const [program, ...args] = rest;
  if (program === undefined) return [];
  const name = baseName(program);
  const found: string[][] = [rest];
  const wrapped = wrappedCommand(name, args);
  if (wrapped) found.push(...withWrapped(wrapped, depth + 1));
  if (SHELLS.includes(name)) {
    const script = shellScript(args);
    if (script !== undefined) {
      for (const command of commandsOf(script, depth + 1)) {
        found.push(...withWrapped(command.words, depth + 1));
      }
    }
  }
  if (name === "eval" && args.length > 0) {
    for (const command of commandsOf(args.join(" "), depth + 1)) {
      found.push(...withWrapped(command.words, depth + 1));
    }
  }
  return found;
}

/** The words of the command a wrapper runs, when `name` is one. */
function wrappedCommand(name: string, args: readonly string[]): string[] | undefined {
  switch (name) {
    case "env":
      return skippingOptions(args, ["-u", "--unset", "-C", "--chdir", "-S", "--split-string"]);
    case "command":
    case "builtin":
    case "exec":
    case "nohup":
    case "time":
    case "setsid":
    case "!":
      return skippingOptions(args, ["-a"]);
    case "sudo":
    case "doas":
    case "pkexec":
    case "run0":
      // Refused on their own; the command they would run is judged too, for its own reasons.
      return skippingOptions(args, ["-u", "-g", "-h", "-p", "-C", "-D", "-r", "-t", "-U", "-T"]);
    case "nice":
      return skippingOptions(args, ["-n", "--adjustment"]);
    case "timeout":
      return skippingOptions(args, ["-s", "--signal", "-k", "--kill-after"]).slice(1);
    case "xargs":
      return skippingOptions(args, [
        "-I",
        "-i",
        "-n",
        "-P",
        "-d",
        "-E",
        "-L",
        "-s",
        "-a",
        "--max-args",
        "--max-procs",
        "--delimiter",
        "--arg-file",
      ]);
    case "find": {
      const at = args.findIndex((arg) => ["-exec", "-execdir", "-ok", "-okdir"].includes(arg));
      return at < 0 ? undefined : args.slice(at + 1);
    }
    default:
      return undefined;
  }
}

/** The words after the wrapper's own options (those that take a value, the value too) and assignments. */
function skippingOptions(args: readonly string[], withValue: readonly string[]): string[] {
  let at = 0;
  while (at < args.length) {
    const arg = args[at] ?? "";
    if (withValue.includes(arg)) at += 2;
    else if (arg.startsWith("-") && arg !== "-") at += 1;
    else if (ASSIGNMENT.test(arg)) at += 1;
    else break;
  }
  return args.slice(at);
}

/** The script after a shell's `-c` (alone or in a cluster such as `-lc`). */
function shellScript(args: readonly string[]): string | undefined {
  for (let at = 0; at < args.length; at++) {
    const arg = args[at] ?? "";
    if (/^-[a-zA-Z]*c[a-zA-Z]*$/.test(arg)) return args[at + 1];
    if (!arg.startsWith("-") && !arg.startsWith("+")) return undefined;
  }
  return undefined;
}

const GIT_OPTIONS_WITH_VALUE = [
  "-C",
  "-c",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--super-prefix",
  "--config-env",
  "--exec-path",
];

/** The subcommand of git's arguments, after its global options. */
function gitSubcommand(args: readonly string[]): string | undefined {
  let at = 0;
  while (at < args.length) {
    const arg = args[at] ?? "";
    if (GIT_OPTIONS_WITH_VALUE.includes(arg)) at += 2;
    else if (arg.startsWith("-")) at += 1;
    else return arg;
  }
  return undefined;
}

const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;

function withoutAssignments(words: readonly string[]): string[] {
  let at = 0;
  while (at < words.length && ASSIGNMENT.test(words[at] ?? "")) at += 1;
  return words.slice(at);
}

function baseName(word: string): string {
  return word.slice(word.lastIndexOf("/") + 1);
}

function pathProblems(words: readonly string[], context: WorkstationCommandContext): string[] {
  const off: { readonly path: string; readonly what: string }[] = [
    ...context.secretPaths.map((path) => ({ path, what: "holds secrets" })),
    { path: context.officeDataFolder, what: "is The Office's own data" },
    { path: context.officeEnvFile, what: "holds The Office's credentials" },
    ...context.projectFolders.map((path) => ({
      path,
      what: "is a Project's folder, which changes only through its Tasks",
    })),
  ];
  const problems: string[] = [];
  for (const word of words) {
    for (const candidate of pathsNamedBy(word)) {
      const resolved = context.paths.resolve(context.homeFolder, expandedHome(candidate, context));
      for (const { path, what } of off) {
        if (context.paths.isWithin(resolved, path)) {
          problems.push(
            `The command names ${path}, which ${what}: a Workstation command never reads or changes it.`,
          );
        }
      }
    }
  }
  return problems;
}

/** The word, and the part after the first `=` of an option such as `--config=path` or `A=path`. */
function pathsNamedBy(word: string): string[] {
  const candidates: string[] = [];
  const equals = word.indexOf("=");
  if (!word.startsWith("-") || equals >= 0) candidates.push(word);
  if (equals >= 0 && equals < word.length - 1) candidates.push(word.slice(equals + 1));
  return candidates.filter((candidate) => candidate !== "");
}

function expandedHome(word: string, { homeFolder }: WorkstationCommandContext): string {
  if (word === "~" || word.startsWith("~/")) return homeFolder + word.slice(1);
  if (word === "$HOME" || word.startsWith("$HOME/")) return homeFolder + word.slice(5);
  if (word === "${HOME}" || word.startsWith("${HOME}/")) return homeFolder + word.slice(7);
  return word;
}

/**
 * The simple commands of a shell text: split by `|`, `;`, `&`, `&&`, `||` and newlines, each
 * command inside `$(…)`, backticks and `(…)` its own, quotes and `\` read, nothing expanded.
 */
function commandsOf(text: string, depth: number): SimpleCommand[] {
  if (depth > MAXIMUM_DEPTH) return [];
  const commands: SimpleCommand[] = [];
  let words: string[] = [];
  let redirectTargets: string[] = [];
  let word = "";
  let inWord = false;
  let redirecting = false;

  const endWord = (): void => {
    if (inWord) (redirecting ? redirectTargets : words).push(word);
    if (inWord) redirecting = false;
    word = "";
    inWord = false;
  };
  const endCommand = (): void => {
    endWord();
    redirecting = false;
    if (words.length > 0 || redirectTargets.length > 0) commands.push({ words, redirectTargets });
    words = [];
    redirectTargets = [];
  };
  const nested = (inner: string): void => {
    commands.push(...commandsOf(inner, depth + 1));
  };

  let at = 0;
  while (at < text.length) {
    const char = text.charAt(at);
    if (char === "\\") {
      const next = text.charAt(at + 1);
      if (next === "\n") {
        at += 2;
        continue;
      }
      word += next;
      inWord = true;
      at += 2;
    } else if (char === "'") {
      const close = text.indexOf("'", at + 1);
      const end = close < 0 ? text.length : close;
      word += text.slice(at + 1, end);
      inWord = true;
      at = end + 1;
    } else if (char === '"') {
      inWord = true;
      at += 1;
      while (at < text.length && text.charAt(at) !== '"') {
        const inner = text.charAt(at);
        if (inner === "\\") {
          word += text.charAt(at + 1);
          at += 2;
        } else if (inner === "$" && text.charAt(at + 1) === "(") {
          const close = matchingParenthesis(text, at + 1);
          nested(text.slice(at + 2, close));
          word += text.slice(at, close + 1);
          at = close + 1;
        } else if (inner === "`") {
          const close = closingBacktick(text, at);
          nested(text.slice(at + 1, close));
          word += text.slice(at, close + 1);
          at = close + 1;
        } else {
          word += inner;
          at += 1;
        }
      }
      at += 1;
    } else if (char === "$" && text.charAt(at + 1) === "(") {
      const close = matchingParenthesis(text, at + 1);
      nested(text.slice(at + 2, close));
      word += text.slice(at, close + 1);
      inWord = true;
      at = close + 1;
    } else if (char === "`") {
      const close = closingBacktick(text, at);
      nested(text.slice(at + 1, close));
      word += text.slice(at, close + 1);
      inWord = true;
      at = close + 1;
    } else if (char === " " || char === "\t") {
      endWord();
      at += 1;
    } else if (char === "\n" || char === ";" || char === "|" || char === "&") {
      // A redirection such as `2>&1` or `&>file` is no separator.
      if (char === "&" && (text.charAt(at + 1) === ">" || text.charAt(at - 1) === ">")) {
        at += 1;
        continue;
      }
      endCommand();
      at += 1;
    } else if (char === "(" || char === ")") {
      endCommand();
      at += 1;
    } else if (char === ">" || char === "<") {
      // The digits before it name a file descriptor, not a word.
      if (inWord && /^\d+$/.test(word)) {
        word = "";
        inWord = false;
      } else endWord();
      while (/[<>|&]/.test(text.charAt(at))) at += 1;
      redirecting = true;
    } else {
      word += char;
      inWord = true;
      at += 1;
    }
  }
  endCommand();
  return commands;
}

/** The index of the `)` that closes the `(` at `open`, or the text's end when none does. */
function matchingParenthesis(text: string, open: number): number {
  let level = 0;
  for (let at = open; at < text.length; at++) {
    const char = text.charAt(at);
    if (char === "\\") at += 1;
    else if (char === "'") {
      const close = text.indexOf("'", at + 1);
      at = close < 0 ? text.length : close;
    } else if (char === '"') {
      at += 1;
      while (at < text.length && text.charAt(at) !== '"') at += text.charAt(at) === "\\" ? 2 : 1;
    } else if (char === "(") level += 1;
    else if (char === ")") {
      level -= 1;
      if (level === 0) return at;
    }
  }
  return text.length;
}

/** The index of the backtick that closes the one at `open`, or the text's end. */
function closingBacktick(text: string, open: number): number {
  for (let at = open + 1; at < text.length; at++) {
    if (text.charAt(at) === "\\") at += 1;
    else if (text.charAt(at) === "`") return at;
  }
  return text.length;
}
