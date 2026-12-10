/** Where a Project space's folder is now: there, in the bin, gone, or in an Unreachable Files space. */
export type ProjectSpaceState = "there" | "in-the-bin" | "gone" | "unreachable";

/** A Project's Project space as the Project shows it, read now (spec §2.17, "Project space"). */
export interface ProjectSpaceOfProject {
  readonly filesSpaceId: string;
  readonly filesSpaceName: string;
  readonly folderId: string;
  /** Its folder's path ("" for the root), where it was while in the bin; null once gone. */
  readonly path: string | null;
  readonly state: ProjectSpaceState;
}

/**
 * The Projects' Project spaces, which Files keeps (spec §5.3, "Files is reached through ports of the
 * reader's own"): Projects reads them through this port of its own, never Files' code. The
 * composition root fills it (`ProjectSpaceRegistry`).
 */
export abstract class ProjectSpaceSource {
  /** The Project's Project space; undefined when none is set. */
  abstract of(projectId: string): Promise<ProjectSpaceOfProject | undefined>;

  /** Every Project space set, by Project. */
  abstract all(): Promise<ReadonlyMap<string, ProjectSpaceOfProject>>;
}
