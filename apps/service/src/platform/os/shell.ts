/** A program that runs one command line. */
export interface ShellProgram {
  /** For messages, such as `sh`. */
  readonly name: string;
  /** How to run one command line in this shell, as the file and arguments to spawn it with. */
  invocation(commandLine: string): ShellInvocation;
}

export interface Shell extends ShellProgram {
  /**
   * Whether the shell could not run the command at all, as when its program isn't installed,
   * which says nothing about the Project's code, as opposed to the command failing.
   */
  couldNotRun(failed: FailedShellCommand): Promise<boolean>;
}

export interface ShellInvocation {
  readonly file: string;
  readonly arguments: readonly string[];
}

/** A command line the shell ran, which exited with a code other than 0. */
export interface FailedShellCommand {
  readonly commandLine: string;
  readonly exitCode: number;
  /** The folder it ran in. */
  readonly folder: string;
  /** The variables it ran with. */
  readonly environment: Readonly<Record<string, string>>;
}
