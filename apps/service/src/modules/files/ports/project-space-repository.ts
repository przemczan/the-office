import type { PlacedProjectSpace, ProjectSpace } from "../domain/project-space.js";

/**
 * The Project spaces (spec §2.17, "Project space"), one per Project at most. Removing a Files space
 * forgets those set in it, in its own transaction (`FilesSpaceRepository.remove`).
 */
export abstract class ProjectSpaceRepository {
  /** The Project's Project space; undefined when none is set. */
  abstract of(projectId: string): Promise<ProjectSpace | undefined>;

  /** Every Project space set. */
  abstract all(): Promise<readonly ProjectSpace[]>;

  /** The Project spaces set in a Files space, each with its folder's key in the index now. */
  abstract placedIn(filesSpaceId: string): Promise<readonly PlacedProjectSpace[]>;

  /**
   * Sets the Project's Project space, replacing the one set. Every set takes one lock, in one
   * transaction, so two never overlap: `judge` reads the Project spaces placed in its Files space
   * then, and the tools' folder's key (null when it isn't there), and throws to refuse.
   */
  abstract set(
    space: ProjectSpace,
    judge: (placed: readonly PlacedProjectSpace[], toolsFolderKey: string | null) => void,
  ): Promise<void>;

  /** Unsets the Project's Project space; answers the one unset, undefined when none was set. */
  abstract unset(projectId: string): Promise<ProjectSpace | undefined>;

  /**
   * Gives each Project space whose folder the index holds in another Files space now (after a move
   * between Files spaces, of the folder or a folder above it) that Files space.
   */
  abstract followFolders(): Promise<void>;
}
