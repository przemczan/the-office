import { Injectable } from "@nestjs/common";

/** What gives folders of one kind, by their absolute paths, as they are at the moment it is asked. */
export interface FolderSource {
  folders(): readonly string[];
}

/** The folders other modules have refused to every session, as `RefusedFolders` gives them. */
export interface RefusedFolderSource {
  filesSpaceRoots(): readonly string[];
  secretFolders(): readonly string[];
}

/**
 * The folders the hook refuses to every session's file tools and shell besides those it knows
 * itself, each kind registered by the module that owns it as The Office starts, and none until then.
 * They are read at each check, so a folder saved a moment ago is refused at once.
 */
@Injectable()
export class RefusedFolders implements RefusedFolderSource {
  private filesSpaces: FolderSource | undefined;
  private secrets: FolderSource | undefined;

  /** Files' own: the hook refuses them as it refuses The Office's data. */
  registerFilesSpaceRoots(source: FolderSource): void {
    this.filesSpaces = source;
  }

  /** Experiments' own: the hook refuses them as it refuses a secret, a Caretaker's session included. */
  registerSecretFolders(source: FolderSource): void {
    this.secrets = source;
  }

  /** The local-disk Files spaces' root folders (spec §2.17, "Reaching a Files space from a worktree"). */
  filesSpaceRoots(): readonly string[] {
    return this.filesSpaces?.folders() ?? [];
  }

  /** The final checks' data folders (spec §2.21, "How it stays hidden"). */
  secretFolders(): readonly string[] {
    return this.secrets?.folders() ?? [];
  }
}
