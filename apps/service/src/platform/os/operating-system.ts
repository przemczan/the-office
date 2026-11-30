import type { PathRules } from "./path-rules.js";
import type { ProcessTrees } from "./process-trees.js";
import type { AgentShellProgram, Shell } from "./shell.js";

/**
 * Everything specific to the system The Office runs on, Linux (spec §5.1). It stays the seam
 * tests replace; code outside src/platform/os/ asks this, never which system it is.
 */
export interface OperatingSystem {
  /** For messages and telemetry only; a plain string, so nothing outside os/ can branch on it. */
  readonly name: string;
  /** Where the Office data directory lives when OFFICE_DATA_DIR is not set (AGENTS.md, Project layout and defaults). */
  readonly defaultOfficeDataDirectory: string;
  readonly paths: PathRules;
  /** The shell a Project's commands run in. */
  readonly defaultShell: Shell;
  /**
   * The shells Agents run commands in (spec §5.4), with the program each runs a command line in.
   */
  readonly agentShells: readonly AgentShellProgram[];
  readonly processTrees: ProcessTrees;
  /**
   * Where the user's secrets live that no Agent reads (spec §6): SSH keys, the Claude credentials,
   * the GitHub CLI's and AWS's config, browser profiles. Absolute, files or folders.
   */
  readonly secretPaths: readonly string[];
  /**
   * Where the engine (Claude Code) keeps its temporary files, a background command's output among
   * them, which a session may read (spec §6).
   */
  readonly engineTemporaryFolder: string;
  /**
   * The Claude Code binary the Agent SDK bundles, by the platform package npm installs beside the
   * SDK, as `<package suffix>/<executable>`, in the order the SDK tries them (spec §5.4 Defaults).
   */
  readonly claudeCodeBinaries: readonly string[];
  /**
   * The native Codex binary of the pinned `@openai/codex`, in the platform package npm installs
   * beside it, as `<package suffix>/<path in the package>`, as its launcher finds it (spec §5.4
   * Defaults); undefined on a processor Codex has no build for.
   */
  readonly codexBinary: string | undefined;
  /** The OpenSSH programs The Office's git runs. */
  readonly sshPrograms: SshPrograms;
  /**
   * The variables of The Office's own environment that a program started with an environment of
   * its own still needs here: where programs are, the user's name, home and temporary folder.
   * Never a credential.
   */
  readonly systemVariableNames: readonly string[];
  /**
   * A command line that prints the file's text, for the shell Claude Code runs its helper commands
   * in (sh): a Claude Code engine's `apiKeyHelper`, which names its
   * key file and never holds the key.
   */
  printFileCommand(file: string): string;
  /**
   * Where a local socket named `name` listens, which processes of this machine reach by its path
   * and no other machine does: a Unix socket in the temporary folder. `name` is short and unique
   * to its use, as a Unix socket's path is limited in length.
   */
  localSocketPath(name: string): string;
  /**
   * A command line that runs `script` with the Node The Office runs on, each word quoted, for the
   * shell the Gemini CLI runs a command hook in (bash).
   */
  nodeScriptHookCommand(script: string, args: readonly string[]): string;
  /**
   * The home folder git reads the user's global config from, and expands `~` against, for a
   * command run with `variables`.
   */
  gitHomeDirectory(variables: Readonly<Record<string, string | undefined>>): string;
  /**
   * Leaves a file or folder readable and writable by the user The Office runs as only; what a
   * folder holds afterwards starts that way too.
   */
  restrictToOwner(path: string, kind: "file" | "folder"): Promise<void>;
  /**
   * The user and group the files The Office makes belong to, by number: the process's ids.
   */
  readonly fileOwner: FileOwner;
}

/** A file's owner by number, as `chown` takes it. */
export interface FileOwner {
  readonly userId: number;
  readonly groupId: number;
}

/** OpenSSH's programs, each a full path or a name looked up on PATH. */
export interface SshPrograms {
  readonly ssh: string;
  readonly keygen: string;
  readonly keyscan: string;
}

/**
 * The user The Office runs as, read from the process by the caller, so each implementation is a
 * function of it alone and can be tested with any user.
 */
export interface UserEnvironment {
  readonly variables: Readonly<Record<string, string | undefined>>;
  readonly homeDirectory: string;
  readonly userId: number;
  readonly groupId: number;
}
