import type { OfficeReach } from "./office-reach-commands.js";
import type { PermissionProfile } from "./permission-profile.js";

/** How the system The Office runs on reads paths, which the rules compare. */
export interface PathSemantics {
  /** `path` made absolute, read relative to `base` when it is relative, and normalized. */
  resolve(base: string, path: string): string;
  /** Whether the absolute `path` is `folder` or inside it. */
  isWithin(path: string, folder: string): boolean;
  /** The names a path is made of, in the form the system compares them. */
  names(path: string): string[];
}

/**
 * A folder open in each child of a secret folder, as `projects` in `engines/<id>/`: an allow-list,
 * so whatever else a child holds, or comes to hold, stays secret.
 */
export interface ReadableInSecret {
  /** The secret folder, as `SessionRules.secrets` names it. */
  readonly secret: string;
  /** The name of the folder open in each of its children. */
  readonly folder: string;
}

/** What the Office rules judge one session's tool calls by (spec §6). */
export interface SessionRules {
  /** The folder the session works in, a Task's worktree: the only one it edits. */
  readonly workingFolder: string;
  /**
   * The folders it reads besides, such as its skills folder; one inside a secret, such as the
   * session's saved tool results in its engine's folder, is open to it.
   */
  readonly readableFolders: readonly string[];
  readonly profile: PermissionProfile;
  /**
   * Why the session may not edit the file at `path`, from its working folder's root, undefined when
   * it may: for a session held to some of the worktree's files, as an Experiment's (spec §2.21,
   * "What may change"). Asked at each edit; left out for one that edits the whole worktree.
   */
  readonly editRefusal?: (path: string) => string | undefined;
  /**
   * Whether the session reaches the whole workstation: a Caretaker Thread with changes allowed
   * (spec §6). It then reads and edits anywhere and runs any git command; only the secrets hold.
   */
  readonly workstation: boolean;
  /**
   * The user's secrets and The Office's (SSH keys, credentials, browser profiles, the engines'
   * accounts, the Office identity, the database credentials), absolute, files or folders: refused
   * to every session.
   */
  readonly secrets: readonly string[];
  /**
   * The folders inside secrets that are none, such as each engine account's transcripts: each
   * names one of `secrets` and the folder that is open in every child folder of it.
   */
  readonly readableInSecrets: readonly ReadableInSecret[];
  /**
   * Whether the folders open in a secret, the engines' session transcripts, are readable even when
   * the session doesn't reach the workstation: the Caretaker's Threads (spec §6). A session
   * reaching the workstation reads them anyway.
   */
  readonly readsEngineTranscripts: boolean;
  /**
   * The Office's own files and folders, such as its data directory, outside the session's folders:
   * refused to every session but one that reaches the workstation.
   */
  readonly officeFiles: readonly string[];
  /**
   * The local-disk Files spaces' root folders, absolute, refused as The Office's own files are
   * (spec §2.17, "Reaching a Files space from a worktree"). Read at each check, never kept, so a
   * folder saved a moment ago is refused at once; none when left out.
   */
  readonly filesSpaceRoots?: () => readonly string[];
  /**
   * The folders a user keeps from every Agent, absolute: a final check's data folder (spec §2.21,
   * "How it stays hidden"). Refused as `secrets` are, to a session reaching the workstation too, and
   * read at each check, never kept; none when left out.
   */
  readonly secretFolders?: () => readonly string[];
  /**
   * The folders inside The Office's files that hold Projects' clones (spec §5.5 Defaults): not The
   * Office's own, so a session reads them as it reads a path-added Project's folder.
   */
  readonly cloneFolders: readonly string[];
  readonly homeFolder: string;
  /**
   * Where the running Office's API and database are: a command naming them is refused to every
   * session, the Caretaker's with changes allowed included. Undefined where none is configured.
   */
  readonly officeReach?: OfficeReach;
  /** How the session loads the Office tools it isn't started with, which that refusal ends with. */
  readonly officeToolsAdvice?: string;
  /** The variables the session's commands run with, which a command line may name. */
  readonly environment: Readonly<Record<string, string>>;
  readonly paths: PathSemantics;
  /**
   * What the Agent can do about a call its folders or its profile refuse, added to the refusal,
   * such as asking the user to Allow changes; undefined when there is nothing to add.
   */
  readonly refusalAdvice?: string;
}
