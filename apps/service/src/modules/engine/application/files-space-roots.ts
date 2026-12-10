import { Injectable } from "@nestjs/common";

/** What gives the local-disk Files spaces' root folders, as they are at the moment it is asked. */
export interface FilesSpaceRootSource {
  /** Each local-disk Files space's root folder, by its absolute path. */
  roots(): readonly string[];
}

/**
 * The local-disk Files spaces' root folders, which the hook refuses to every session's file tools
 * and shell as it refuses The Office's own data (spec §2.17, "Reaching a Files space from a
 * worktree"). Files registers its source as The Office starts; with none, no folder is added. It is
 * read at each check, so a folder saved a moment ago is refused at once.
 */
@Injectable()
export class FilesSpaceRoots implements FilesSpaceRootSource {
  private registered: FilesSpaceRootSource | undefined;

  register(source: FilesSpaceRootSource): void {
    this.registered = source;
  }

  roots(): readonly string[] {
    return this.registered?.roots() ?? [];
  }
}
