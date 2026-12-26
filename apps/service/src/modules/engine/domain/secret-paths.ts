import type { SessionRules } from "./session-rules.js";

/**
 * A variable as Bash names it: `$NAME` or `${NAME}`.
 */
const VARIABLE = /\$\{([A-Za-z_]\w*)\}|\$([A-Za-z_]\w*)/g;

/** `~` alone or before a slash: the home folder. */
const HOME = /^~(?=$|\/)/;

/** The variable Bash sets to the home folder itself when the environment doesn't. */
const HOME_VARIABLE = "HOME";

/**
 * Finds the secrets of spec §6 in what a tool call names: the user's and The Office's (SSH keys,
 * credentials, browser profiles, a final check's data folder), and The Office's own files, the
 * local-disk Files spaces' folders among them. The session's own folders are never secret, so its
 * worktree inside the Office data directory stays its own; a session reaching the workstation is
 * refused the secrets alone, wherever it works, and one reading the engines' transcripts reads them
 * from anywhere.
 */
export class SecretPaths {
  /** Each secret inside the home folder by its names from there, as `cd ~ && cat .ssh/id` names it. */
  private readonly homeTails: readonly { readonly secret: string; readonly names: string[] }[];

  constructor(private readonly rules: SessionRules) {
    const home = rules.paths.names(rules.homeFolder);
    this.homeTails = rules.secrets
      .filter((secret) => rules.paths.isWithin(secret, rules.homeFolder))
      .map((secret) => ({ secret, names: rules.paths.names(secret).slice(home.length) }))
      .filter(({ names }) => names.length > 0);
  }

  /**
   * The secret a path or a command's word names, or undefined. A word is read with the session's
   * variables expanded and relative to `directory`, the working folder unless a `cd` moved the
   * command elsewhere, and so is what follows each `=` in it, as in `--key-file=~/.ssh/id`.
   */
  namedBy(word: string, directory: string = this.rules.workingFolder): string | undefined {
    const expanded = this.expand(word);
    const candidates = [expanded, ...expanded.split("=").slice(1)];
    for (const candidate of candidates) {
      const secret = this.byHomeTail(candidate) ?? this.byPath(candidate, directory);
      if (secret !== undefined) return secret;
    }
    return undefined;
  }

  /**
   * The secret a candidate names by its names from the home folder, wherever they appear in it.
   * What follows them is read inside the secret, `..` and all, to tell an open folder in it, or one
   * the session is given readable.
   */
  private byHomeTail(candidate: string): string | undefined {
    const { paths, readableFolders } = this.rules;
    const names = paths.names(candidate);
    return this.homeTails.find((tail) =>
      startsOf(names, tail.names).some((start) => {
        const rest = names.slice(start + tail.names.length);
        const path = paths.resolve(tail.secret, rest.join("/"));
        return (
          !this.isOpenInSecret(path, tail.secret) &&
          !readableFolders.some((folder) => paths.isWithin(path, folder))
        );
      }),
    )?.secret;
  }

  private byPath(candidate: string, directory: string): string | undefined {
    const { paths, workingFolder, readableFolders, officeFiles, cloneFolders } = this.rules;
    const path = paths.resolve(directory, candidate);
    const within = (folder: string) => paths.isWithin(path, folder);
    const secretFolder = this.rules.secretFolders?.().find(within);
    if (secretFolder !== undefined) return secretFolder;
    const secret = this.rules.secrets.find(
      (folder) => within(folder) && !this.isOpenInSecret(path, folder),
    );
    // Its working folder, the home folder, holds secrets of its own.
    if (this.rules.workstation) return secret;
    if ([workingFolder, ...readableFolders].some(within)) return undefined;
    if (secret !== undefined || cloneFolders.some(within)) return secret;
    if (this.rules.readsEngineTranscripts && this.isOpenInAnySecret(path)) return undefined;
    return officeFiles.find(within) ?? this.filesSpaceRootOf(path);
  }

  /** The local-disk Files space root holding the absolute `path`, as the rules give them now. */
  private filesSpaceRootOf(path: string): string | undefined {
    const roots = this.rules.filesSpaceRoots?.() ?? [];
    return roots.find((root) => this.rules.paths.isWithin(path, root));
  }

  /**
   * Whether a path or a file tool's path names an engine's session transcripts, a folder open in a
   * secret: read with the session's variables expanded and relative to the working folder.
   */
  isEngineTranscript(word: string): boolean {
    const { paths, workingFolder } = this.rules;
    return this.isOpenInAnySecret(paths.resolve(workingFolder, this.expand(word)));
  }

  private isOpenInAnySecret(path: string): boolean {
    return this.rules.secrets.some((secret) => this.isOpenInSecret(path, secret));
  }

  /** Whether the absolute `path`, inside `secret`, is in a folder open in one of its children. */
  private isOpenInSecret(path: string, secret: string): boolean {
    const { paths } = this.rules;
    const depth = paths.names(secret).length;
    const names = paths.names(path);
    return this.rules.readableInSecrets.some(
      (readable) =>
        readable.secret === secret &&
        paths.isWithin(path, secret) &&
        names.length > depth + 1 &&
        names[depth + 1] === paths.names(readable.folder)[0],
    );
  }

  /** The word with `~` and the session's variables replaced by what they hold. */
  expand(word: string): string {
    return word
      .replace(HOME, this.rules.homeFolder)
      .replaceAll(VARIABLE, (whole, ...names: (string | undefined)[]) => {
        const name = names.slice(0, 2).find((candidate) => candidate !== undefined) ?? "";
        return this.variable(name) ?? whole;
      });
  }

  private variable(name: string): string | undefined {
    return (
      this.rules.environment[name] ?? (name === HOME_VARIABLE ? this.rules.homeFolder : undefined)
    );
  }
}

/** Each index at which `part` appears in `names` as consecutive names. */
function startsOf(names: readonly string[], part: readonly string[]): number[] {
  return names.flatMap((_, start) =>
    part.every((name, offset) => names[start + offset] === name) ? [start] : [],
  );
}
