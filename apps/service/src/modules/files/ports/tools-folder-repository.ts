import type { PlacedProjectSpace } from "../domain/project-space.js";
import type { ToolsFolderSetting } from "../domain/tools-folder.js";

/**
 * The tools' folder (spec §2.17, "The tools' folder"), one at most. Removing its Files space
 * forgets it, in that transaction (`FilesSpaceRepository.remove`).
 */
export abstract class ToolsFolderRepository {
  /** Undefined when none is set. */
  abstract current(): Promise<ToolsFolderSetting | undefined>;

  /**
   * Sets it, replacing the one set. It takes the lock every set of a Project space takes, so the
   * two never overlap: `judge` reads the Project spaces placed in its Files space then, and throws
   * to refuse.
   */
  abstract set(
    setting: ToolsFolderSetting,
    judge: (placed: readonly PlacedProjectSpace[]) => void,
  ): Promise<void>;

  /** Gives it the Files space the index holds its folder in now, after a move between two. */
  abstract followFolder(): Promise<void>;
}
